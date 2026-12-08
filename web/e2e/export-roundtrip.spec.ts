import { createHash, randomUUID } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { request as playwrightRequest, type APIRequestContext } from "@playwright/test";
import { ADMIN, API_URL as api, expect, test } from "./fixtures";

// Export and import, end to end on the disposable stack (real gateway,
// coreban, corefinance, coredraw, Postgres and S3): an account is filled
// with every kind of record each service exports, then:
//
//   1. its encrypted zip (media, calendar addresses, preferences) is
//      imported into a brand-new account, which copies every row under ids
//      derived for it (ADR-0008), and the two accounts' exports must match
//      field for field once those ids are mapped back;
//   2. importing the same file again changes nothing, in either account;
//   3. rows deleted from the first account come back with their own ids;
//   4. a wrong passphrase is refused before anything is written.

const PASSPHRASE = "round trip passphrase";
const PIXEL = Buffer.from("UklGRhoAAABXRUJQVlA4TA0AAAAvAAAAEAcQERGIiP4HAA==", "base64");
const PREFERENCES = { "core-theme": "paper", "kanban-open-default": "on", "kanban-default-board-calendars": "on" };

// A test this thorough wants room: it seeds, exports and imports three times.
test.setTimeout(180_000);

type Json = Record<string, unknown>;

async function ok<T = Json>(res: Promise<import("@playwright/test").APIResponse>, what: string): Promise<T> {
  const r = await res;
  const text = await r.text();
  expect(r.ok(), `${what}: ${r.status()} ${text}`).toBe(true);
  return (text ? JSON.parse(text) : {}) as T;
}

// newAccount makes a user through the admin and signs a request context in
// as them. It returns the context and the user's id.
async function newAccount(label: string): Promise<{ ctx: APIRequestContext; id: string }> {
  const admin = await playwrightRequest.newContext({ baseURL: api });
  await ok(admin.post("/api/auth/login", { data: { email: ADMIN.email, password: ADMIN.password } }), "admin login");
  const email = `${label}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@e2e.local`;
  const password = "round-trip-pass-123";
  const user = await ok<{ id: string }>(admin.post("/api/users", { data: { email, password, role: "user" } }), "create user");
  await admin.dispose();
  const ctx = await playwrightRequest.newContext({ baseURL: api });
  await ok(ctx.post("/api/auth/login", { data: { email, password } }), "login");
  return { ctx, id: user.id };
}

const today = () => new Date().toISOString().slice(0, 10);
const daysFrom = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

