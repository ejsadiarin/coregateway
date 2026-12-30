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
  // Gone from the URL too, which the reload below would open it from.
  await expect(composer).toHaveCount(0);
  await expect(page).not.toHaveURL(/panel=/);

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

  // Its toast put away, so the Undo below is the other reminder's.
  await page.getByRole("status").filter({ hasText: "Reminder set for" }).getByRole("button", { name: "Dismiss" }).click();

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

  test("a card opens in the middle, closes with a tap outside or a swipe down, and the next opens at once", async ({ page }) => {
    test.setTimeout(60_000);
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
      // A finger that slips as it taps outside closes it all the same, and
      // the next card opens.
      const finger = await page.context().newCDPSession(page);
      await page.touchscreen.tap(...spots[0]);
      await expect(card).toBeVisible();
      await finger.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y: 790 }] });
      await finger.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200, y: 765 }] });
      await finger.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      await expect(card).toHaveCount(0, { timeout: 300 });

      // A swipe down closes it too; a short one springs back, and text
      // scrolled down scrolls back up first.
      const cdp = await page.context().newCDPSession(page);
      const swipe = async (y: number, by: number) => {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 195, y }] });
        for (let i = 1; i <= 8; i++) {
          await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 195, y: y + (by * i) / 8 }] });
          await page.waitForTimeout(25);
        }
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      };
      await page.touchscreen.tap(...spots[1]);
      await expect(card).toBeVisible();
      await card.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
      const top = (await card.boundingBox())!.y;
      await swipe(top + 60, 50);
      await expect.poll(async () => (await card.boundingBox())?.y).toBe(top);
      await swipe(top + 60, 220);
      await expect(card).toHaveCount(0);

      const text = Array.from({ length: 60 }, (_, i) => `line ${i}  `).join("\n");
      const long = await page.request.post(`${boards}/${board.id}/cards`, { data: { column_id: column, title: "Long" } });
      const { id } = await long.json();
      expect((await page.request.patch(`${boards}/${board.id}/cards/${id}`, { data: { description: text } })).ok()).toBe(true);
      await page.goto(`/dashboard/kanban/${board.id}`);
      await page.getByRole("button", { name: /^Long/ }).first().tap();
      await card.getByRole("button", { name: "Show more" }).tap();
      const scroller = card.locator(".overflow-y-auto").first();
      await scroller.evaluate((el) => (el.scrollTop = 300));
      await swipe(350, 220);
      await expect.poll(() => scroller.evaluate((el) => el.scrollTop)).toBeLessThan(200);
      await expect(card).toBeVisible();
      await card.getByRole("button", { name: "Close" }).tap();
      await expect(card).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/kanban/${board.id}$`));

      await page.getByRole("button", { name: /^One/ }).first().tap();
      await card.getByRole("button", { name: "Close" }).tap();
      await expect(card).toHaveCount(0);
      await expect(page).toHaveURL(new RegExp(`/kanban/${board.id}$`));
      // The card tapped has the focus back, with no outline for a finger.
      const row = page.getByRole("button", { name: /^One/ }).first();
      await expect(row).toBeFocused();
      expect(await row.evaluate((el) => getComputedStyle(el.closest("li")!).boxShadow)).not.toMatch(/2px/);

      // However slow the browser is to step back, the next card is there at
      // once: none waits for the last one's history.
      await page.evaluate(() => {
        const go = History.prototype.go;
        History.prototype.go = function (n) {
          setTimeout(() => go.call(this, n), 2500);
        };
        History.prototype.back = function () {
          this.go(-1);
        };
      });
      for (const i of [1, 2, 0]) {
        await page.touchscreen.tap(...spots[i]);
        await expect(card).toBeVisible({ timeout: 1000 });
        await page.touchscreen.tap(195, 830);
        await expect(card).toHaveCount(0, { timeout: 300 });
      }

      // Tapped while the last card is still fading out, the next opens, and
      // that one stays.
      await page.goto(`/dashboard/kanban/${board.id}`);
      await expect(page.getByRole("button", { name: /^One/ }).first()).toBeVisible();
      // On a slow phone, at different moments of the fade.
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
      await page.touchscreen.tap(...spots[0]);
      await expect(card).toBeVisible();
      for (const [i, pause] of [0, 20, 50, 80, 110, 140, 170].entries()) {
        const next = i % 2 ? 0 : 2;
        await page.touchscreen.tap(195, 830);
        await page.waitForTimeout(pause);
        await page.touchscreen.tap(...spots[next]);
        await expect(card.getByRole("textbox", { name: "Title" })).toHaveValue(next ? "Three" : "One");
        await page.waitForTimeout(400);
        await expect(card).toHaveCount(1);
      }
      // A card tapped while New card fades out.
      await page.touchscreen.tap(195, 830);
      await expect(card).toHaveCount(0);
      const composer = page.getByRole("dialog", { name: "New card" });
      for (const pause of [0, 60, 120]) {
        await page.getByRole("main").getByRole("button", { name: "New card" }).first().tap();
        await expect(composer).toBeVisible();
        await page.touchscreen.tap(195, 830);
        await page.waitForTimeout(pause);
        await page.touchscreen.tap(...spots[2]);
        await page.waitForTimeout(700);
        await expect(card.getByRole("textbox", { name: "Title" })).toHaveValue("Three");
        await expect(composer).toHaveCount(0);
        await page.touchscreen.tap(195, 830);
        await expect(card).toHaveCount(0);
      }
      await page.touchscreen.tap(...spots[2]);
      await expect(card).toBeVisible();
      // The same card again, too.
      await page.touchscreen.tap(195, 830);
      await page.waitForTimeout(40);
      await page.touchscreen.tap(...spots[2]);
      await page.waitForTimeout(600);
      await expect(card.getByRole("textbox", { name: "Title" })).toHaveValue("Three");
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
      await page.goBack();
      await expect(card).toHaveCount(0);

      // Back closes an open card, and with none open leaves the board, in
      // one press however many were opened.
      await page.goto("/dashboard/kanban");
      await page.getByRole("main").getByText(board.name, { exact: true }).click();
      await page.getByRole("button", { name: /^One/ }).first().tap();
      await expect(card).toBeVisible();
      await page.goBack();
      await expect(card).toHaveCount(0);
      for (const title of ["One", "Two", "Three"]) {
        await page.getByRole("button", { name: new RegExp(`^${title}`) }).first().tap();
        await card.getByRole("button", { name: "Close" }).tap();
        await expect(card).toHaveCount(0);
      }
      await page.goBack();
      await expect(page).toHaveURL(/\/dashboard\/kanban$/);
    } finally {
      await page.request.delete(`${boards}/${board.id}`);
    }
  });
});
