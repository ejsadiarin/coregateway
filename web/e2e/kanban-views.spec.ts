import type { Locator, Page } from "@playwright/test";

import { API_URL, addCard, deleteBoard, display, drag, expect, login, newBoard, pick, test } from "./fixtures";

// The Kanban redesign (coregateway#292): the list by date, one-tap
// reminders, dependencies and the Graph view, and New card's draft.

test.beforeEach(async ({ page }) => {
  await login(page);
});

const view = (page: Page, name: string) => page.getByRole("main").getByRole("group", { name: "View" }).getByRole("button", { name });
const open = async (page: Page, title: string) => {
  await page.getByRole("main").getByText(title, { exact: true }).click();
  return page.getByRole("dialog", { name: "Edit card" });
};
const close = async (editor: Locator) => {
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();
};

test("the List groups by date: a day's + adds to it, a dated subtask shows on its day, and a group stays folded", async ({ page }) => {
  const name = await newBoard(page, "By date");
  const main = page.getByRole("main");
  await addCard(page, "Internship");
  let editor = await open(page, "Internship");
  await editor.getByLabel("New subtask", { exact: true }).fill("Email Tim");
  await editor.getByLabel("New subtask", { exact: true }).press("Enter");
  await editor.getByRole("button", { name: "Email Tim", exact: true }).click();
  await expect(editor.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Email Tim");
  await editor.getByRole("button", { name: "Date", exact: true }).click();
  await editor.getByRole("button", { name: "Today", exact: true }).click();
  await expect(editor.getByRole("button", { name: /^Date: / })).toBeVisible();
  // The picker takes an Escape while it is still closing.
  await expect(page.getByRole("dialog", { name: "Date" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(editor.getByRole("textbox", { name: "Title", exact: true })).toHaveValue("Internship");
  await close(editor);

  await view(page, "List").click();
  await expect(main.getByText("Email Tim", { exact: true })).toHaveCount(0);
  await display(page, "Date");
  const today = main.getByRole("region", { name: "Today" });
  await expect(today.getByText("Email Tim", { exact: true })).toBeVisible();
  // Its row is a plain button, not one that reads as disabled.
  await expect(today.getByRole("button", { name: /^Email Tim/ })).toBeEnabled();

  await today.getByRole("button", { name: "Add a card for Today" }).click();
  const composer = page.getByRole("dialog", { name: "New card" });
  await expect(composer.getByRole("button", { name: /^Date: / })).toHaveText("Today");
  await composer.getByRole("textbox", { name: "Title" }).fill("Buy milk");
  await composer.getByRole("button", { name: "Create" }).click();
  await expect(today.getByText("Buy milk", { exact: true })).toBeVisible();

  const heading = today.getByRole("button", { name: /^Today/ });
  await heading.click();
  await expect(today.getByText("Buy milk", { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(heading).toHaveAttribute("aria-expanded", "false");
  await heading.click();
  await expect(today.getByText("Buy milk", { exact: true })).toBeVisible();
  editor = await open(page, "Buy milk");
  await close(editor);
  await deleteBoard(page, name);
});

test("Reminder adds one in a tap on a dated card, with Undo, and opens the picker on one with no date", async ({ page }) => {
  const name = await newBoard(page, "One tap");
  await addCard(page, "Renew the passport");
  const editor = await open(page, "Renew the passport");
  const reminders = editor.getByRole("region", { name: "Reminders" });

  // No date: the usual times from now, one tap each.
  await editor.getByRole("button", { name: "Reminder", exact: true }).click();
  await editor.getByRole("button", { name: /^Tomorrow/ }).first().click();
  await expect(reminders.getByRole("listitem")).toHaveCount(1);
  await reminders.getByRole("listitem").getByRole("button").click();
  await editor.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(reminders.getByRole("listitem")).toHaveCount(0);

  // A date brings its default; without it, one tap puts it back.
  await editor.getByRole("button", { name: "Date", exact: true }).click();
  await editor.getByRole("button", { name: "Next week" }).click();
  await expect(reminders.getByRole("listitem")).toHaveCount(1);
  await reminders.getByRole("listitem").getByRole("button").click();
  await editor.getByRole("button", { name: "Remove", exact: true }).click();
  await expect(reminders.getByRole("listitem")).toHaveCount(0);
  await editor.getByRole("button", { name: "Reminder", exact: true }).click();
  await expect(reminders.getByRole("listitem")).toHaveCount(1);
  await expect(reminders.getByRole("listitem")).toContainText("8:00 AM");
  const toast = page.getByRole("status").filter({ hasText: "Reminder set for" }).last();
  await toast.getByRole("button", { name: "Undo" }).click();
  // The toast is over the card, which stays open.
  await expect(reminders.getByRole("listitem")).toHaveCount(0);
  await expect(editor).toBeVisible();

  await close(editor);
  await deleteBoard(page, name);
});

test("a card waits for another, shown on its row and in the Graph, where a drag links two more", async ({ page }) => {
  const name = await newBoard(page, "Graph");
  const boardId = page.url().split("/").pop()!;
  const main = page.getByRole("main");
  for (const t of ["Buy the parts", "Build it", "Test it"]) await addCard(page, t);
  const editor = await open(page, "Build it");
  await pick(editor, "Dependencies", "Buy the parts");
  await page.keyboard.press("Escape");
  await expect(editor.getByRole("list", { name: "Blocked by" })).toContainText("Buy the parts");
  await close(editor);
  await expect(main.getByRole("button", { name: /^Build it.*blocked by Buy the parts/ })).toBeVisible();

  await view(page, "Graph").click();
  const node = (t: string) => main.locator("[data-node]").filter({ hasText: t });
  await expect(node("Buy the parts")).toBeVisible();
  await expect(node("Test it")).toHaveCount(0);
  await display(page, "Cards with no link too");
  await expect(node("Test it")).toBeVisible();

  // From Build it's dot to Test it.
  await node("Build it").hover();
  const to = (await node("Test it").boundingBox())!;
  await drag(page, node("Build it").locator('[title^="Drag to a card"]'), { x: to.x + to.width / 2, y: to.y + to.height / 2 });
  await expect(page.getByRole("status").filter({ hasText: "“Test it” waits for “Build it”" })).toBeVisible();
  const blockedBy = async () => {
    const board = (await (await page.request.get(`${API_URL}/api/coreban/boards/${boardId}`)).json()) as {
      columns: { cards: { title: string; blocked_by: { title: string }[] }[] }[];
    };
    return board.columns.flatMap((c) => c.cards).find((k) => k.title === "Test it")?.blocked_by.map((b) => b.title);
  };
  await expect.poll(blockedBy).toEqual(["Build it"]);
  await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
  await expect.poll(blockedBy).toEqual([]);

  await view(page, "Board").click();
  await deleteBoard(page, name);
});

test("New card keeps what was typed when closed, and is worked by keyboard", async ({ page }) => {
  const name = await newBoard(page, "Draft");
  const main = page.getByRole("main");
  const composer = page.getByRole("dialog", { name: "New card" });
  const title = composer.getByRole("textbox", { name: "Title" });

  await page.keyboard.press("c");
  await title.fill("Half a thought");
  await page.keyboard.press("Escape");
  await expect(composer).toHaveCount(0);
  await page.keyboard.press("c");
  await expect(title).toHaveValue("Half a thought");

  // Alt+D, an arrow and Enter pick a day, and the focus is back in the title.
  await title.focus();
  await page.keyboard.press("Alt+d");
  await expect(composer.getByRole("button", { name: "Today", exact: true })).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(composer.getByRole("button", { name: /^Date: / })).toHaveText("Tomorrow");
  await expect(title).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(composer).toHaveCount(0);
  await expect(main.getByText("Half a thought", { exact: true })).toBeVisible();

  // Created, nothing is kept.
  await page.keyboard.press("c");
  await expect(title).toHaveValue("");
  await page.keyboard.press("Escape");
  await deleteBoard(page, name);
});

test("a month shows its neighbours' days dimmed, and tapping one stays on the month", async ({ page }) => {
  await page.goto("/dashboard/kanban/calendar");
  const main = page.getByRole("main");
  const title = main.getByRole("heading", { level: 2 }).first();
  const days = main.getByRole("group", { name: /^Days of / }).getByRole("button", { name: /^\w+ \d+ \w+/ });
  await expect(days.first()).toBeVisible();
  // Whole weeks, always: some month near now starts or ends mid-week.
  expect((await days.count()) % 7).toBe(0);
  const month = await title.innerText();
  const last = days.last();
  await last.click();
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(title).toHaveText(month);
});

// One card after another, tapped away in between: every tap counts, with no
// window on its way out to take it.
test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a card opens in the middle, closes with a tap outside, and the next opens at once", async ({ page }) => {
    await login(page);
    const boards = `${API_URL}/api/coreban/boards`;
    const board = await (await page.request.post(boards, { data: { name: `Quick taps ${Date.now().toString(36)}` } })).json();
    const column = (await (await page.request.get(`${boards}/${board.id}`)).json()).columns[0].id;
    for (const title of ["One", "Two", "Three"])
      expect((await page.request.post(`${boards}/${board.id}/cards`, { data: { column_id: column, title } })).ok()).toBe(true);
    try {
      await page.goto(`/dashboard/kanban/${board.id}`);
      const spot = async (title: string) => {
        const b = (await page.getByRole("button", { name: new RegExp(`^${title}`) }).first().boundingBox())!;
        return [b.x + 60, b.y + b.height / 2] as const;
      };
      const spots = [await spot("One"), await spot("Two"), await spot("Three")];
      const card = page.getByRole("dialog", { name: "Edit card" });
      for (const [i, title] of ["One", "Two", "Three", "One"].entries()) {
        await page.touchscreen.tap(...spots[i % 3]);
        await expect(card.getByRole("textbox", { name: "Title" })).toHaveValue(title, { timeout: 2000 });
        const box = (await card.boundingBox())!;
        expect(Math.abs(box.y + box.height / 2 - 422)).toBeLessThan(2);
        expect(box.x).toBeGreaterThanOrEqual(12);
        if (i === 0) await page.screenshot({ path: "test-results/card-window-phone.png" });
        await page.touchscreen.tap(195, 800);
        await expect(card).toHaveCount(0, { timeout: 300 });
      }
      await page.touchscreen.tap(...spots[0]);
      await card.getByRole("button", { name: "Close" }).tap();
      await expect(card).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/kanban/${board.id}$`));
    } finally {
      await page.request.delete(`${boards}/${board.id}`);
    }
  });
});
