import { apiBaseUrl as url, ApiError } from "@/lib/api";
import { isZip, listZip, readZipText, ZipError } from "@/lib/zip";
import { readPreferences } from "@/lib/preferences";
import type { FilePart, ImportResponse } from "@/types/export";

// The parts this gateway offers, in its export order. Adding a service's
// part is one entry here and one in the gateway's export.Parts.
export const EXPORT_PARTS = [
  { name: "budget", format: "coregateway.budget", label: "Budget", blurb: "Expenses, incomes, recurring rules, tags, your money plan and trips" },
  { name: "kanban", format: "coregateway.kanban", label: "Kanban and Feed", blurb: "Boards, cards, reminders, quests and notes" },
  { name: "draw", format: "coregateway.draw", label: "Draw", blurb: "Whiteboards with their side docs" },
  { name: "account", format: "coregateway.account", label: "Account", blurb: "Your email, role and timezone, for reference", exportOnly: true },
  {
    name: "preferences",
    format: "coregateway.preferences",
    label: "This device's preferences",
    blurb: "Theme, how Kanban opens, views and the like; an import applies them to the device it runs on",
  },
] as const;

// The part an export fills from this device, not a service.
export const PREFERENCES_PART = "preferences";

// The passphrase header an encrypted import sends; every age file opens
// with AGE_HEADER.
const PASSPHRASE_HEADER = "X-Export-Passphrase";
const AGE_HEADER = "age-encryption.org/v1\n";
export const MIN_PASSPHRASE = 8;

// exportOptions is the body of a POST export: the passphrase that encrypts
// it (and lets it carry calendar addresses), and this device's preferences
// when that part is chosen.
function exportOptions(parts: string[], passphrase: string): { passphrase?: string; preferences?: string } {
  const out: { passphrase?: string; preferences?: string } = {};
  if (passphrase) out.passphrase = passphrase;
  if (parts.includes(PREFERENCES_PART)) out.preferences = JSON.stringify(readPreferences());
  return out;
}

// isExportOnly is a part an import reads but never applies.
export function isExportOnly(name: string): boolean {
  return EXPORT_PARTS.some((p) => p.name === name && "exportOnly" in p && p.exportOnly);
}

export const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
// The part whose photos and videos a zip export carries.
export const MEDIA_PART = "kanban";

const BUNDLE_FORMAT = "coregateway.export";
// An export from before parts were versioned: the budget's own rows.
const LEGACY_BUDGET_KEYS = ["expenses", "incomes", "tags", "recurring_expenses", "recurring_incomes"];

export class ExportFileError extends Error {}

async function failure(res: Response, fallback: string): Promise<never> {
  const body = await res.json().catch(() => null);
  throw new ApiError(res.status, typeof body?.error === "string" ? body.error : fallback);
}

// partsQuery is ?parts= for a choice, or nothing when it is every part, so
// the gateway answers with a bundle even while it has only one part.
function partsQuery(parts: string[], all: readonly string[]): string {
  const everything = all.length === parts.length && all.every((p) => parts.includes(p));
  return everything ? "" : `parts=${parts.map(encodeURIComponent).join(",")}`;
}

function exportUrl(parts: string[], media: boolean): string {
  const query = [partsQuery(parts, EXPORT_PARTS.map((p) => p.name)), media ? "media=true" : ""].filter(Boolean).join("&");
  return `${url}/api/export${query ? `?${query}` : ""}`;
}

// downloadExport saves the chosen parts as one JSON file (at most 25 MB),
// encrypted when a passphrase is given, as the gateway names it, and
// returns that name.
export async function downloadExport({ parts, passphrase = "" }: { parts: string[]; passphrase?: string }): Promise<string> {
  const res = await fetch(exportUrl(parts, false), {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      passphrase: passphrase || undefined,
      preferences: parts.includes(PREFERENCES_PART) ? readPreferences() : undefined,
    }),
  });
  if (!res.ok) await failure(res, "Export failed");
  const name = /filename="?([^";]+)"?/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "coregateway-export.json";
  const href = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(href);
  return name;
}