// seed fills an account with one or more of every record the export carries.
async function seed(ctx: APIRequestContext) {
  const s: Record<string, string> = {};
  // Budget: a tag, a tagged expense, an income, a recurring rule.
  const tag = await ok<{ id: string }>(ctx.post("/api/budget/tags", { data: { name: "Trip" } }), "tag");
  const expense = await ok<{ id: string }>(
    ctx.post("/api/budget/expenses", {
      data: { amount: 420.5, currency: "PHP", description: "Ramen", expense_date: today(), priority: "want", status: "posted", is_debt: false },
    }),
    "expense",
  );
  s.expense = expense.id;
  await ok(ctx.post(`/api/budget/expenses/${expense.id}/tags`, { data: { tag_id: tag.id } }), "tag the expense");
  const categories = await ok<{ id: string; name: string }[]>(ctx.get("/api/budget/income-categories"), "income categories");
  await ok(
    ctx.post("/api/budget/incomes", {
      data: { amount: 1000, currency: "USD", date: today(), description: "Freelance", category_id: categories[0].id, priority: "need", status: "posted" },
    }),
    "income",
  );
  await ok(
    ctx.post("/api/budget/recurring-expenses", {
      data: { amount: 999, currency: "PHP", description: "Internet", recurring_type: "monthly", start_date: daysFrom(-40), priority: "need", status: "posted" },
    }),
    "recurring expense",
  );

  // Kanban: a continuous board with labels, cards (dated, timed, archived),
  // a template; made the default.
  const work = await ok<{ id: string; columns: { id: string; status: string }[] }>(
    ctx.post("/api/coreban/boards", { data: { name: "Work" } }),
    "board",
  );
  s.board = work.id;
  const todo = work.columns.find((c) => c.status === "todo")!.id;
  const done = work.columns.find((c) => c.status === "done")!.id;
  const urgent = await ok<{ id: string }>(ctx.post(`/api/coreban/boards/${work.id}/labels`, { data: { name: "Urgent", color: "danger" } }), "label");
  const client = await ok<{ id: string }>(ctx.post(`/api/coreban/boards/${work.id}/labels`, { data: { name: "Client" } }), "label");
  const report = await ok<{ id: string }>(
    ctx.post(`/api/coreban/boards/${work.id}/cards`, { data: { column_id: todo, title: "Write the report" } }),
    "card",
  );
  s.card = report.id;
  await ok(
    ctx.patch(`/api/coreban/boards/${work.id}/cards/${report.id}`, {
      data: { description: "- [ ] intro\n- [ ] numbers", due: { date: daysFrom(3) } },
    }),
    "card due",
  );
  await ok(ctx.put(`/api/coreban/boards/${work.id}/cards/${report.id}/labels/${urgent.id}`), "card label");
  await ok(ctx.put(`/api/coreban/boards/${work.id}/cards/${report.id}/labels/${client.id}`), "card label");
  const call = await ok<{ id: string }>(
    ctx.post(`/api/coreban/boards/${work.id}/cards`, { data: { column_id: done, title: "Call the client" } }),
    "card",
  );
  await ok(ctx.patch(`/api/coreban/boards/${work.id}/cards/${call.id}`, { data: { due: { at: `${daysFrom(-1)}T15:30` } } }), "card due at");
  const old = await ok<{ id: string }>(ctx.post(`/api/coreban/boards/${work.id}/cards`, { data: { column_id: todo, title: "Old idea" } }), "card");
  await ok(ctx.patch(`/api/coreban/boards/${work.id}/cards/${old.id}`, { data: { archived: true } }), "archive card");
  await ok(
    ctx.post(`/api/coreban/boards/${work.id}/templates`, {
      data: { name: "Client email", title: "[Client] ", description: "Hi,", label_ids: [client.id] },
    }),
    "template",
  );
  await ok(ctx.patch(`/api/coreban/boards/${work.id}`, { data: { default: true } }), "default board");

  // A weekly board with a week goal, a planned card and one in the Backlog.
  const week = await ok<{ id: string; columns: { id: string; status: string }[] }>(
    ctx.post("/api/coreban/boards", { data: { name: "Sprints" } }),
    "weekly board",
  );
  s.weekly = week.id;
  const weekly = await ok<{ week: string }>(ctx.patch(`/api/coreban/boards/${week.id}`, { data: { cadence: "weekly" } }), "cadence");
  const wtodo = week.columns.find((c) => c.status === "todo")!.id;
  await ok(ctx.post(`/api/coreban/boards/${week.id}/cards`, { data: { column_id: wtodo, title: "This week's card" } }), "planned card");
  await ok(ctx.post(`/api/coreban/boards/${week.id}/cards`, { data: { column_id: wtodo, title: "Someday", week: null } }), "backlog card");
  const board = await ok<{ week: string }>(ctx.get(`/api/coreban/boards/${week.id}`), "weekly board");
  await ok(ctx.patch(`/api/coreban/boards/${week.id}/weeks/${board.week ?? weekly.week}`, { data: { goal: "Ship it" } }), "week goal");

  // Reminders: one on a card, one recurring.
  await ok(
    ctx.post("/api/coreban/reminders", { data: { message: "Report", card_id: report.id, schedule: { kind: "once", at: `${daysFrom(2)}T09:00` } } }),
    "card reminder",
  );
  await ok(
    ctx.post("/api/coreban/reminders", { data: { message: "Stretch", schedule: { kind: "weekly", time: "07:30", weekdays: ["MO", "TH"] } } }),
    "recurring reminder",
  );

  // Feed: a note, a reply, a pinned page, a photo note.
  const first = await ok<{ id: string }>(ctx.post("/api/coreban/notes", { data: { text: "First thought" } }), "note");
  s.note = first.id;
  await ok(ctx.post("/api/coreban/notes", { data: { text: "A reply", reply_to: first.id } }), "reply");
  const page = await ok<{ id: string }>(ctx.post("/api/coreban/notes", { data: { text: "# Plan\n\nLong page text." } }), "page note");
  await ok(ctx.patch(`/api/coreban/notes/${page.id}`, { data: { page: true } }), "make page");
  await ok(ctx.patch(`/api/coreban/notes/${page.id}`, { data: { pinned: true } }), "pin");
  const reserved = await ok<{ id: string; upload: { url: string; headers: Record<string, string> } }>(
    ctx.post("/api/coreban/attachments", { data: { kind: "image", content_type: "image/webp", size: PIXEL.length, width: 1, height: 1 } }),
    "reserve upload",
  );
  expect((await ctx.put(reserved.upload.url, { headers: reserved.upload.headers, data: PIXEL })).ok()).toBe(true);
  const lunch = await ok<{ id: string }>(ctx.post("/api/coreban/notes", { data: { text: "Lunch", attachments: [reserved.id] } }), "photo note");
  s.photo = reserved.id;
  s.photoNote = lunch.id;

  // A calendar feed (it can't be fetched here; its address still travels).
  const feed = await ok<{ id: string }>(
    ctx.post("/api/coreban/calendars", {
      data: { address: `https://127.0.0.1/calendar/ical/me%40gmail.com/private-${randomUUID()}/basic.ics`, name: "Personal", color: "teal" },
    }),
    "calendar",
  );
  s.calendar = feed.id;

  // Draw: a board.
  const drawing = await ok<{ id: string }>(ctx.post("/api/coredraw/boards", { data: { title: "Sketch" } }), "draw board");
  s.drawing = drawing.id;
  return s;
}

