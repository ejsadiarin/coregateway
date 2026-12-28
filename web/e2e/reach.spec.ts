import type { Page } from "@playwright/test";

import { expect, login, newBoard, test } from "./fixtures";

// savedOnDevice is the last-seen data this device keeps, as text.
const savedOnDevice = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        const open = indexedDB.open("core-last-seen");
        open.onerror = () => resolve("");
        open.onsuccess = () => {
          if (!open.result.objectStoreNames.contains("last-seen")) return resolve("");
          const all = open.result.transaction("last-seen").objectStore("last-seen").getAll();
          all.onsuccess = () => resolve(JSON.stringify(all.result));
          all.onerror = () => resolve("");
        };
      }),
  );

// Online, but CORE's database is gone: the gateway answers 500 to every read
// (coregateway#276). An open board keeps showing what it had, so the header
// has to say it isn't current.
test("an open board says when CORE stops answering, and when it is back", async ({ page, context, consoleErrors }) => {
  await login(page);
  const board = await newBoard(page, "Unreachable board");
  const mark = page.getByRole("button", { name: "Can't reach CORE" });
  await expect(mark).toBeHidden();
  await expect.poll(() => savedOnDevice(page)).toContain(board);

  await context.route("**/api/**", (route) =>
    route.fulfill({
      status: 500,
      json: { error: "Failed to validate session" },
      headers: { "access-control-allow-origin": new URL(page.url()).origin, "access-control-allow-credentials": "true" },
    }),
  );
  await page.reload();
  await expect(mark).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(board).first()).toBeVisible();
  await mark.click();
  await expect(page.getByText("CORE isn't answering")).toBeVisible();
  await page.keyboard.press("Escape");

  await context.unrouteAll({ behavior: "ignoreErrors" });
  await expect(mark).toBeHidden({ timeout: 25_000 });

  // The failed reads show in the console by design.
  consoleErrors.splice(0, consoleErrors.length, ...consoleErrors.filter((e) => !/status of 500|Failed to fetch/.test(e)));
});
