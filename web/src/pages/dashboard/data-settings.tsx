import { useState, type ChangeEvent } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, FileCheck2, KeyRound, LockKeyhole, RotateCw, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/auth-context";
import { cn } from "@/lib/utils";
import {
  EXPORT_PARTS,
  ExportFileError,
  MEDIA_PART,
  MIN_PASSPHRASE,
  PREFERENCES_PART,
  downloadExport,
  fetchMissingFiles,
  importExport,
  isExportOnly,
  missingLabel,
  openExportFile,
  startMediaExport,
  type ExportFile,
  type MissingFile,
} from "@/lib/export";
import { applyPreferences } from "@/lib/preferences";
import type { FilePart, ImportResponse, PartResult } from "@/types/export";

// DataSettings is the Data section of the Settings page: export your data
// as one file with a part per service (a zip when it carries photos and
// videos), and import a file's parts back (coregateway ADR-0008). Import works from any account's file: your own
// keeps its ids, another's is copied under ids derived for you. What you
// already have is skipped, so importing twice changes nothing.
export function DataSettings() {
  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-2">
      <ExportPanel />
      <ImportPanel />
    </div>
  );
}

function PanelTitle({ children }: { children: string }) {
  return <h3 className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">{children}</h3>;
}

function PartCheckbox({
  id,
  label,
  detail,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  detail: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex min-h-11 cursor-pointer items-start gap-3 border-b border-border py-2.5 last:border-b-0",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <input
        id={id}
        type="checkbox"
        className="mt-0.5 h-4 w-4 shrink-0 accent-primary"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="flex min-w-0 flex-col">
        <span className="text-sm font-medium">{label}</span>
        <span className="text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}

function toggle(list: string[], name: string, on: boolean): string[] {
  return on ? [...new Set([...list, name])] : list.filter((n) => n !== name);
}

const MISSING_SHOWN = 10;

// MissingFiles names what the zip leaves out, because it isn't in storage.
function MissingFiles({ files }: { files: MissingFile[] }) {
  const more = files.length - MISSING_SHOWN;
  return (
    <div role="alert" className="mt-3 max-w-[65ch] border-l-2 border-destructive pl-3 text-sm">
      <p className="font-medium">
        {files.length === 1 ? "1 file isn't" : `${files.length} files aren't`} in storage, so the zip leaves{" "}
        {files.length === 1 ? "it" : "them"} out
      </p>
      <ul className="mt-1 text-muted-foreground">
        {files.slice(0, MISSING_SHOWN).map((f) => (
          <li key={f.id} className="break-words">
            {missingLabel(f)}
          </li>
        ))}
      </ul>
      <p className="mt-1 text-muted-foreground">
        {more > 0 && `And ${more} more. `}Everything else is in it. missing.txt in the zip has the full list.
      </p>
    </div>
  );
}

function ExportPanel() {
  const [chosen, setChosen] = useState<string[]>(EXPORT_PARTS.map((p) => p.name));
  const [media, setMedia] = useState(true);
  const [encrypt, setEncrypt] = useState(false);
  const [passphrase, setPassphrase] = useState("");
  const [repeat, setRepeat] = useState("");
  const exporting = useMutation({ mutationFn: downloadExport });
  const canMedia = chosen.includes(MEDIA_PART);
  const passphraseProblem = !encrypt
    ? null
    : passphrase.length < MIN_PASSPHRASE
      ? `At least ${MIN_PASSPHRASE} characters`
      : repeat !== passphrase
        ? "The two don't match"
        : null;
  const secret = encrypt ? passphrase : "";
  // A zip is the browser's own download: the page knows only that it
  // started, or the error if it never did.
  const [zip, setZip] = useState<{ state: "started" } | { state: "failed"; message: string } | null>(null);
  // What the zip will leave out: the page can't see into the download itself.
  const missing = useMutation({ mutationFn: fetchMissingFiles });
  const start = () => {
    exporting.reset();
    missing.reset();
    setZip(null);
    if (canMedia && media) {
      setZip({ state: "started" });
      missing.mutate();
      startMediaExport(chosen, secret, (message) => setZip({ state: "failed", message }));
    } else {
      exporting.mutate({ parts: chosen, passphrase: secret });
    }
  };

  return (
    <div>
      <PanelTitle>Export</PanelTitle>
      <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">
        One JSON file with a part per service, each with its own format and version. With photos and videos, it is a zip of
        that file and the media.
      </p>
      <div className="mt-3" role="group" aria-label="Parts to export">
        {EXPORT_PARTS.map((p) => (
          <PartCheckbox
            key={p.name}
            id={`export-part-${p.name}`}
            label={p.label}
            detail={p.blurb}
            checked={chosen.includes(p.name)}
            onChange={(on) => setChosen((c) => toggle(c, p.name, on))}
          />
        ))}
      </div>
      <div className="mt-3 border-t border-border">
        <PartCheckbox
          id="export-media"
          label="Include photos and videos"
          detail={canMedia ? "The Feed's files, so the export is complete; it can be large" : "Only Kanban and Feed has photos and videos"}
          checked={canMedia && media}
          disabled={!canMedia}
          onChange={setMedia}
        />
        <PartCheckbox
          id="export-encrypt"
          label="Encrypt with a passphrase"
          detail="Also carries your calendars' secret addresses. Without the passphrase the file can't be opened, and Core can't recover it."
          checked={encrypt}
          onChange={setEncrypt}
        />
      </div>
      {encrypt && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="export-passphrase">Passphrase</Label>
            <Input
              id="export-passphrase"
              type="password"
              autoComplete="new-password"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
              className="min-h-11"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="export-passphrase-repeat">Repeat it</Label>
            <Input
              id="export-passphrase-repeat"
              type="password"
              autoComplete="new-password"
              value={repeat}
              onChange={(e) => setRepeat(e.target.value)}
              className="min-h-11"
              aria-describedby="export-passphrase-hint"
            />
          </div>
          <p id="export-passphrase-hint" className="text-xs text-muted-foreground sm:col-span-2">
            {passphraseProblem ?? "The file is in the open age format: `age -d` opens it too."}
          </p>
        </div>
      )}
      <Button
        className="mt-4 min-h-11"
        disabled={!chosen.length || exporting.isPending || passphraseProblem !== null}
        onClick={start}
      >
        <Download className="h-4 w-4" aria-hidden />
        {encrypt && <LockKeyhole className="h-4 w-4" aria-hidden />}
        {exporting.isPending ? "Exporting…" : encrypt ? "Export encrypted" : "Export"}
      </Button>
      <p className="mt-2 min-h-5 text-sm" aria-live="polite">
        {exporting.isSuccess && <span className="text-muted-foreground">Saved {exporting.data}</span>}
        {zip?.state === "started" && (
          <span className="text-muted-foreground">
            Your browser is downloading the zip; its downloads show the progress. If it fails there, the zip isn't
            complete: export again.
          </span>
        )}
        {zip?.state === "failed" && <span className="text-destructive">{zip.message}</span>}
        {exporting.isError && <span className="text-destructive">{exporting.error.message}</span>}
      </p>
      {zip?.state === "started" && missing.isError && (
        <p role="status" className="mt-2 max-w-[65ch] text-sm text-muted-foreground">
          Couldn't check whether every photo and video is in storage. If some aren't, missing.txt in the zip lists them.
        </p>
      )}
      {zip?.state === "started" && !!missing.data?.length && <MissingFiles files={missing.data} />}
    </div>
  );
}

interface ChosenFile extends ExportFile {
  name: string;
}

function ImportPanel() {
  const { isGuest } = useAuth();
  const queryClient = useQueryClient();
  const [file, setFile] = useState<ChosenFile | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [result, setResult] = useState<ImportResponse | null>(null);
  const [passphrase, setPassphrase] = useState("");
  // How many preferences the last import applied to this device.
  const [applied, setApplied] = useState<number | null>(null);

  const run = useMutation({
    mutationFn: ({ dryRun, unlock }: { dryRun: boolean; unlock?: boolean }) => {
      // Unlocking checks every part, which also lists them.
      if (unlock) return importExport(file!, [], [], true, passphrase);
      const inFile = file!.parts.filter((p) => p.known && !isExportOnly(p.name)).map((p) => p.name);
      return importExport(file!, chosen, inFile, dryRun, passphrase);
    },
    onSuccess: (res, { unlock }) => {
      setResult(res);
      if (unlock && file) {
        const parts = partsOf(res);
        setFile({ ...file, parts });
        setChosen(parts.filter((p) => p.known && !isExportOnly(p.name)).map((p) => p.name));
      }
      if (res.dry_run) return;
      // A real import changes data every page reads.
      queryClient.invalidateQueries();
      const prefs = res.parts[PREFERENCES_PART];
      setApplied(prefs?.data ? applyPreferences(prefs.data) : null);
    },
    onError: () => setResult(null),
  });

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    setFile(null);
    setResult(null);
    setFileError(null);
    setPassphrase("");
    setApplied(null);
    run.reset();
    if (!picked) return;
    try {
      const opened = await openExportFile(picked);
      setFile({ name: picked.name, ...opened });
      setChosen(opened.parts.filter((p) => p.known && !isExportOnly(p.name)).map((p) => p.name));
    } catch (err) {
      setFileError(err instanceof ExportFileError ? err.message : "Couldn't read this file.");
    }
  };

  const busy = run.isPending;
  return (
    <div>
      <PanelTitle>Import</PanelTitle>
      <p className="mt-1 max-w-[65ch] text-sm text-muted-foreground">
        Brings a file's parts into your own data. Anything you already have is skipped, so importing twice changes nothing.
      </p>

      {isGuest ? (
        <p className="mt-3 text-sm text-muted-foreground">The demo account can't import. Create an account to keep your data.</p>
      ) : (
        <>
          <div className="mt-3 grid gap-2">
            <Label htmlFor="import-file">Export file</Label>
            <Input
              id="import-file"
              type="file"
              accept="application/json,.json,application/zip,.zip"
              onChange={choose}
              disabled={busy}
            />
          </div>
          {fileError && <p className="mt-2 text-sm text-destructive">{fileError}</p>}

          {file?.encrypted && file.parts.length === 0 && (
            <form
              className="mt-3 grid gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                run.mutate({ dryRun: true, unlock: true });
              }}
            >
              <Label htmlFor="import-passphrase">This export is encrypted. Its passphrase:</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id="import-passphrase"
                  type="password"
                  autoComplete="current-password"
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  className="min-h-11 max-w-xs"
                  disabled={busy}
                />
                <Button type="submit" variant="outline" className="min-h-11" disabled={!passphrase || busy}>
                  <KeyRound className="h-4 w-4" aria-hidden />
                  {busy ? "Opening…" : "Open"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Opening checks every part without writing anything, so a large export takes a while to upload.
              </p>
            </form>
          )}

          {file && file.parts.length > 0 && (
            <>
              <div className="mt-3" role="group" aria-label="Parts to import">
                {file.parts.map((p) => {
                  const known = EXPORT_PARTS.find((k) => k.name === p.name);
                  const exportOnly = isExportOnly(p.name);
                  const detail = !p.known
                    ? "Not on this server; it will be skipped"
                    : exportOnly
                      ? "For reference only; importing never changes your account"
                      : p.version === 0
                      ? "An older export, from before versions"
                      : p.name === MEDIA_PART && file.zip
                      ? `Version ${p.version}, with ${file.mediaFiles} photo and video ${file.mediaFiles === 1 ? "file" : "files"}`
                      : `Version ${p.version}`;
                  return (
                    <PartCheckbox
                      key={p.name}
                      id={`import-part-${p.name}`}
                      label={known?.label ?? p.name}
                      detail={detail}
                      checked={p.known && !exportOnly && chosen.includes(p.name)}
                      disabled={!p.known || exportOnly || busy}
                      onChange={(on) => {
                        setChosen((c) => toggle(c, p.name, on));
                        setResult(null);
                      }}
                    />
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button variant="outline" className="min-h-11" disabled={!chosen.length || busy} onClick={() => run.mutate({ dryRun: true })}>
                  <FileCheck2 className="h-4 w-4" aria-hidden />
                  Check
                </Button>
                <Button className="min-h-11" disabled={!chosen.length || busy} onClick={() => run.mutate({ dryRun: false })}>
                  <Upload className="h-4 w-4" aria-hidden />
                  {busy && !run.variables?.dryRun ? "Importing…" : "Import"}
                </Button>
              </div>
            </>
          )}
          {run.isError && <p className="mt-2 text-sm text-destructive">{run.error.message}</p>}
          {applied !== null && (
            <p className="mt-3 flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
              Applied {applied} {applied === 1 ? "preference" : "preferences"} to this device.
              <Button variant="outline" className="min-h-11" onClick={() => window.location.reload()}>
                <RotateCw className="h-4 w-4" aria-hidden />
                Reload to see them
              </Button>
            </p>
          )}
          {result && <ImportResults result={result} />}
        </>
      )}
    </div>
  );
}

const STATUS_STYLE: Record<PartResult["status"], string> = {
  imported: "text-accent",
  skipped: "text-muted-foreground",
  failed: "text-destructive",
};

// partsOf lists the parts an encrypted export holds, from the check that
// opened it.
function partsOf(res: ImportResponse): FilePart[] {
  const known = (name: string) => EXPORT_PARTS.some((p) => p.name === name);
  return Object.entries(res.parts)
    .map(([name, r]) => ({ name, format: r.format ?? "", version: r.version ?? 1, known: known(name) }))
    .sort((a, b) => {
      const order = (n: string) => {
        const i = EXPORT_PARTS.findIndex((p) => p.name === n);
        return i < 0 ? EXPORT_PARTS.length : i;
      };
      return order(a.name) - order(b.name) || a.name.localeCompare(b.name);
    });
}

function statusLabel(r: PartResult, name: string): string {
  if (name === PREFERENCES_PART && r.data) return r.dry_run ? "Would apply to this device" : "Applied to this device";
  if (r.status === "imported") return r.dry_run ? "Would import" : "Imported";
  if (r.status === "skipped") return "Skipped";
  return r.dry_run ? "Would fail" : "Failed";
}

function ImportResults({ result }: { result: ImportResponse }) {
  return (
    <div className="mt-5" aria-live="polite">
      <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
        {result.dry_run ? "Check: nothing was written" : "Import result"}
      </p>
      <ul className="mt-2">
        {Object.entries(result.parts).map(([name, r]) => {
          const label = EXPORT_PARTS.find((p) => p.name === name)?.label ?? name;
          const counts = Object.entries(r.counts ?? {}).filter(([, c]) => c.created || c.skipped);
          return (
            <li key={name} className="border-b border-border py-3 last:border-b-0" data-testid={`import-result-${name}`}>
              <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-sm font-medium">{label}</span>
                <span
                  className={cn(
                    "font-mono text-[11px] uppercase tracking-[0.18em]",
                    name === PREFERENCES_PART && r.data ? STATUS_STYLE.imported : STATUS_STYLE[r.status],
                  )}
                >
                  ● {statusLabel(r, name)}
                </span>
              </div>
              {r.status === "imported" && counts.length > 0 && (
                <dl className="mt-2 grid grid-cols-[1fr_auto_auto] gap-x-4 gap-y-1 text-sm">
                  <dt className="sr-only">Kind</dt>
                  {counts.map(([entity, c]) => (
                    <div key={entity} className="contents">
                      <dt className="capitalize text-muted-foreground">{entity.replace(/_/g, " ")}</dt>
                      <dd className="tabular-nums">{c.created} new</dd>
                      <dd className="tabular-nums text-muted-foreground">{c.skipped} already here</dd>
                    </div>
                  ))}
                </dl>
              )}
              {r.status === "imported" && counts.length === 0 && <p className="mt-1 text-sm text-muted-foreground">Nothing in this part.</p>}
              {r.status === "imported" && (r.warnings?.length ?? 0) > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Left out {r.warnings!.length}: {r.warnings![0].reason}
                  {r.warnings!.length > 1 && " (and others like it)"}
                </p>
              )}
              {r.errors?.length > 0 && !(name === PREFERENCES_PART && r.data) && (
                <ul className="mt-2 space-y-1 text-sm">
                  {r.errors.slice(0, 5).map((e, i) => (
                    <li key={i} className={r.status === "failed" ? "text-destructive" : "text-muted-foreground"}>
                      {e.entity !== "part" && <span className="capitalize">{e.entity} </span>}
                      {e.id && <span className="font-mono text-xs">{e.id.slice(0, 8)} </span>}
                      {e.reason}
                    </li>
                  ))}
                  {r.errors.length > 5 && <li className="text-muted-foreground">and {r.errors.length - 5} more</li>}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