// --- reading exports ---

interface Zip {
  json: Json;
  media: Map<string, Buffer>;
}

// unzip reads the gateway's zip: export.json and each media file.
function unzip(buf: Buffer): Zip {
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = new Map<string, Buffer>();
  for (let n = 0; n < count; n++) {
    const method = buf.readUInt16LE(p + 10);
    const size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28);
    const extra = buf.readUInt16LE(p + 30);
    const comment = buf.readUInt16LE(p + 32);
    const offset = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString();
    const start = offset + 30 + buf.readUInt16LE(offset + 26) + buf.readUInt16LE(offset + 28);
    const raw = buf.subarray(start, start + size);
    files.set(name, method === 8 ? inflateRawSync(raw) : Buffer.from(raw));
    p += 46 + nameLen + extra + comment;
  }
  const json = JSON.parse(files.get("export.json")!.toString()) as Json;
  files.delete("export.json");
  return { json, media: files };
}

async function exportZip(ctx: APIRequestContext): Promise<Zip> {
  const res = await ctx.get("/api/export?media=true");
  expect(res.ok(), await res.text().catch(() => "")).toBe(true);
  return unzip(await res.body());
}

async function encryptedExport(ctx: APIRequestContext): Promise<Buffer> {
  const res = await ctx.post("/api/export?media=true", { data: { passphrase: PASSPHRASE, preferences: PREFERENCES } });
  expect(res.ok(), await res.text().catch(() => "")).toBe(true);
  expect(res.headers()["content-disposition"]).toMatch(/\.zip\.age"$/);
  return res.body();
}

interface PartResult {
  status: string;
  counts?: Record<string, { created: number; skipped: number }>;
  errors?: { entity: string; reason: string }[];
  warnings?: { entity: string; reason: string }[];
  data?: Record<string, string>;
}

async function importFile(ctx: APIRequestContext, file: Buffer, query = "", passphrase = PASSPHRASE) {
  const res = await ctx.post(`/api/import${query}`, { headers: { "X-Export-Passphrase": passphrase, "Content-Type": "application/octet-stream" }, data: file });
  return { status: res.status(), body: (await res.json()) as { parts: Record<string, PartResult>; error?: string } };
}

function created(parts: Record<string, PartResult>): number {
  let n = 0;
  for (const p of Object.values(parts)) for (const c of Object.values(p.counts ?? {})) n += c.created;
  return n;
}

// deriveId is the id a copied row gets: uuidv5(namespace = owner, name =
// the original id's 16 bytes), as every service derives it.
function deriveId(owner: string, id: string): string {
  const hex = (u: string) => Buffer.from(u.replace(/-/g, ""), "hex");
  const h = createHash("sha1").update(hex(owner)).update(hex(id)).digest().subarray(0, 16);
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const s = h.toString("hex");
  return `${s.slice(0, 8)}-${s.slice(8, 12)}-${s.slice(12, 16)}-${s.slice(16, 20)}-${s.slice(20)}`;
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

// comparable is a part's data with what must differ between two exports
// taken apart: when each was written, ids (mapped by rename), and the order
// of lists, which follow ids where nothing else orders them (a column's
// cards keep their own position field).
function comparable(part: unknown, rename: (id: string) => string = (id) => id): unknown {
  const text = JSON.stringify(part, (key, value) => (key === "exported_at" ? undefined : value)).replace(UUID, rename);
  return canonical(JSON.parse(text));
}

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) {
    return v.map(canonical).sort((x, y) => JSON.stringify(x).localeCompare(JSON.stringify(y)));
  }
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v as Json).map(([k, x]) => [k, canonical(x)]));
  }
  return v;
}

