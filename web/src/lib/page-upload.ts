import { apiBaseUrl } from "@/lib/api";
import { prepare, type AttachmentKind } from "@/lib/attachments";
import { newId } from "@/lib/new-id";
import { ATTACHMENTS_PATH } from "@/lib/outbox-files";
import { attachmentName } from "@/lib/page-attachments";
import type { Note } from "@/types/feed";

// attachToPage adds a file pasted or dropped into a page (coregateway#166):
// prepared as the Feed prepares one (an image to WebP), named for the
// vault's attachments folder, put in the bucket, and added to the page. It
// is online only: a page's attachment is linked from its text by name, so
// it is sent while the page is open. It throws why a file didn't go.

export interface Attached {
  note: Note;
  name: string;
  kind: AttachmentKind;
}

const json = { "Content-Type": "application/json" };

async function reason(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null);
  return typeof body?.error === "string" ? body.error : `${fallback} (error ${res.status})`;
}

// freeName is the first of name, "name 2", … the vault's attachments
// folder doesn't hold yet (coreban#64). Where coreban can't say, the name
// stands: an image's or video's time already sets it apart.
async function freeName(name: string): Promise<string> {
  try {
    const res = await fetch(`${apiBaseUrl}/api/coreban/vault/free-name?name=${encodeURIComponent(name)}`, {
      credentials: "include",
    });
    if (!res.ok) return name;
    const body = (await res.json()) as { name?: unknown };
    return typeof body.name === "string" && body.name ? body.name : name;
  } catch {
    return name;
  }
}

async function put(link: { url: string; method: string; headers: Record<string, string> }, blob: Blob) {
  const res = await fetch(link.url, { method: link.method, headers: link.headers, body: blob });
  if (!res.ok) throw new Error(`Couldn't upload the file (error ${res.status})`);
}

export async function attachToPage(noteId: string, file: File, title: string, now = new Date()): Promise<Attached> {
  // Only an admin's page takes attachments.
  const p = await prepare(file, true);
  const name = await freeName(attachmentName({ kind: p.kind, contentType: p.contentType, name: file.name }, title, now));

  const reserved = await fetch(`${apiBaseUrl}${ATTACHMENTS_PATH}`, {
    method: "POST",
    headers: json,
    credentials: "include",
    body: JSON.stringify({
      id: newId(),
      kind: p.kind,
      content_type: p.contentType,
      size: p.blob.size,
      width: p.width,
      height: p.height,
      poster: p.poster ? { size: p.poster.size } : undefined,
      name,
    }),
  });
  if (!reserved.ok) throw new Error(await reason(reserved, `Couldn't attach ${file.name}`));
  const r = (await reserved.json()) as {
    id: string;
    upload?: { url: string; method: string; headers: Record<string, string> };
    poster_upload?: { url: string; method: string; headers: Record<string, string> };
  };
  if (!r.upload) throw new Error(`Couldn't attach ${file.name}`);
  await put(r.upload, p.blob);
  if (p.poster && r.poster_upload) await put(r.poster_upload, p.poster);

  const added = await fetch(`${apiBaseUrl}/api/coreban/notes/${noteId}/attachments`, {
    method: "POST",
    headers: json,
    credentials: "include",
    body: JSON.stringify({ attachments: [r.id] }),
  });
  if (!added.ok) throw new Error(await reason(added, `Couldn't attach ${file.name}`));
  return { note: (await added.json()) as Note, name, kind: p.kind };
}
