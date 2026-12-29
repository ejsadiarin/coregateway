import type { Locator } from "@playwright/test";

import { addCard, boardMark, boardOption, column, columnAction, deleteBoard, drag, expect, login, newBoard, test } from "./fixtures";

// Card titles in a column, top to bottom.
const titles = (col: Locator) =>
  col.getByRole("listitem").evaluateAll((items) => items.map((li) => li.querySelector("span")?.textContent ?? ""));

// settled waits for something sliding into place to stop.
async function settled(loc: Locator) {
  await expect
    .poll(async () => {
      const a = await loc.boundingBox();
      await new Promise((r) => setTimeout(r, 80));
      const b = await loc.boundingBox();
      return a !== null && b !== null && a.y === b.y && a.x === b.x;
    })
    .toBe(true);
}

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("a new board starts with one column per status", async ({ page }) => {
  const name = await newBoard(page, "Defaults");
  const regions = await page.getByRole("region").evaluateAll((els) =>
    els.map((e) => e.getAttribute("aria-label")).filter(Boolean),
  );
  expect(regions).toEqual(["Todo (Todo)", "Doing (In progress)", "Done (Done)"]);
  await deleteBoard(page, name);
});

test("editing a card saves its title, description, and due", async ({ page }) => {
  // Every save here is a PATCH through the gateway: this is the path that
  // broke when CORS didn't allow PATCH.
  const name = await newBoard(page, "Edit");
  await addCard(page, "Renew TLS cert");

  await page.getByRole("main").getByText("Renew TLS cert", { exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("textbox", { name: "Title" }).fill("Renew TLS cert for gateway");
  await editor.getByRole("textbox", { name: "Description" }).fill("check expiry: `openssl x509 -enddate -noout`");
  await editor.getByRole("button", { name: "Add a date" }).click();
  await editor.getByRole("switch", { name: "Time" }).click();
  await editor.getByLabel("Due", { exact: true }).fill("2026-12-01");
  await editor.getByLabel("At (due time, in your timezone)").fill("09:30");
  // Left, the description reads as Markdown.
  await editor.getByRole("textbox", { name: "Title" }).click();
  await expect(editor.getByRole("button", { name: "Description. Edit" }).locator("code")).toHaveText("openssl x509 -enddate -noout");
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  await page.reload();
  const todo = column(page, "Todo", "Todo");
  await expect(todo.getByText("Renew TLS cert for gateway", { exact: true })).toBeVisible();
  // The card shows the due by its calendar mark; its name says it in words.
  await expect(todo.getByRole("button", { name: /Due Tue 1 Dec, \d{1,2}:30 (AM|PM)/i })).toBeVisible();
  await expect(todo).toContainText(/Tue 1 Dec, \d{1,2}:30 (AM|PM)/i);

  // Clearing the due drops it from the card.
  await page.getByRole("main").getByText("Renew TLS cert for gateway", { exact: true }).click();
  await editor.getByRole("button", { name: /^Date: / }).click();
  await editor.getByRole("button", { name: "Remove the date" }).click();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(todo.getByRole("button", { name: /Due/ })).toHaveCount(0);

  await deleteBoard(page, name);
});

test("the New card dialog creates a card in the column that opened it", async ({ page }) => {
  const name = await newBoard(page, "New card");
  const main = page.getByRole("main");
  const dialog = page.getByRole("dialog", { name: "New card" });

  // An empty title keeps the dialog open.
  await main.getByRole("button", { name: "New card" }).click();
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog).toContainText("Give the card a title first.");
  await expect(dialog.getByRole("combobox", { name: "Column" })).toHaveText("Todo");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toHaveCount(0);

  // A column's + starts the card there.
  await addCard(page, "Half done", "Doing");
  await expect(column(page, "Doing", "In progress").getByText("Half done", { exact: true })).toBeVisible();

  // C opens the composer; a description goes in with the title, and with
  // Create more on it stays open for the next card.
  await page.keyboard.press("c");
  await dialog.getByRole("textbox", { name: "Title" }).fill("Needs notes");
  await dialog.getByRole("textbox", { name: "Description" }).fill("Written up front");
  await dialog.getByRole("switch", { name: "Create more" }).click();
  await dialog.getByRole("button", { name: "Create" }).click();
  await expect(dialog.getByRole("status")).toHaveText("Created “Needs notes”");
  await expect(dialog.getByRole("textbox", { name: "Title" })).toHaveValue("");
  await dialog.getByRole("textbox", { name: "Title" }).fill("And another");
  await dialog.getByRole("textbox", { name: "Title" }).press("Enter");
  await expect(dialog.getByRole("status")).toHaveText("Created “And another”");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  const todo = column(page, "Todo", "Todo");
  await expect(todo.getByText("And another", { exact: true })).toBeVisible();
  await todo.getByText("Needs notes", { exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await expect(editor.getByRole("button", { name: "Description. Edit" })).toHaveText("Written up front");
  await editor.getByRole("button", { name: "Close", exact: true }).click();

  await deleteBoard(page, name);
});

test("dragging moves a card across columns and reorders within one", async ({ page }) => {
  const name = await newBoard(page, "Drag");
  for (const t of ["First", "Second", "Third"]) await addCard(page, t);
  const todo = column(page, "Todo", "Todo");
  const done = column(page, "Done", "Done");
  const card = (t: string) => page.getByRole("main").getByText(t, { exact: true });

  // Across: First -> Done, so its status becomes Done.
  const doneBox = (await done.boundingBox())!;
  await drag(page, card("First"), { x: doneBox.x + doneBox.width / 2, y: doneBox.y + 120 });
  await expect.poll(() => titles(done)).toEqual(["First"]);

  // Within: Third above Second, once the column has closed up (the cards
  // slide into place).
  await settled(card("Second"));
  const second = (await card("Second").boundingBox())!;
  await drag(page, card("Third"), { x: second.x + 20, y: second.y - 6 });
  await expect.poll(() => titles(todo)).toEqual(["Third", "Second"]);

  // Both moves were saved, not just drawn.
  await page.reload();
  await expect.poll(() => titles(todo)).toEqual(["Third", "Second"]);
  await expect.poll(() => titles(done)).toEqual(["First"]);
  await page.getByRole("main").getByText("First", { exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Edit card" })).toContainText("Status: Done, from its column.");
  await page.keyboard.press("Escape");

  await deleteBoard(page, name);
});

test("column guards keep one column per status and never drop cards", async ({ page }) => {
  const name = await newBoard(page, "Guards");
  const main = page.getByRole("main");

  // The only Todo column can't change status.
  await columnAction(page, "Todo", "Edit column");
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("combobox", { name: "Status" }).click();
  await page.getByRole("option", { name: "Done", exact: true }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(dialog).toContainText("Todo is the board's only Todo column");
  await dialog.getByRole("button", { name: "Cancel" }).click();

  // The only In progress column can't be deleted.
  await columnAction(page, "Doing", "Delete column");
  await expect(column(page, "Doing", "In progress")).toBeVisible();

  // A column holding a card can't be deleted.
  await addCard(page, "Shipped already", "Done");
  await columnAction(page, "Done", "Delete column");
  await expect(main).toContainText("Done still holds cards");
  await expect(column(page, "Done", "Done").getByText("Shipped already")).toBeVisible();

  // An empty, redundant column can be added, renamed, moved, and deleted.
  await page.getByRole("button", { name: "Add column" }).click();
  await dialog.getByRole("textbox", { name: "Name" }).fill("Review");
  await dialog.getByRole("button", { name: "Add" }).click();
  await expect(column(page, "Review", "In progress")).toBeVisible();
  await columnAction(page, "Review", "Move left");
  await expect
    .poll(() => page.getByRole("region").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")).filter(Boolean)))
    .toEqual(["Todo (Todo)", "Doing (In progress)", "Review (In progress)", "Done (Done)"]);
  await columnAction(page, "Review", "Delete column");
  await expect(column(page, "Review", "In progress")).toHaveCount(0);

  await deleteBoard(page, name);
});

test("a board is private to its owner", async ({ page, browser }) => {
  const name = await newBoard(page, "Private");
  const boardUrl = page.url();

  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/login");
  await guest.getByRole("button", { name: "Try Demo Mode (Guest Access)" }).click();
  await guest.waitForURL("**/dashboard");
  await guest.goto("/dashboard/kanban");
  await expect(guest.getByRole("main")).not.toContainText(name);
  await guest.goto(boardUrl);
  await expect(guest.getByRole("main")).toContainText("Board not found");
  await guest.context().close();

  await deleteBoard(page, name);
});

// The List view and the filter (the redesign): rows grouped by column, the
// same cards as the board, narrowed by words or a label in either view; the
// boards list shows each board's progress.
test("the List view groups cards by column and the filter narrows both views", async ({ page }) => {
  const name = await newBoard(page, "List");
  const main = page.getByRole("main");
  await addCard(page, "Patch the router");
  await addCard(page, "Write the backup runbook");
  await addCard(page, "Ship it", "Done");

  await boardOption(page, "Labels");
  const labels = page.getByRole("dialog", { name: "Labels" });
  await labels.getByLabel("New label").fill("infra");
  await labels.getByRole("button", { name: "Add", exact: true }).click();
  await expect(labels.getByText("infra", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await main.getByText("Patch the router", { exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("button", { name: "infra", exact: true }).click();
  await expect(editor.getByRole("button", { name: "infra", exact: true })).toHaveAttribute("aria-pressed", "true");
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  // The composer takes a due day and labels with the title.
  await page.keyboard.press("c");
  const composer = page.getByRole("dialog", { name: "New card" });
  await composer.getByRole("textbox", { name: "Title" }).fill("Order cables");
  await composer.getByRole("button", { name: "Add a date" }).click();
  await composer.getByLabel("Due", { exact: true }).fill("2030-12-24");
  await composer.getByRole("button", { name: "Labels" }).click();
  await page.getByRole("menuitemcheckbox", { name: "infra" }).click();
  await page.keyboard.press("Escape");
  await expect(composer.getByRole("button", { name: "infra" })).toBeVisible();
  await composer.getByRole("button", { name: "Create" }).click();
  await expect(composer).toHaveCount(0);
  await expect(main.getByRole("button", { name: /^Order cables, Todo, Due Tue 24 Dec 2030, labels infra$/ })).toBeVisible();

  // The List view: the same columns as groups, rows that open the card.
  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "List" }).click();
  const todo = column(page, "Todo", "Todo");
  await expect(todo.getByRole("button", { name: /^Patch the router, Todo, labels infra/ })).toBeVisible();
  await expect(column(page, "Done", "Done").getByText("Ship it", { exact: true })).toBeVisible();
  await todo.getByText("Write the backup runbook", { exact: true }).click();
  await expect(editor.getByRole("textbox", { name: "Title" })).toHaveValue("Write the backup runbook");
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  // The choice stays after a reload.
  await page.reload();
  await expect(main.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");

  // / focuses the filter; words narrow the cards.
  await page.keyboard.press("/");
  await expect(main.getByRole("searchbox", { name: "Filter cards" })).toBeFocused();
  await page.keyboard.type("runbook");
  await expect(main.getByRole("status", { name: "1 of 4 cards" })).toBeVisible();
  await expect(main.getByText("Patch the router", { exact: true })).toHaveCount(0);
  await expect(main.getByText("Write the backup runbook", { exact: true })).toBeVisible();

  // A label narrows the board view too; Clear shows everything again.
  await main.getByRole("searchbox", { name: "Filter cards" }).fill("");
  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "Board" }).click();
  await main.getByRole("button", { name: "Filter by label" }).click();
  await page.getByRole("menuitemcheckbox", { name: "infra" }).click();
  await page.keyboard.press("Escape");
  await expect(main.getByRole("status", { name: "2 of 4 cards" })).toBeVisible();
  await expect(column(page, "Todo", "Todo").getByText("Patch the router", { exact: true })).toBeVisible();
  await expect(main.getByText("Ship it", { exact: true })).toHaveCount(0);
  await main.getByRole("button", { name: "Clear" }).click();
  await expect(main.getByText("Ship it", { exact: true })).toBeVisible();

  // The boards list: one of four done.
  await page.goto("/dashboard/kanban");
  const row = page.getByRole("listitem").filter({ has: page.getByRole("link", { name }) });
  await expect(row).toContainText("Continuous");
  await expect(row).toContainText("1/4");

  await deleteBoard(page, name);
});

// Rows in the List view drag like cards on the board (coregateway#127):
// across groups, which changes the card's status, and within one.
const rowTitles = (group: Locator) =>
  group
    // The row's own button: the status icon beside it is a menu.
    .locator("li[data-card-id] > button:not([aria-haspopup])")
    .evaluateAll((rows) => rows.map((b) => (b.getAttribute("aria-label") ?? "").split(",")[0]));

test("dragging a row in the List view moves it across groups and reorders within one", async ({ page }) => {
  const name = await newBoard(page, "List drag");
  for (const t of ["First", "Second", "Third"]) await addCard(page, t);
  const main = page.getByRole("main");
  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "List" }).click();
  const todo = column(page, "Todo", "Todo");
  const doing = column(page, "Doing", "In progress");
  const row = (t: string) => main.locator("li[data-card-id]").filter({ hasText: t });

  // Across, onto an empty group's header: First -> Doing.
  const doingBox = (await doing.boundingBox())!;
  await drag(page, row("First"), { x: doingBox.x + 80, y: doingBox.y + 10 });
  await expect.poll(() => rowTitles(doing)).toEqual(["First"]);

  // Within: Third above Second.
  const second = (await row("Second").boundingBox())!;
  await drag(page, row("Third"), { x: second.x + 80, y: second.y + 4 });
  await expect.poll(() => rowTitles(todo)).toEqual(["Third", "Second"]);

  // Both moves were saved, and First took Doing's status.
  await page.reload();
  await expect.poll(() => rowTitles(todo)).toEqual(["Third", "Second"]);
  await expect(doing.getByRole("button", { name: /^First, In progress/ })).toBeVisible();

  await deleteBoard(page, name);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  // coregateway#131: a phone opens boards as a list; a choice made stays.
  test("a board opens in the List view on a phone", async ({ page }) => {
    const name = await newBoard(page, "Phone list");
    const view = page.getByRole("main").getByRole("group", { name: "View" });
    await expect(view.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
    await view.getByRole("button", { name: "Board" }).click();
    await page.reload();
    await expect(view.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true");
    await deleteBoard(page, name);
  });

  test("press and hold drags a List view row to another group", async ({ page }) => {
    const name = await newBoard(page, "List touch");
    await addCard(page, "Hold me");
    const main = page.getByRole("main");
    await main.getByRole("group", { name: "View" }).getByRole("button", { name: "List" }).click();
    const done = column(page, "Done", "Done");

    const from = (await main.locator("li[data-card-id]").filter({ hasText: "Hold me" }).boundingBox())!;
    const to = (await done.boundingBox())!;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
    const x0 = from.x + 100;
    const y0 = from.y + from.height / 2;
    await touch("touchStart", x0, y0);
    // Held past the press delay, so it drags instead of scrolling.
    await page.waitForTimeout(350);
    const y1 = to.y + 20;
    for (let i = 1; i <= 20; i++) {
      await touch("touchMove", x0, y0 + ((y1 - y0) * i) / 20);
      await page.waitForTimeout(16);
    }
    await touch("touchEnd");

    await expect(done.getByRole("button", { name: /^Hold me, Done/ })).toBeVisible();
    await page.reload();
    await expect(done.getByRole("button", { name: /^Hold me, Done/ })).toBeVisible();

    await deleteBoard(page, name);
  });
});

// coregateway#128 and #129: a default board, set from the boards list or
// its header, is the one the Feed's New card picks first; the Feed's
// composer is the board's, with the board as its first chip.
test("the default board is picked first in the Feed's New card", async ({ page }) => {
  const other = await newBoard(page, "Not default");
  const name = await newBoard(page, "Default");
  const main = page.getByRole("main");

  // Set from the board's header; the boards list marks it.
  await boardOption(page, "Default board");
  await expect(boardMark(page, "Default board")).toBeVisible();
  await page.goto("/dashboard/kanban");
  await expect(page.getByRole("button", { name: `Remove ${name} as default` })).toBeVisible();
  await expect(page.getByRole("button", { name: `Set ${other} as default` })).toBeVisible();

  await page.goto("/dashboard/feed");
  await page
    .locator("form", { has: page.getByRole("textbox", { name: "New note" }) })
    .getByRole("button", { name: "Card", exact: true })
    .click();
  const composer = page.getByRole("dialog", { name: "New card" });
  await expect(composer.getByRole("combobox", { name: "Board" })).toContainText(name);
  await composer.getByRole("textbox", { name: "Title" }).fill("Captured from the Feed");
  await composer.getByRole("textbox", { name: "Description" }).fill("with details");
  await composer.getByRole("button", { name: "Create" }).click();
  await expect(composer).toHaveCount(0);

  await page.goto("/dashboard/kanban");
  await main.getByRole("link", { name }).click();
  await main.getByText("Captured from the Feed", { exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await expect(editor.getByRole("button", { name: "Description. Edit" })).toHaveText("with details");
  await editor.getByRole("button", { name: "Close", exact: true }).click();

  // Moving the default to the other board takes it off this one.
  await page.goto("/dashboard/kanban");
  await page.getByRole("button", { name: `Set ${other} as default` }).click();
  await expect(page.getByRole("button", { name: `Set ${name} as default` })).toBeVisible();

  await deleteBoard(page, name);
  await deleteBoard(page, other);
});

// Back from an open card (a phone's back gesture) lands on its board, not
// the boards list; also for a card reached by a link straight to it.
test("Back from a card goes to its board", async ({ page }) => {
  const name = await newBoard(page, "Back");
  await addCard(page, "Go back from me");
  const main = page.getByRole("main");
  const editor = page.getByRole("dialog", { name: "Edit card" });
  const boardUrl = page.url();

  await main.getByText("Go back from me", { exact: true }).click();
  await expect(editor).toBeVisible();
  await expect(page).toHaveURL(/[?&]card=/);
  await page.goBack();
  await expect(editor).toBeHidden();
  await expect(page).toHaveURL(boardUrl);
  await expect(main.getByRole("heading", { level: 1, name })).toBeVisible();

  // Closing it (Cancel) goes back to the board too.
  await main.getByText("Go back from me", { exact: true }).click();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(page).toHaveURL(boardUrl);

  // A link straight to the card: Back closes it onto the board.
  const cardUrl = await (async () => {
    await main.getByText("Go back from me", { exact: true }).click();
    const url = page.url();
    await page.keyboard.press("Escape");
    return url;
  })();
  await page.goto("/dashboard/kanban");
  await page.goto(cardUrl);
  await expect(editor).toBeVisible();
  await page.goBack();
  await expect(editor).toBeHidden();
  await expect(page).toHaveURL(boardUrl);
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard\/kanban$/);

  await deleteBoard(page, name);
});

// A card made on its board's page posts a note in the Feed linking it, as
// one made from the Feed does.
test("a card made on its board shows in the Feed", async ({ page }) => {
  const name = await newBoard(page, "Feed link");
  const title = `Linked from the board ${Date.now()}`;
  await addCard(page, title);

  await page.goto("/dashboard/feed");
  await expect(page.getByRole("main").getByText(title, { exact: true })).toBeVisible();

  await deleteBoard(page, name);
});