const DATA_PARTS = ["budget", "kanban", "draw"];

test("an account's encrypted export imports whole into a new account, and again changes nothing", async () => {
  const a = await newAccount("source");
  const b = await newAccount("copy");
  try {
    const seeded = await seed(a.ctx);
    const before = await exportZip(a.ctx);
    const parts = before.json.parts as Record<string, Json>;
    expect(Object.keys(parts).sort()).toEqual(["account", "budget", "draw", "kanban"]);
    const kanban = parts.kanban.data as Json;
    // Every kind of record is really there, so the comparisons below can't
    // pass on empty parts.
    const count = (part: string, key: string) => (((parts[part].data as Json)[key] as unknown[]) ?? []).length;
    // Ramen, and the monthly rule's entries since it started 40 days ago.
    expect(count("budget", "expenses")).toBeGreaterThanOrEqual(2);
    expect([count("budget", "tags"), count("budget", "rules"), count("budget", "incomes")]).toEqual([1, 1, 1]);
    expect(count("kanban", "boards")).toBe(2);
    expect(count("kanban", "reminders")).toBe(2);
    expect(count("kanban", "notes")).toBe(4);
    expect(count("draw", "boards")).toBe(1);
    // A plain export never carries a calendar's address.
    expect(kanban.calendars).toBeUndefined();
    expect(JSON.stringify(before.json)).not.toContain("private-");
    expect(before.media.get(`media/${seeded.photo}.webp`)).toEqual(PIXEL);

    const file = await encryptedExport(a.ctx);
    expect(file.subarray(0, 22).toString()).toBe("age-encryption.org/v1\n");
    expect(file.includes(Buffer.from("Write the report"))).toBe(false);

    // A wrong passphrase is refused before anything is written.
    const wrong = await importFile(b.ctx, file, "", "not the passphrase");
    expect(wrong.status).toBe(400);
    expect(wrong.body.error).toBe("wrong passphrase for this export");

    // A check writes nothing and reports every part.
    const check = await importFile(b.ctx, file, "?dry_run=true");
    expect(check.status).toBe(200);
    for (const name of DATA_PARTS) expect(check.body.parts[name]?.status, `${name}: ${JSON.stringify(check.body.parts[name])}`).toBe("imported");
    expect((await exportZip(b.ctx)).media.size).toBe(0);

    // The import copies everything into the new account.
    const imported = await importFile(b.ctx, file);
    expect(imported.status).toBe(200);
    for (const name of DATA_PARTS) {
      const r = imported.body.parts[name];
      expect(r.status, `${name}: ${JSON.stringify(r)}`).toBe("imported");
      expect(r.warnings ?? [], `${name} warnings`).toEqual([]);
    }
    expect(imported.body.parts.kanban.counts?.calendars).toEqual({ created: 1, skipped: 0 });
    expect(imported.body.parts.preferences.data).toEqual(PREFERENCES);
    expect(imported.body.parts.account.status).toBe("skipped");

    // Field for field the same, once B's derived ids are mapped back to A's.
    const after = await exportZip(b.ctx);
    const back = new Map<string, string>();
    for (const id of JSON.stringify(parts).match(UUID) ?? []) back.set(deriveId(b.id, id), id);
    const unmap = (id: string) => back.get(id) ?? id;
    const afterParts = after.json.parts as Record<string, Json>;
    for (const name of DATA_PARTS) {
      expect(comparable(afterParts[name], unmap), `the ${name} part`).toEqual(comparable(parts[name]));
    }
    // Every photo came with it, byte for byte, under its derived id.
    expect([...after.media.keys()].map((k) => k.replace(UUID, unmap)).sort()).toEqual([...before.media.keys()].sort());
    for (const [name, bytes] of before.media) expect(after.media.get(name.replace(UUID, (id) => deriveId(b.id, id)))).toEqual(bytes);

    // The calendar came with its secret address.
    const feeds = await ok<{ id: string; name: string; color: string; shown: boolean }[]>(b.ctx.get("/api/coreban/calendars"), "calendars");
    expect(feeds.map((f) => [f.name, f.color, f.shown])).toEqual([["Personal", "teal", true]]);
    const original = await ok<{ address: string }>(a.ctx.get(`/api/coreban/calendars/${seeded.calendar}/address`), "address");
    const copied = await ok<{ address: string }>(b.ctx.get(`/api/coreban/calendars/${feeds[0].id}/address`), "address");
    expect(copied.address).toBe(original.address);
    expect(feeds[0].id).toBe(deriveId(b.id, seeded.calendar));

    // Importing it again, into either account, changes nothing.
    for (const who of [b, a]) {
      const again = await importFile(who.ctx, file);
      expect(again.status).toBe(200);
      expect(created(again.body.parts), JSON.stringify(again.body.parts)).toBe(0);
    }
    expect(comparable((await exportZip(b.ctx)).json.parts)).toEqual(comparable(afterParts));
  } finally {
    await a.ctx.dispose();
    await b.ctx.dispose();
  }
});

