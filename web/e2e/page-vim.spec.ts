import type { Page } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

// Vim keys in a page's editor (coregateway#168): turned on in Settings →
// Pages on this device, with inoremap kj <Esc> as the mapping it starts with.

async function newPage(page: Page, text: string): Promise<string> {
  const posted = await page.request.post(`${api}/api/coreban/notes`, { data: { text } });
  expect(posted.ok(), await posted.text()).toBe(true);
  const id = ((await posted.json()) as { id: string }).id;
  expect((await page.request.patch(`${api}/api/coreban/notes/${id}`, { data: { page: true } })).ok()).toBe(true);
  return id;
}

const pageText = async (page: Page, id: string) =>
  ((await (await page.request.get(`${api}/api/coreban/notes/${id}`)).json()) as { text: string }).text;

async function vimKeys(page: Page, on: boolean) {
  await page.goto("/dashboard/settings#pages");
  const toggle = page.getByRole("switch", { name: "Vim keys" });
  if ((await toggle.getAttribute("aria-checked")) !== String(on)) await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", String(on));
}

test("a page edits with Vim keys, kj leaving insert mode", async ({ page }) => {
  await login(page);
  await vimKeys(page, true);
  await expect(page.getByLabel("Vim mappings")).toHaveValue("inoremap kj <Esc>");

  const title = `Vim test ${Date.now().toString(36)}`;
  const id = await newPage(page, `${title}\nalpha\nbeta\ngamma`);
  await page.goto(`/dashboard/feed/pages/${id}`);
  const editor = page.getByRole("textbox", { name: "Page text" });
  await editor.getByText("alpha", { exact: true }).click();

  // Normal mode: dd deletes the line.
  await page.keyboard.type("dd");
  // o opens a line below beta, kj leaves insert mode, yyp copies the line.
  await page.keyboard.type("odeltakj");
  await page.keyboard.type("yyp");
  await expect.poll(() => pageText(page, id), { timeout: 20_000 }).toBe(`${title}\nbeta\ndelta\ndelta\ngamma`);

  // Off, the same keys are only typed.
  await vimKeys(page, false);
  await page.goto(`/dashboard/feed/pages/${id}`);
  await editor.getByText("gamma", { exact: true }).click();
  await page.keyboard.press("End");
  await page.keyboard.type("kj");
  await expect.poll(() => pageText(page, id), { timeout: 20_000 }).toBe(`${title}\nbeta\ndelta\ndelta\ngammakj`);
});
