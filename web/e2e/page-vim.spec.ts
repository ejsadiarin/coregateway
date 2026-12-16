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

test("visual modes show what is selected, and the mode line has its own row", async ({ page }) => {
  await login(page);
  await vimKeys(page, true);
  const body = Array.from({ length: 60 }, (_, i) => `line number ${i}`).join("\n");
  const id = await newPage(page, `Visual test ${Date.now().toString(36)}\n${body}`);
  await page.goto(`/dashboard/feed/pages/${id}`);
  const editor = page.getByRole("textbox", { name: "Page text" });
  const mode = page.locator(".cm-vim-panel");
  const selected = page.locator(".cm-selectionBackground");
  const width = async () => Math.max(0, ...(await selected.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width))));

  await editor.getByText("line number 3", { exact: true }).click();
  await page.keyboard.press("0");
  await expect(selected).toHaveCount(0);

  // v selects characters: a few of them, narrower than the line.
  await page.keyboard.type("vlll");
  await expect(mode).toContainText("VISUAL");
  await expect.poll(width).toBeGreaterThan(10);
  const chars = await width();
  await page.screenshot({ path: test.info().outputPath("visual.png") });

  // V selects whole lines.
  await page.keyboard.press("Escape");
  await expect(selected).toHaveCount(0);
  await page.keyboard.type("Vj");
  await expect(mode).toContainText("VISUAL LINE");
  await expect.poll(width).toBeGreaterThan(chars * 2);
  expect(await selected.first().evaluate((e) => getComputedStyle(e).backgroundColor)).not.toBe("rgb(215, 212, 240)");
  await page.screenshot({ path: test.info().outputPath("visual-line.png") });
  await page.keyboard.press("Escape");

  // The mode line sits below the scrolling page, at the window's bottom,
  // and the cursor at the end of a long page stays above it.
  await page.keyboard.type("G");
  const main = (await page.locator("main").boundingBox())!;
  const row = (await mode.boundingBox())!;
  expect(row.y).toBeGreaterThanOrEqual(main.y + main.height);
  expect(row.y + row.height).toBeCloseTo(page.viewportSize()!.height, 0);
  await expect(editor.getByText("line number 59", { exact: true })).toBeInViewport();
  await page.screenshot({ path: test.info().outputPath("end.png") });

  // On a phone the row stays above the docked bottom bar.
  await page.evaluate(() => localStorage.setItem("core.mobileNav", "bar"));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(mode).toBeVisible();
  const bar = (await page.locator("nav.fixed.bottom-0, div.fixed.bottom-0").last().boundingBox())!;
  const phoneRow = (await mode.boundingBox())!;
  expect(phoneRow.y + phoneRow.height).toBeLessThanOrEqual(bar.y + 1);
  await page.screenshot({ path: test.info().outputPath("phone.png") });

  // Leaving the page takes the row away.
  await vimKeys(page, false);
  await expect(mode).toHaveCount(0);
});
