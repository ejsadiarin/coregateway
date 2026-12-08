import { readFile, readdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { request as playwrightRequest } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

// The page vault (coreban#60): scripts/e2e-up.sh runs the
// coreban-vault-worker on .e2e/vault, the folder these tests read and write
// as the homelab's ~/vault/core would be. The vault is one per server, so
// these run one at a time and let it go at the end.

const vault = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.e2e/vault");

test.describe.configure({ mode: "serial" });

test.beforeEach(async ({ page }) => {
  await login(page);
});

test.afterEach(async ({ page }) => {
  await page.request.put(`${api}/api/coreban/vault`, { data: { mirror: false } });
});

test("an admin's pages go to the vault and come back edited", async ({ page }) => {
  await page.goto("/dashboard/settings#vault");
  const section = page.locator("section#vault");
  const toggle = section.getByRole("switch", { name: "Mirror my pages to the homelab vault" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  // A page made in Core becomes a file named by its title.
  const title = `Vault page ${Date.now().toString(36)}`;
  const posted = await page.request.post(`${api}/api/coreban/notes`, { data: { text: `${title}\nWritten in Core` } });
  expect(posted.ok(), await posted.text()).toBe(true);
  const id = ((await posted.json()) as { id: string }).id;
  expect((await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { page: true } })).ok()).toBe(true);

  const file = path.join(vault, `${title}.md`);
  await expect.poll(async () => readFile(file, "utf8").catch(() => ""), { timeout: 20_000 }).toContain(`core_id: ${id}`);

  // Edited in the vault, as Obsidian would save it, the page follows.
  const written = await readFile(file, "utf8");
  await writeFile(file, written.replace("Written in Core", "Written in Core\nEdited in the vault"));
  await expect
    .poll(async () => ((await (await page.request.get(`${api}/api/coreban/notes/${id}`)).json()) as { text: string }).text, {
      timeout: 20_000,
    })
    .toBe(`${title}\nWritten in Core\nEdited in the vault`);

  // Settings counts it, with the worker running.
  await page.reload();
  await expect(section.getByTestId("vault-state")).toContainText(/\d+ pages? (is|are) in the vault/);
  await expect(section.getByText("The vault worker isn't running")).toHaveCount(0);

  // Archived in Core, its file moves to the archive folder.
  expect((await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { archived: true } })).ok()).toBe(true);
  await expect
    .poll(async () => (await readdir(path.join(vault, "archive")).catch(() => [] as string[])).includes(`${title}.md`), { timeout: 20_000 })
    .toBe(true);
  expect((await readdir(vault)).includes(`${title}.md`)).toBe(false);
});

test("a new file in the vault becomes a page", async ({ page }) => {
  expect((await page.request.put(`${api}/api/coreban/vault`, { data: { mirror: true } })).ok()).toBe(true);
  const title = `From Obsidian ${Date.now().toString(36)}`;
  const file = path.join(vault, `${title}.md`);
  await writeFile(file, `# ${title}\n- written outside Core\n`);
  await expect.poll(async () => readFile(file, "utf8"), { timeout: 20_000 }).toMatch(/^---\ncore_id: [0-9a-f-]{36}\n/);
  const id = (await readFile(file, "utf8")).match(/core_id: ([0-9a-f-]{36})/)![1];

  await page.goto(`/dashboard/feed/pages/${id}`);
  await expect(page.getByText("written outside Core")).toBeVisible();
  expect((await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { archived: true } })).ok()).toBe(true);
});

test("a queued Core edit that lands after the vault's edit of the same line is kept as a conflict copy", async ({ page }) => {
  expect((await page.request.put(`${api}/api/coreban/vault`, { data: { mirror: true } })).ok()).toBe(true);
  const title = `Clash ${Date.now().toString(36)}`;
  const base = `${title}\ndraft`;
  const posted = await page.request.post(`${api}/api/coreban/notes`, { data: { text: base } });
  const id = ((await posted.json()) as { id: string }).id;
  expect((await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { page: true } })).ok()).toBe(true);
  const file = path.join(vault, `${title}.md`);
  await expect.poll(async () => readFile(file, "utf8").catch(() => ""), { timeout: 20_000 }).toContain(`core_id: ${id}`);

  // Obsidian's edit reaches Core first.
  await writeFile(file, (await readFile(file, "utf8")).replace("draft", "from the vault"));
  const text = async (n: string) =>
    ((await (await page.request.get(`${api}/api/coreban/notes/${n}`)).json()) as { text: string }).text;
  await expect.poll(() => text(id), { timeout: 20_000 }).toBe(`${title}\nfrom the vault`);

  // Then the edit Core's queue held, made earlier from the old text.
  const late = await page.request.patch(`${api}/api/coreban/notes/${id}`, {
    data: { text: `${title}\nfrom Core`, base, edited_at: new Date(Date.now() - 60_000).toISOString() },
  });
  expect(late.ok(), await late.text()).toBe(true);
  expect(await text(id)).toBe(`${title}\nfrom the vault`);

  // It isn't lost: the page points to its conflict copy, which holds it.
  await page.goto(`/dashboard/feed/pages/${id}`);
  const notice = page.getByTestId("conflict-notice");
  await expect(notice).toContainText("edited in two places at once");
  await notice.getByRole("link", { name: /conflict copy/ }).click();
  await expect(page.getByTestId("conflict-notice")).toContainText("This is a conflict copy of");
  await expect(page.getByText("from Core")).toBeVisible();
  const copy = page.url().split("/").pop()!;

  // The copy is a page with a file of its own in the vault.
  await expect
    .poll(async () => (await readdir(vault)).some((f) => f.startsWith(`${title} (conflict copy`)), { timeout: 20_000 })
    .toBe(true);
  for (const n of [copy, id]) {
    expect((await page.request.patch(`${api}/api/coreban/notes/${n}`, { data: { archived: true } })).ok()).toBe(true);
  }
});

test("an admin who stops being one lets go of the vault", async ({ page }) => {
  // A second admin takes the vault, then is made a plain user.
  const email = `vault-admin-${Date.now().toString(36)}@e2e.local`;
  const password = "vault-admin-pass-123";
  const created = await page.request.post(`${api}/api/users`, { data: { email, password, role: "admin" } });
  expect(created.ok(), await created.text()).toBe(true);
  const id = ((await created.json()) as { id: string }).id;
  const other = await playwrightRequest.newContext({ baseURL: api });
  expect((await other.post("/api/auth/login", { data: { email, password } })).ok()).toBe(true);
  const took = await other.put("/api/coreban/vault", { data: { mirror: true } });
  expect(took.ok(), await took.text()).toBe(true);
  const held = (await (await page.request.get(`${api}/api/coreban/vault`)).json()) as { held_elsewhere: boolean };
  expect(held.held_elsewhere).toBe(true);

  const demoted = await page.request.put(`${api}/api/users/${id}`, { data: { role: "user" } });
  expect(demoted.ok(), await demoted.text()).toBe(true);
  const after = (await (await page.request.get(`${api}/api/coreban/vault`)).json()) as { held_elsewhere: boolean };
  expect(after.held_elsewhere).toBe(false);
  await other.dispose();
});
