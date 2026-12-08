package server

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"slices"
	"strings"
	"testing"

	"filippo.io/age"

	"github.com/ejsadiarin/coregateway/internal/export"
)

const testPassphrase = "correct horse battery"

func decryptExport(t *testing.T, body []byte, passphrase string) []byte {
	t.Helper()
	id, err := age.NewScryptIdentity(passphrase)
	if err != nil {
		t.Fatal(err)
	}
	r, err := age.Decrypt(bytes.NewReader(body), id)
	if err != nil {
		t.Fatalf("decrypt: %v", err)
	}
	plain, err := io.ReadAll(r)
	if err != nil {
		t.Fatal(err)
	}
	return plain
}

func postExport(t *testing.T, h http.Handler, target, contentType, body string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, target, strings.NewReader(body))
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("Authorization", "Bearer "+testAdminKeyPlaintext)
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func postImport(t *testing.T, h http.Handler, target string, body []byte, passphrase string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodPost, target, bytes.NewReader(body))
	req.Header.Set("Authorization", "Bearer "+testAdminKeyPlaintext)
	if passphrase != "" {
		req.Header.Set(export.PassphraseHeader, passphrase)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestEncryptedExport(t *testing.T) {
	prefs := `{"core-theme":"paper","kanban-open-default":"true"}`

	t.Run("a passphrase encrypts the bundle, which then carries secrets and the preferences", func(t *testing.T) {
		h, fake, _ := exportSetup(t)
		body, _ := json.Marshal(map[string]any{"passphrase": testPassphrase, "preferences": json.RawMessage(prefs)})
		rec := postExport(t, h, "/api/export", "application/json", string(body))
		if rec.Code != http.StatusOK || rec.Header().Get("Content-Type") != "application/octet-stream" {
			t.Fatalf("status = %d, type %q, body %s", rec.Code, rec.Header().Get("Content-Type"), rec.Body)
		}
		if cd := rec.Header().Get("Content-Disposition"); !strings.HasSuffix(cd, `.json.age"`) {
			t.Errorf("Content-Disposition = %q", cd)
		}
		if !strings.HasPrefix(rec.Body.String(), "age-encryption.org/v1\n") || strings.Contains(rec.Body.String(), "coregateway.export") {
			t.Fatalf("not an age file: %.80q", rec.Body.String())
		}
		plain := decryptExport(t, rec.Body.Bytes(), testPassphrase)
		validate(t, plain)
		var b export.Bundle
		mustDecode(t, plain, &b)
		if !strings.Contains(string(b.Parts["preferences"]), `"core-theme":"paper"`) {
			t.Errorf("preferences = %s", b.Parts["preferences"])
		}
		// Only the kanban part is asked for its secrets.
		asked := 0
		for _, q := range fake.query {
			if q == "secrets=true" {
				asked++
			}
		}
		if asked != 1 {
			t.Errorf("part queries = %q, want secrets=true once", fake.query)
		}
	})

	t.Run("a plain export never asks for secrets, and carries preferences only when sent", func(t *testing.T) {
		h, fake, _ := exportSetup(t)
		rec := postExport(t, h, "/api/export", "application/json", `{"preferences":`+prefs+`}`)
		if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"preferences"`) {
			t.Fatalf("status = %d, body %s", rec.Code, rec.Body)
		}
		validate(t, rec.Body.Bytes())
		if slices.Contains(fake.query, "secrets=true") {
			t.Errorf("a plain export asked for secrets: %q", fake.query)
		}
		rec = doKeyRequest(t, h, testAdminKeyPlaintext, http.MethodGet, "/api/export", "")
		if strings.Contains(rec.Body.String(), `"preferences"`) {
			t.Error("a GET export has a preferences part")
		}
	})

	t.Run("the web's form post encrypts a zip with its media", func(t *testing.T) {
		h, _, _ := exportSetup(t)
		form := url.Values{"passphrase": {testPassphrase}, "preferences": {prefs}}
		rec := postExport(t, h, "/api/export?media=true", "application/x-www-form-urlencoded", form.Encode())
		if rec.Code != http.StatusOK || !strings.HasSuffix(rec.Header().Get("Content-Disposition"), `.zip.age"`) {
			t.Fatalf("status = %d, disposition %q, body %.200s", rec.Code, rec.Header().Get("Content-Disposition"), rec.Body)
		}
		files := unzip(t, decryptExport(t, rec.Body.Bytes(), testPassphrase))
		validate(t, files["export.json"])
		if string(files["media/"+fakePhoto+".webp"]) != "photo-bytes" {
			t.Errorf("files = %v", files)
		}
	})

	t.Run("a short passphrase and bad preferences are refused", func(t *testing.T) {
		h, _, _ := exportSetup(t)
		for body, want := range map[string]string{
			`{"passphrase":"short"}`:         "at least 8",
			`{"preferences":{"theme":1}}`:    "object of strings",
			`{"preferences":["core-theme"]}`: "object of strings",
		} {
			rec := postExport(t, h, "/api/export", "application/json", body)
			if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), want) {
				t.Errorf("%s: %d %s, want 400 %q", body, rec.Code, rec.Body, want)
			}
		}
	})
}

