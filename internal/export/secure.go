package export

import (
	"bufio"
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime"
	"net/http"
	"time"
	"unicode/utf8"

	"filippo.io/age"
)

// An export may be encrypted with a passphrase the owner chooses (the age
// format, scrypt-wrapped, so `age -d` opens it too), and may carry the
// device's preferences, which the web sends with the request (ADR-0008
// amendment, 2026-12-08). Only an encrypted export carries secrets: the
// kanban part's calendar feeds with their secret addresses.

const (
	// PassphraseHeader carries an encrypted import's passphrase.
	PassphraseHeader = "X-Export-Passphrase"

	minPassphrase = 8
	maxPassphrase = 1024
	// maxOptions caps a POST export's body: the passphrase and the
	// preferences.
	maxOptions = 512 << 10
	// maxPreferences caps the preferences the web sends.
	maxPreferences    = 256 << 10
	maxPreferenceKeys = 200

	PreferencesFormat = "coregateway.preferences"
	PreferencesSchema = "https://raw.githubusercontent.com/ejsadiarin/coregateway/main/schemas/preferences.v1.json"
)

// ageHeader opens every age file.
var ageHeader = []byte("age-encryption.org/v1\n")

// Preferences is the device's preferences part: settings the web keeps on
// one device. The gateway never stores them; an import hands them back to
// the web, which applies them to the device it runs on.
var Preferences = Part{Name: "preferences", Format: PreferencesFormat, FromClient: true}

// options is what a POST export brings besides its query.
type options struct {
	Passphrase  string
	Preferences json.RawMessage
}

// readOptions reads a POST export's body: JSON {"passphrase",
// "preferences"}, or a form with those fields (the web's form post, which
// lets the browser stream a zip to disk). A GET has none.
func readOptions(w http.ResponseWriter, r *http.Request) (options, error) {
	var o options
	if r.Method != http.MethodPost {
		return o, nil
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxOptions)
	mt, _, _ := mime.ParseMediaType(r.Header.Get("Content-Type"))
	switch mt {
	case "application/json":
		var body struct {
			Passphrase  string          `json:"passphrase"`
			Preferences json.RawMessage `json:"preferences"`
		}
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil && !errors.Is(err, io.EOF) {
			return o, badFile{"invalid request body"}
		}
		o.Passphrase, o.Preferences = body.Passphrase, body.Preferences
	case "application/x-www-form-urlencoded", "multipart/form-data":
		if err := r.ParseMultipartForm(maxOptions); err != nil && !errors.Is(err, http.ErrNotMultipart) {
			return o, badFile{"invalid request body"}
		}
		o.Passphrase = r.PostFormValue("passphrase")
		if p := r.PostFormValue("preferences"); p != "" {
			o.Preferences = json.RawMessage(p)
		}
	case "":
	default:
		return o, badFile{"send the export's options as JSON or a form"}
	}
	if o.Passphrase != "" {
		if n := utf8.RuneCountInString(o.Passphrase); n < minPassphrase || len(o.Passphrase) > maxPassphrase {
			return o, badFile{fmt.Sprintf("a passphrase must be at least %d characters", minPassphrase)}
		}
	}
	if len(o.Preferences) > 0 && !bytes.Equal(bytes.TrimSpace(o.Preferences), []byte("null")) {
		if err := checkPreferences(o.Preferences); err != nil {
			return o, err
		}
	} else {
		o.Preferences = nil
	}
	return o, nil
}

// checkPreferences accepts an object of string values: what the web keeps
// on a device, by key.
func checkPreferences(raw json.RawMessage) error {
	if len(raw) > maxPreferences {
		return badFile{"preferences are larger than 256 KB"}
	}
	var prefs map[string]string
	if err := json.Unmarshal(raw, &prefs); err != nil {
		return badFile{"preferences must be an object of strings"}
	}
	if len(prefs) > maxPreferenceKeys {
		return badFile{fmt.Sprintf("preferences may hold at most %d settings", maxPreferenceKeys)}
	}
	return nil
}

// preferencesPart is the preferences part's own file.
func preferencesPart(prefs json.RawMessage, now time.Time) json.RawMessage {
	return mustJSON(struct {
		Schema     string            `json:"$schema"`
		Format     string            `json:"format"`
		Version    int               `json:"version"`
		ExportedAt time.Time         `json:"exported_at"`
		Source     map[string]string `json:"source"`
		Data       json.RawMessage   `json:"data"`
	}{PreferencesSchema, PreferencesFormat, 1, now.UTC().Truncate(time.Second), map[string]string{"service": "web"}, prefs})
}

// preferencesResult answers the preferences part on import: skipped by the
// gateway, which stores nothing of it, with the data for the web to apply.
func preferencesResult(part json.RawMessage, dryRun bool) json.RawMessage {
	var p struct {
		Version int             `json:"version"`
		Data    json.RawMessage `json:"data"`
	}
	res := struct {
		PartResult
		Data json.RawMessage `json:"data,omitempty"`
	}{PartResult: PartResult{Part: Preferences.Name, Format: PreferencesFormat, DryRun: dryRun, Status: StatusSkipped}}
	switch err := json.Unmarshal(part, &p); {
	case err != nil || p.Version < 1 || p.Version > 1:
		res.Status = StatusFailed
		res.Errors = []PartError{{Entity: "part", Reason: "the preferences part is not one this gateway reads"}}
	case checkPreferences(p.Data) != nil:
		res.Status = StatusFailed
		res.Errors = []PartError{{Entity: "part", Reason: checkPreferences(p.Data).Error()}}
	default:
		res.Errors = []PartError{{Entity: "part", Reason: "device preferences are applied by the web app, to the device that imports"}}
		res.Data = p.Data
	}
	return mustJSON(res)
}

// encrypter wraps w so what is written to it is encrypted to passphrase.
func encrypter(w io.Writer, passphrase string) (io.WriteCloser, error) {
	r, err := age.NewScryptRecipient(passphrase)
	if err != nil {
		return nil, err
	}
	return age.Encrypt(w, r)
}

// isEncrypted says the body is an age file.
func isEncrypted(body *bufio.Reader) bool {
	head, _ := body.Peek(len(ageHeader))
	return bytes.Equal(head, ageHeader)
}

// decrypter opens an encrypted import with the passphrase the request
// carries. Its errors are fit to show.
func decrypter(body io.Reader, passphrase string) (io.Reader, error) {
	if passphrase == "" {
		return nil, badFile{"this export is encrypted: enter its passphrase"}
	}
	id, err := age.NewScryptIdentity(passphrase)
	if err != nil {
		return nil, badFile{"this export is encrypted: enter its passphrase"}
	}
	plain, err := age.Decrypt(body, id)
	var noMatch *age.NoIdentityMatchError
	switch {
	case errors.As(err, &noMatch), errors.Is(err, age.ErrIncorrectIdentity):
		return nil, badFile{"wrong passphrase for this export"}
	case err != nil:
		return nil, badFile{"this encrypted export can't be read: " + err.Error()}
	}
	return plain, nil
}