// MissingFile is a photo or video whose file isn't in storage, so a zip
// leaves it out (and lists it in missing.txt).
export interface MissingFile {
  id: string;
  kind: string;
  name?: string;
  note_date: string;
}

export async function fetchMissingFiles(): Promise<MissingFile[]> {
  const res = await fetch(`${url}/api/coreban/export/missing`, { credentials: "include" });
  if (!res.ok) await failure(res, "Couldn't check your photos and videos");
  return ((await res.json()) as { missing: MissingFile[] }).missing;
}

// missingLabel is "beach.mp4, in a note of Nov 27, 2026".
export function missingLabel(f: MissingFile): string {
  const what = f.name || (f.kind === "video" ? "A video" : f.kind === "image" ? "A photo" : "A file");
  const day = new Date(f.note_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return `${what}, in a note of ${day}`;
}

// startMediaExport downloads the chosen parts with their photos and videos
// as a zip, which may be many gigabytes. A hidden iframe hands the request
// to the browser's own download manager, which streams the zip to disk as
// it arrives, so the page never holds it. A zip download loads nothing into
// the iframe; a failure before the zip starts is the gateway's JSON error,
// which does, and onError gets its message. The request is a form post, so
// a passphrase never sits in a URL.
export function startMediaExport(parts: string[], passphrase: string, onError: (message: string) => void): void {
  document.getElementById(MEDIA_FRAME)?.remove();
  document.getElementById(MEDIA_FORM)?.remove();
  const frame = document.createElement("iframe");
  frame.id = MEDIA_FRAME;
  frame.name = MEDIA_FRAME;
  frame.hidden = true;
  frame.title = "Export download";
  document.body.appendChild(frame);
  frame.addEventListener("load", () => onError(frameError(frame)));

  const form = document.createElement("form");
  form.id = MEDIA_FORM;
  form.method = "POST";
  form.action = exportUrl(parts, true);
  form.target = MEDIA_FRAME;
  form.hidden = true;
  for (const [name, value] of Object.entries(exportOptions(parts, passphrase))) {
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
  // The passphrase leaves the page with the request.
  form.remove();
}

const MEDIA_FORM = "coregateway-media-export-form";

const MEDIA_FRAME = "coregateway-media-export";

// frameError is the gateway's error from a failed export the iframe
// loaded. Its text is readable only on the app's own origin (production,
// where nginx serves /api/); elsewhere it is a generic message.
function frameError(frame: HTMLIFrameElement): string {
  try {
    const text = frame.contentDocument?.body?.textContent ?? "";
    const body = JSON.parse(text) as { error?: unknown };
    if (typeof body.error === "string") return body.error;
  } catch {
    // another origin, or not the gateway's JSON
  }
  return "Export failed. Try again.";
}

// readExportFile lists the parts in a file: a bundle's parts, one part's
// own file, or an unversioned budget export.
export function readExportFile(text: string): FilePart[] {
  let top: unknown;
  try {
    top = JSON.parse(text);
  } catch {
    throw new ExportFileError("This file isn't JSON.");
  }
  if (!top || typeof top !== "object" || Array.isArray(top)) throw new ExportFileError("This file isn't an export.");
  const file = top as Record<string, unknown>;
  const known = (name: string) => EXPORT_PARTS.some((p) => p.name === name);

  if (file.format === BUNDLE_FORMAT) {
    const parts = file.parts && typeof file.parts === "object" ? (file.parts as Record<string, Record<string, unknown>>) : {};
    const found = Object.entries(parts).map(([name, part]) => ({
      name,
      format: typeof part?.format === "string" ? part.format : "",
      version: typeof part?.version === "number" ? part.version : 0,
      known: known(name),
    }));
    if (!found.length) throw new ExportFileError("This export has no parts.");
    return sortParts(found);
  }
  if (typeof file.format === "string") {
    const part = EXPORT_PARTS.find((p) => p.format === file.format);
    if (!part) throw new ExportFileError(`This file is a ${file.format} file, not an export.`);
    return [{ name: part.name, format: part.format, version: typeof file.version === "number" ? file.version : 0, known: true }];
  }
  if (LEGACY_BUDGET_KEYS.some((k) => k in file)) {
    return [{ name: "budget", format: "coregateway.budget", version: 0, known: true }];
  }
  throw new ExportFileError("This file isn't an export.");
}

function sortParts(parts: FilePart[]): FilePart[] {
  const order = (name: string) => {
    const i = EXPORT_PARTS.findIndex((p) => p.name === name);
    return i < 0 ? EXPORT_PARTS.length : i;
  };
  return [...parts].sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name));
}

