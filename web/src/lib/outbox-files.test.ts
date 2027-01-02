import { describe, expect, it } from "vitest";
import { type QueuedFile, refusedFile, reservationBody, sendFiles, uploadProgress, withoutReasons } from "@/lib/outbox-files";
import { noteItem } from "@/lib/outbox-notes";
import type { OutboxItem } from "@/lib/outbox";

const now = new Date("2026-11-29T09:00:00.000Z");
const blob = (size: number, type = "image/webp") => new Blob([new Uint8Array(size)], { type });

const photo = (id: string, over: Partial<QueuedFile> = {}): QueuedFile => ({
  id,
  name: `${id}.png`,
  kind: "image",
  content_type: "image/webp",
  blob: blob(10),
  width: 4,
  height: 3,
  ...over,
});

const withFiles = (files: QueuedFile[]) =>
  noteItem({ account: "u1", id: "n1", text: "look", now, seq: 0, queued: new Set(), files });

const link = (url: string) => ({ url, method: "PUT", headers: { "Content-Type": "image/webp" } });

// A fake coreban and bucket that answer as told and note what was asked.
function fake(answers: { reserve?: (body: { id: string }) => { status?: number; body?: unknown }; put?: number }) {
  const calls: string[] = [];
  const saved: OutboxItem[] = [];
  return {
    calls,
    saved,
    io: {
      reserve: async (body: ReturnType<typeof reservationBody>) => {
        calls.push(`reserve ${body.id}`);
        return (
          answers.reserve?.(body) ?? {
            status: 201,
            body: { id: body.id, upload: link(`/b/${body.id}`), poster_upload: link(`/b/${body.id}.poster`) },
          }
        );
      },
      put: async (l: { url: string }) => {
        calls.push(`put ${l.url}`);
        return answers.put ?? 200;
      },
      save: async (item: OutboxItem) => {
        saved.push(item);
      },
    },
  };
}

describe("noteItem with files", () => {
  it("names its files as the note's attachments, by the ids the web picked", () => {
    const item = withFiles([photo("a"), photo("b")]);
    expect(item.body).toMatchObject({ id: "n1", text: "look", attachments: ["a", "b"] });
    expect(item.files?.map((f) => f.id)).toEqual(["a", "b"]);
  });
});

describe("reservationBody", () => {
  it("declares the prepared file, and its poster's size, under the web's id", () => {
    const video = photo("v", {
      kind: "video",
      content_type: "video/mp4",
      blob: blob(30, "video/mp4"),
      poster: blob(5),
    });
    expect(reservationBody(video)).toEqual({
      id: "v",
      kind: "video",
      content_type: "video/mp4",
      size: 30,
      width: 4,
      height: 3,
      poster: { size: 5 },
    });
    expect(reservationBody(photo("a")).poster).toBeUndefined();
  });
});

describe("sendFiles", () => {
  it("reserves and uploads each file, and keeps that it is up", async () => {
    const video = photo("v", { kind: "video", content_type: "video/mp4", poster: blob(5) });
    const f = fake({});
    const r = await sendFiles(withFiles([photo("a"), video]), f.io);
    expect(r.ok).toBe(true);
    expect(f.calls).toEqual(["reserve a", "put /b/a", "reserve v", "put /b/v", "put /b/v.poster"]);
    expect(r.item.files?.every((x) => x.uploaded)).toBe(true);
    expect(f.saved.at(-1)?.files?.every((x) => x.uploaded)).toBe(true);
  });

  it("doesn't upload again a file already up whose reservation is still kept", async () => {
    const f = fake({ reserve: (b) => ({ status: 200, body: { id: b.id, upload: link(`/b/${b.id}`) } }) });
    const r = await sendFiles(withFiles([photo("a", { uploaded: true })]), f.io);
    expect(r.ok).toBe(true);
    expect(f.calls).toEqual(["reserve a"]);
  });

  it("uploads again a file whose reservation coreban had cleared", async () => {
    const f = fake({});
    await sendFiles(withFiles([photo("a", { uploaded: true })]), f.io);
    expect(f.calls).toEqual(["reserve a", "put /b/a"]);
  });

  it("skips a file a note has already taken", async () => {
    const f = fake({ reserve: (b) => ({ status: 200, body: { id: b.id, posted: true } }) });
    const r = await sendFiles(withFiles([photo("a")]), f.io);
    expect(r.ok).toBe(true);
    expect(f.calls).toEqual(["reserve a"]);
  });

  it("stops at a refused reservation, saying which file and why", async () => {
    const f = fake({
      reserve: (b) => (b.id === "b" ? { status: 409, body: { error: "over your quota" } } : undefined!),
    });
    const r = await sendFiles(withFiles([photo("a"), photo("b"), photo("c")]), f.io);
    expect(r).toMatchObject({ ok: false, status: 409, body: { error: "over your quota" }, file: "b" });
    expect(f.calls).not.toContain("reserve c");
    expect(r.item.files?.[0].uploaded).toBe(true);
  });

  it("stops at an upload the bucket didn't take", async () => {
    const f = fake({ put: 503 });
    const r = await sendFiles(withFiles([photo("a")]), f.io);
    expect(r).toMatchObject({ ok: false, status: 503, file: "a" });
    expect(r.item.files?.[0].uploaded).toBeFalsy();
  });

  it("retries an upload the bucket refused, with a fresh link next time", async () => {
    const f = fake({ put: 403 });
    const r = await sendFiles(withFiles([photo("a")]), f.io);
    // A 502 is tried again, and isn't taken for no connection; why goes with it.
    expect(r).toMatchObject({ ok: false, status: 502, body: { error: "The photo storage refused it (403)." }, file: "a" });
  });

  it("stops at a network error with no status", async () => {
    const f = fake({ reserve: () => ({ status: undefined }) });
    const r = await sendFiles(withFiles([photo("a")]), f.io);
    expect(r).toMatchObject({ ok: false, status: undefined, file: "a" });
  });
});

describe("uploadProgress", () => {
  it("is the bytes of the files already up, or the note's current upload", () => {
    const item = withFiles([photo("a"), photo("b")]);
    expect(uploadProgress(item)).toEqual({ done: 0, total: 20 });
    expect(uploadProgress(item, 5)).toEqual({ done: 5, total: 20 });
    expect(uploadProgress(withFiles([photo("a", { uploaded: true }), photo("b")]))).toEqual({
      done: 10,
      total: 20,
    });
    expect(uploadProgress(item, 40)).toEqual({ done: 20, total: 20 });
  });
});

describe("refusedFile", () => {
  it("marks the note couldn't send with the file's name and coreban's reason", () => {
    const item = refusedFile(withFiles([photo("a"), photo("b")]), "b", 409, { error: "over your quota" });
    expect(item.state).toBe("refused");
    expect(item.reason).toBe("b.png: over your quota");
    expect(item.files?.find((f) => f.id === "b")?.reason).toBe("over your quota");
    expect(item.files?.find((f) => f.id === "a")?.reason).toBeUndefined();
  });
});

describe("withoutReasons", () => {
  it("clears what was refused, for a retry", () => {
    const item = refusedFile(withFiles([photo("a")]), "a", 400, { error: "bad type" });
    expect(withoutReasons(item.files!)[0]).not.toHaveProperty("reason");
  });
});