func TestEncryptedImport(t *testing.T) {
	prefs := `{"core-theme":"paper"}`
	encryptedBundle := func(t *testing.T, h http.Handler, media bool) []byte {
		target := "/api/export"
		if media {
			target += "?media=true"
		}
		body, _ := json.Marshal(map[string]any{"passphrase": testPassphrase, "preferences": json.RawMessage(prefs)})
		return postExport(t, h, target, "application/json", string(body)).Body.Bytes()
	}

	t.Run("the passphrase opens it; the preferences come back for the web", func(t *testing.T) {
		h, fake, _ := exportSetup(t)
		file := encryptedBundle(t, h, false)
		rec := postImport(t, h, "/api/import?dry_run=true", file, testPassphrase)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, body %s", rec.Code, rec.Body)
		}
		var res struct {
			Parts map[string]struct {
				Status string            `json:"status"`
				Data   map[string]string `json:"data"`
			} `json:"parts"`
		}
		mustDecode(t, rec.Body.Bytes(), &res)
		if p := res.Parts["preferences"]; p.Status != "skipped" || p.Data["core-theme"] != "paper" {
			t.Errorf("preferences result = %+v", p)
		}
		if res.Parts["kanban"].Status != "imported" || res.Parts["budget"].Status != "imported" {
			t.Errorf("parts = %+v", res.Parts)
		}
		if len(fake.imports) == 0 {
			t.Error("no part reached its service")
		}
	})

	t.Run("an encrypted zip imports with its files", func(t *testing.T) {
		h, fake, _ := exportSetup(t)
		file := encryptedBundle(t, h, true)
		rec := postImport(t, h, "/api/import", file, testPassphrase)
		if rec.Code != http.StatusOK {
			t.Fatalf("status = %d, body %s", rec.Code, rec.Body)
		}
		if len(fake.fields) != 1 || fake.fields[0]["media/"+fakePhoto] != "photo-bytes" {
			t.Errorf("kanban multipart fields = %v", fake.fields)
		}
	})

	t.Run("no passphrase, or the wrong one, is a 400 that says so", func(t *testing.T) {
		h, fake, _ := exportSetup(t)
		file := encryptedBundle(t, h, false)
		before := len(fake.imports)
		for pass, want := range map[string]string{"": "enter its passphrase", "not the passphrase": "wrong passphrase"} {
			rec := postImport(t, h, "/api/import", file, pass)
			if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), want) {
				t.Errorf("passphrase %q: %d %s", pass, rec.Code, rec.Body)
			}
		}
		if len(fake.imports) != before {
			t.Error("a part was imported without the passphrase")
		}
	})
}
