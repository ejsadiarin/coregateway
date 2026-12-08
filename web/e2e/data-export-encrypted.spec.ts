import { readFile } from "node:fs/promises";
import { API_URL as api, expect, login, test } from "./fixtures";

// An encrypted export (coregateway ADR-0008 amendment, 2026-12-08): a
// passphrase encrypts the file, which then also carries the calendars'
// secret addresses, and every export can carry this device's preferences.

const passphrase = "correct horse battery";

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("an encrypted export brings back a calendar's address and this device's preferences", async ({ page }) => {
  const name = `Enc ${Date.now().toString(36)}`;
  const address = `https://127.0.0.1/calendar/ical/me%40gmail.com/private-${Date.now().toString(36)}/basic.ics`;
  const res = await page.request.post(`${api}/api/coreban/calendars`, { data: { address, name } });
  expect(res.ok(), await res.text()).toBe(true);
  const feedId = ((await res.json()) as { id: string }).id;
  await page.goto("/dashboard/settings#data");
  await page.evaluate(() => localStorage.setItem("kanban-default-board-calendars", "on"));

  // Export, encrypted, without media.
  await page.getByRole("checkbox", { name: /Include photos and videos/ }).uncheck();
  await page.getByRole("checkbox", { name: /Encrypt with a passphrase/ }).check();
  const exportButton = page.getByRole("button", { name: "Export encrypted" });
  await page.getByLabel("Passphrase", { exact: true }).fill(passphrase);
  await expect(exportButton).toBeDisabled();
  await page.getByLabel("Repeat it").fill(passphrase);
  const exporting = page.waitForEvent("download");
  await exportButton.click();
  const download = await exporting;
  expect(download.suggestedFilename()).toMatch(/^coregateway-export-\d{4}-\d{2}-\d{2}\.json\.age$/);
  const file = await readFile(await download.path());
  expect(file.subarray(0, 22).toString()).toBe("age-encryption.org/v1\n");
  expect(file.includes(Buffer.from("private-"))).toBe(false);

  // Gone from here: the calendar, and the preference.
  expect((await page.request.delete(`${api}/api/coreban/calendars/${feedId}`)).ok()).toBe(true);
  await page.evaluate(() => localStorage.removeItem("kanban-default-board-calendars"));

  await page.getByLabel("Export file").setInputFiles({ name: download.suggestedFilename(), mimeType: "application/octet-stream", buffer: file });
  const passphraseField = page.getByLabel(/This export is encrypted/);
  await passphraseField.fill("not the passphrase");
  await page.getByRole("button", { name: "Open" }).click();
  await expect(page.getByText("wrong passphrase for this export")).toBeVisible();

  await passphraseField.fill(passphrase);
  await page.getByRole("button", { name: "Open" }).click();
  const parts = page.getByRole("group", { name: "Parts to import" });
  await expect(parts.getByRole("checkbox", { name: /Kanban/ })).toBeChecked();
  await expect(parts.getByRole("checkbox", { name: /This device's preferences/ })).toBeChecked();
  await expect(page.getByTestId("import-result-preferences")).toContainText("Would apply to this device");

  await page.getByRole("button", { name: "Import", exact: true }).click();
  const kanban = page.getByTestId("import-result-kanban");
  await expect(kanban).toContainText("Imported");
  await expect(kanban.locator("dt", { hasText: "calendars" }).locator("xpath=following-sibling::dd[1]")).toHaveText("1 new");
  await expect(page.getByTestId("import-result-preferences")).toContainText("Applied to this device");
  await expect(page.getByText(/Applied \d+ preferences? to this device/)).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("kanban-default-board-calendars"))).toBe("on");

  // The address came back whole: Settings can show it.
  await page.goto("/dashboard/settings#calendars");
  const section = page.locator("section#calendars");
  const row = section.getByRole("listitem").filter({ hasText: name });
  await row.getByRole("button", { name: `Edit ${name}` }).click();
  await section.getByRole("button", { name: "Show address" }).click();
  await expect(section.getByLabel(/Secret address/)).toHaveValue(address);
  await section.getByRole("button", { name: "Hide address" }).click();
  await expect(section.getByLabel(/Secret address/)).toHaveCount(0);

  const list = (await (await page.request.get(`${api}/api/coreban/calendars`)).json()) as { id: string; name: string }[];
  for (const f of list.filter((f) => f.name === name)) await page.request.delete(`${api}/api/coreban/calendars/${f.id}`);
});

test("the default board's Calendar shows the calendars only when turned on", async ({ page }) => {
  await page.goto("/dashboard/settings#kanban");
  const toggle = page.getByRole("switch", { name: "Show my calendars on the default board" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate(() => localStorage.getItem("kanban-default-board-calendars"))).toBe("on");
  await toggle.click();
  expect(await page.evaluate(() => localStorage.getItem("kanban-default-board-calendars"))).toBeNull();
});