// ExportFile is a chosen file ready to import: the JSON text, or a zip with
// its photos and videos (sent whole, as it is, or only its export.json when
// no part with media is imported).
export interface ExportFile {
  body: string | Blob;
  // An encrypted export: its parts are known only once the gateway opens
  // it with the passphrase (a check), so parts starts empty.
  encrypted?: boolean;
  // The export file's own text: the JSON, or a zip's export.json.
  json: string;
  zip: boolean;
  parts: FilePart[];
  // How many photo, video and poster files a zip holds.
  mediaFiles: number;
}

// openExportFile reads a chosen file: a JSON export, or a zip whose
// export.json lists its parts.
export async function openExportFile(file: Blob): Promise<ExportFile> {
  if ((await file.slice(0, AGE_HEADER.length).text()) === AGE_HEADER) {
    // A zip or JSON inside; the gateway reads it with the passphrase.
    return { body: file, json: "", zip: false, encrypted: true, parts: [], mediaFiles: 0 };
  }
  if (!(await isZip(file))) {
    if (file.size > MAX_IMPORT_BYTES) throw new ExportFileError("This file is larger than 25 MB.");
    const text = await file.text();
    return { body: text, json: text, zip: false, parts: readExportFile(text), mediaFiles: 0 };
  }
  // No size check: the server holds a zip's photos and videos to your
  // storage quota as it reads them.
  try {
    const entries = await listZip(file);
    const main = entries.find((e) => e.name === "export.json");
    if (!main) throw new ExportFileError("This zip has no export.json, so it isn't an export.");
    if (entries[0] !== main) throw new ExportFileError("export.json must be the zip's first file; export the zip again.");
    const json = await readZipText(file, main);
    const parts = readExportFile(json);
    const mediaFiles = entries.filter((e) => e.name.startsWith("media/") && !e.name.endsWith("/")).length;
    return { body: file, json, zip: true, parts, mediaFiles };
  } catch (err) {
    if (err instanceof ZipError) throw new ExportFileError(err.message);
    throw err;
  }
}

// importExport sends the file as it is, with the parts to bring in. A dry
// run reports what would happen and writes nothing.
export async function importExport(
  file: ExportFile,
  parts: string[],
  inFile: string[],
  dryRun: boolean,
  passphrase = "",
): Promise<ImportResponse> {
  const query = [partsQuery(parts, inFile), dryRun ? "dry_run=true" : ""].filter(Boolean).join("&");
  if (file.encrypted) {
    // Sent as it is; the gateway decrypts it as it arrives.
    const res = await fetch(`${url}/api/import${query ? `?${query}` : ""}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream", [PASSPHRASE_HEADER]: passphrase },
      credentials: "include",
      body: file.body,
    });
    if (!res.ok) await failure(res, "Import failed");
    return res.json();
  }
  // The media go only with the part they belong to.
  const zip = file.zip && parts.includes(MEDIA_PART);
  const res = await fetch(`${url}/api/import${query ? `?${query}` : ""}`, {
    method: "POST",
    headers: { "Content-Type": zip ? "application/zip" : "application/json" },
    credentials: "include",
    body: zip ? file.body : file.json,
  });
  if (!res.ok) await failure(res, "Import failed");
  return res.json();
}
