import type { BrowserContext, Page } from "@playwright/test";

import { API_URL as api, addCard, deleteBoard, drag, expect, login, newBoard, test, switchToWeekly } from "./fixtures";

// This week: every weekly board's current week, under each board's own
// columns and goal; cards move here as on their board (coreban ADR-0008).

async function goOffline(context: BrowserContext, page: Page) {
  const web = new URL(page.url()).origin;
  await context.route(
    (url) => url.origin === web,
    async (route) => route.fulfill({ response: await route.fetch() }),
  );
  await context.setOffline(true);
}

async function goOnline(context: BrowserContext) {
  await context.setOffline(false);
  await context.unrouteAll({ behavior: "ignoreErrors" });
}

async function weeklyBoard(page: Page, prefix: string) {
  const name = await newBoard(page, prefix);
  const id = page.url().split("/").pop()!;
  await switchToWeekly(page);
  await expect(page.getByRole("main").getByRole("navigation", { name: "Weeks" })).toBeVisible();
  return { name, id };
}

const section = (page: Page, name: string) => page.getByRole("main").getByRole("region", { name, exact: true });

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("This week shows every weekly board and moves cards, offline too", async ({ page, context, consoleErrors }) => {
  const work = await weeklyBoard(page, "TW work");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: "Set a goal" }).click();
  await main.getByRole("textbox", { name: /^Goal for / }).fill("Ship v1");
  await main.getByRole("button", { name: "Save goal" }).click();
  await addCard(page, "Write the docs");
  const home = await weeklyBoard(page, "TW home");
  const plain = await newBoard(page, "TW plain");

  await page.getByRole("complementary").getByRole("button", { name: "This week", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/this-week$/);
  await expect(main.getByRole("heading", { level: 1, name: "This week" })).toBeVisible();
  await expect(section(page, work.name)).toContainText("Ship v1");
  await expect(section(page, work.name).getByRole("region", { name: "Todo (Todo)" })).toContainText("Write the docs");
  await expect(section(page, home.name)).toContainText("Nothing planned into this week.");
  await expect(section(page, plain)).toHaveCount(0);

  // A drag moves the card between its board's columns.
  const card = section(page, work.name).getByRole("button", { name: /^Write the docs/ });
  await card.scrollIntoViewIfNeeded();
  const doing = await section(page, work.name).getByRole("region", { name: "Doing (In progress)" }).boundingBox();
  await drag(page, card, { x: doing!.x + doing!.width / 2, y: doing!.y + doing!.height / 2 });
  await expect(section(page, work.name).getByRole("region", { name: "Doing (In progress)" })).toContainText("Write the docs");

  // And offline, through the Outbox.
  try {
    await goOffline(context, page);
    await section(page, work.name).getByRole("region", { name: "Done (Done)" }).scrollIntoViewIfNeeded();
    // The card glides into its new column; drag it once it has landed.
    const moved = section(page, work.name).getByRole("button", { name: /^Write the docs/ });
    await expect
      .poll(async () => {
        const a = await moved.boundingBox();
        await page.waitForTimeout(100);
        const b = await moved.boundingBox();
        return !!a && !!b && a.x === b.x && a.y === b.y;
      })
      .toBe(true);
    const done = await section(page, work.name).getByRole("region", { name: "Done (Done)" }).boundingBox();
    await drag(page, section(page, work.name).getByRole("button", { name: /^Write the docs/ }), {
      x: done!.x + done!.width / 2,
      y: done!.y + done!.height / 2,
    });
    await expect(section(page, work.name).getByRole("region", { name: "Done (Done)" })).toContainText("Write the docs");
  } finally {
    await goOnline(context);
  }
  await expect
    .poll(
      async () => {
        const res = await page.request.get(`${api}/api/coreban/boards/${work.id}`);
        const b = (await res.json()) as { columns: { status: string; cards: { title: string }[] }[] };
        return b.columns.find((c) => c.status === "done")?.cards.map((k) => k.title);
      },
      { timeout: 20_000 },
    )
    .toEqual(["Write the docs"]);
  for (let i = consoleErrors.length - 1; i >= 0; i--) {
    if (/ERR_INTERNET_DISCONNECTED|Failed to fetch|websocket|address space|status of 50\d/.test(consoleErrors[i])) {
      consoleErrors.splice(i, 1);
    }
  }

  // An empty board links to its Backlog.
  await section(page, home.name).getByRole("link", { name: "Plan from the Backlog" }).click();
  await expect(page.getByRole("dialog", { name: "Backlog" })).toBeVisible();
  await page.keyboard.press("Escape");

  for (const name of [work.name, home.name, plain]) await deleteBoard(page, name);
});