test("deleted records come back with their own ids from the account's own export", async () => {
  const a = await newAccount("restore");
  try {
    const seeded = await seed(a.ctx);
    const before = await exportZip(a.ctx);
    const file = await encryptedExport(a.ctx);

    await ok(a.ctx.delete(`/api/coreban/boards/${seeded.weekly}`), "delete weekly board");
    // The photo note goes, file and all (a note with replies would leave
    // them quoting nothing, which an insert-only import doesn't undo).
    await ok(a.ctx.delete(`/api/coreban/notes/${seeded.photoNote}`), "delete photo note");
    await ok(a.ctx.delete(`/api/coreban/calendars/${seeded.calendar}`), "delete calendar");
    await ok(a.ctx.delete(`/api/budget/expenses/${seeded.expense}`), "delete expense");
    await ok(a.ctx.delete(`/api/coredraw/boards/${seeded.drawing}`), "delete draw board");

    const restored = await importFile(a.ctx, file);
    expect(restored.status).toBe(200);
    for (const name of DATA_PARTS) expect(restored.body.parts[name].status, JSON.stringify(restored.body.parts[name])).toBe("imported");
    const after = await exportZip(a.ctx);
    expect(after.media.get(`media/${seeded.photo}.webp`)).toEqual(PIXEL);
    // Same ids, same fields: nothing derived, nothing lost.
    for (const name of DATA_PARTS) {
      expect(comparable((after.json.parts as Json)[name]), `the ${name} part`).toEqual(comparable((before.json.parts as Json)[name]));
    }
    const feeds = await ok<{ id: string }[]>(a.ctx.get("/api/coreban/calendars"), "calendars");
    expect(feeds.map((f) => f.id)).toEqual([seeded.calendar]);
  } finally {
    await a.ctx.dispose();
  }
});
