import { addCard, boardMark, boardOption, deleteBoard, expect, login, newBoard, test } from "./fixtures";

// Calendar: every board's cards on the day they're due (coregateway#149).

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("the Calendar shows a card on its due day and opens it on its board", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Cal");
  const main = page.getByRole("main");
  await addCard(page, "File the taxes");
  await addCard(page, "No date yet");

  // Give the first card a due today.
  await main.getByRole("button", { name: /^File the taxes/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("button", { name: "Date", exact: true }).click();
  const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  await editor.getByLabel("Due", { exact: true }).fill(today);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  await page.goto("/dashboard/kanban");
  await main.getByRole("link", { name: "Calendar" }).click();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/calendar$/);
  await expect(main.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();

  // Today is chosen, and its list has the dated card but not the undated one.
  const days = main.getByRole("group", { name: /^Days of / });
  await expect(days.getByRole("button", { pressed: true })).toHaveAccessibleName(/\d+ due/);
  const list = main.getByRole("list", { name: /^Due / });
  await expect(list).toContainText("File the taxes");
  await expect(list).toContainText(name);
  // The undated card is on no day; a wide screen lists it beside the
  // calendar, under No date, to drag onto one.
  await expect(days.getByText("No date yet")).toHaveCount(0);
  await expect(list).not.toContainText("No date yet");
  await expect(main.getByRole("complementary", { name: "Overdue and undated" })).toContainText("No date yet");

  // Next month has nothing due from this board on its 1st.
  await main.getByRole("button", { name: "Next month" }).click();
  await expect(main.getByRole("list", { name: /^Due / }).getByText("File the taxes")).toHaveCount(0);
  await main.getByRole("button", { name: "Today", exact: true }).click();

  await list.getByRole("link", { name: new RegExp(`File the taxes.*${name}`) }).click();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/[^/?]+\?card=/);
  await expect(page.getByRole("dialog", { name: "Edit card" })).toBeVisible();

  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

// A board's Calendar view: its cards by due, opening in the board's editor.
test("a board shows its cards in a Calendar view", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Cal view");
  const main = page.getByRole("main");
  await addCard(page, "Water the plants");
  await main.getByRole("button", { name: /^Water the plants/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("button", { name: "Date", exact: true }).click();
  const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  await editor.getByLabel("Due", { exact: true }).fill(today);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "Calendar" }).click();
  const list = main.getByRole("list", { name: /^Due / });
  await expect(list).toContainText("Water the plants");
  // The view is kept: a reload opens the board in it again.
  await page.reload();
  await expect(main.getByRole("button", { name: "Calendar" })).toHaveAttribute("aria-pressed", "true");
  await list.getByRole("button", { name: /Water the plants/ }).click();
  await expect(page.getByRole("dialog", { name: "Edit card" })).toBeVisible();
  await page.keyboard.press("Escape");

  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "Board" }).click();
  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

// Settings' Open the default board: Kanban goes straight to it, and the
// Kanban breadcrumb still lists every board.
test("Kanban can open the default board straight away", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Quests");
  if (!(await boardMark(page, "Default board").isVisible())) await boardOption(page, "Default board");
  await expect(boardMark(page, "Default board")).toBeVisible();

  await page.goto("/dashboard/settings#kanban");
  const toggle = page.getByRole("switch", { name: "Open the default board" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(page.locator("#open-default-hint")).toContainText(name);
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");

  await page.getByRole("complementary").getByRole("button", { name: "Kanban", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/[^/?]+$/);

  await page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("button", { name: "Kanban" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Boards" })).toBeVisible();

  await page.goto("/dashboard/settings#kanban");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

// A due can start earlier (coreban#62): the card then runs as one bar from
// its start to its due (coregateway#152), and is on each day between.
test("a card with a start runs as one bar from its start to its due", async ({ page, consoleErrors }) => {
  const name = await newBoard(page, "Cal span");
  const main = page.getByRole("main");
  await addCard(page, "La Union trip");

  // A Tuesday to Thursday next month, one week row.
  const { tue, wed, thu } = await page.evaluate(() => {
    const now = new Date();
    const d = new Date(Date.UTC(now.getFullYear(), now.getMonth() + 1, 8));
    while (d.getUTCDay() !== 2) d.setUTCDate(d.getUTCDate() + 1);
    const at = (n: number) => new Date(d.getTime() + n * 86_400_000).toISOString().slice(0, 10);
    return { tue: at(0), wed: at(1), thu: at(2) };
  });

  await main.getByRole("button", { name: /^La Union trip/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("button", { name: "Date", exact: true }).click();
  await editor.getByLabel("Due", { exact: true }).fill(tue);
  // A range starts on the day picked and ends the day after: Start and
  // End, no Due.
  await editor.getByRole("switch", { name: "Date range" }).click();
  await expect(editor.getByLabel("Start", { exact: true })).toHaveValue(tue);
  await expect(editor.getByLabel("End", { exact: true })).toHaveValue(wed);
  await expect(editor.getByLabel("Due", { exact: true })).toHaveCount(0);
  await expect(editor.getByRole("button", { name: /^Date: .*2 days/ })).toBeVisible();
  // The days keep in order: a start past the end takes the end with it.
  await editor.getByLabel("Start", { exact: true }).fill(thu);
  await expect(editor.getByLabel("End", { exact: true })).toHaveValue(thu);
  await editor.getByLabel("Start", { exact: true }).fill(tue);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();
  // The board's card shows the span.
  await expect(main.getByRole("button", { name: /^La Union trip/ })).toContainText(/– /);

  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "Calendar" }).click();
  await main.getByRole("button", { name: "Next month" }).click();
  const days = main.getByRole("group", { name: /^Days of / });
  // One bar, not one per day.
  await expect(days.getByText("La Union trip", { exact: true })).toHaveCount(1);
  const middle = days.getByRole("button", { name: new RegExp(`^\\w+ ${Number(wed.slice(8))} \\w+( \\d+)?, 1 running`) });
  await middle.click();
  await expect(main.getByRole("list", { name: /^Due / })).toContainText("La Union trip");

  // Opened again, the editor has the range; turning it off leaves the due.
  await main.getByRole("list", { name: /^Due / }).getByRole("button", { name: /La Union trip/ }).click();
  await editor.getByRole("button", { name: /^Date: / }).click();
  await expect(editor.getByLabel("Start", { exact: true })).toHaveValue(tue);
  await expect(editor.getByRole("switch", { name: "Date range" })).toBeChecked();
  await editor.getByRole("switch", { name: "Date range" }).click();
  await expect(editor.getByLabel("Due", { exact: true })).toHaveValue(thu);
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();
  await expect(days.getByRole("button", { name: new RegExp(`^\\w+ ${Number(wed.slice(8))} \\w+( \\d+)?$`) })).toBeVisible();

  await main.getByRole("group", { name: "View" }).getByRole("button", { name: "Board" }).click();
  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

// On a phone, a swipe pages the calendar by month, or by week in Week view
// (coregateway#154).
test("a swipe moves the Calendar a month or a week", async ({ page, consoleErrors }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/dashboard/kanban/calendar");
  const main = page.getByRole("main");
  const days = main.getByRole("group", { name: /^Days of / });
  await expect(days).toBeVisible();

  // swipe drags one finger across the days by dx, in steps.
  const swipe = (dx: number) =>
    days.evaluate((el, dx) => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2 - dx / 2;
      const y = r.top + 40;
      const at = (cx: number) => new Touch({ identifier: 1, target: el, clientX: cx, clientY: y });
      const send = (type: string, cx: number, down = true) =>
        el.dispatchEvent(
          new TouchEvent(type, { bubbles: true, touches: down ? [at(cx)] : [], changedTouches: [at(cx)] }),
        );
      send("touchstart", x);
      for (let i = 1; i <= 5; i++) send("touchmove", x + (dx * i) / 5);
      send("touchend", x + dx, false);
    }, dx);
  const title = main.getByRole("heading", { level: 2 }).first();

  const month = await title.innerText();
  await swipe(-150);
  await expect(title).not.toHaveText(month);
  await main.getByRole("button", { name: "Previous month" }).click();
  await expect(title).toHaveText(month);
  await swipe(150);
  await expect(title).not.toHaveText(month);

  // A short drag or a scroll stays put.
  const before = await title.innerText();
  await swipe(-20);
  await expect(title).toHaveText(before);

  await main.getByRole("button", { name: "Week" }).click();
  const week = await title.innerText();
  await swipe(-150);
  await expect(title).not.toHaveText(week);
  await main.getByRole("button", { name: "Previous week" }).click();
  await expect(title).toHaveText(week);
  await main.getByRole("button", { name: "Month" }).click();

  expect(consoleErrors).toEqual([]);
});
