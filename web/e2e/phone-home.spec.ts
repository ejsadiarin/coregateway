import type { Locator, Page } from "@playwright/test";
import { API_URL as api, expect, login, outlookToday, test } from "./fixtures";

// Home on a phone (coregateway#238): tiles, the + in the bar, and what Back
// and a swipe down close.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const bar = (page: Page) => page.getByRole("navigation").filter({ has: page.getByRole("button", { name: "More" }) });
const allQuests = (page: Page) => page.getByRole("dialog", { name: "All quests" });
const openQuests = async (page: Page) => {
  await page.getByRole("button", { name: /^Daily quests/ }).tap();
  await expect(allQuests(page).getByRole("button", { name: "Write your own" })).toBeVisible();
  await page.waitForTimeout(600); // opened out in full
};
const onHome = (page: Page) => expect(page).toHaveURL(/\/dashboard$/);

async function swipe(page: Page, from: [number, number], to: [number, number]) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", x?: number, y?: number) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: x === undefined ? [] : [{ x, y: y! }] });
  await send("touchStart", ...from);
  for (let i = 1; i <= 10; i++) {
    await send("touchMove", from[0] + ((to[0] - from[0]) * i) / 10, from[1] + ((to[1] - from[1]) * i) / 10);
    await page.waitForTimeout(12);
  }
  await send("touchEnd");
}

test("quests take the whole width, over one thin row of money and what's next, on any phone", async ({ page }) => {
  await login(page);
  await outlookToday(page, { budget: 222222.21, left: 123456.78, spent: 98765.43 });
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dashboard");
    const quests = page.getByRole("region", { name: "Daily quests" });
    const money = page.getByRole("link", { name: "Money today: ₱123,456 left, ₱98,765 spent" });
    await expect(money).toBeVisible();
    const [q, m, n] = [(await quests.boundingBox())!, (await money.boundingBox())!, (await page.getByRole("link", { name: "Next event" }).boundingBox())!];
    expect(q.width).toBeGreaterThan(width - 30);
    expect(m.y).toBeGreaterThan(q.y + q.height);
    expect(n.y).toBe(m.y);
    expect(n.x).toBeGreaterThanOrEqual(m.x + m.width);
    expect(m.height).toBeLessThan(50);
    const overflow = await page.evaluate(() => {
      const figure = document.querySelector('[data-testid="money-line"]')!;
      return [document.documentElement, document.querySelector("main")!, figure].map((el) => el.scrollWidth - el.clientWidth);
    });
    expect(overflow, `overflow at ${width}px`).toEqual([0, 0, 0]);
  }
});

test("over budget, and a budget that can't be read, say so on its row", async ({ page }) => {
  await login(page);
  await outlookToday(page, { budget: 800, left: -250, spent: 1050 });
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: "Money today: ₱250 over, ₱1,050 spent" })).toBeVisible();
  await expect(page.getByTestId("money-line").locator(".text-destructive")).toBeVisible();
  await page.route("**/api/budget/outlook*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.reload();
  await expect(page.getByTestId("money-line")).toContainText("Couldn't load money");
});

test("a tile opens its page, and Back comes home", async ({ page }) => {
  await login(page);
  for (const [tile, url] of [
    ["Money today", /\/dashboard\/budget\?period=day/],
    ["Next event", /\/dashboard\/kanban\/calendar$/],
    ["Cards due today", /\/dashboard\/kanban/],
    ["Last note", /\/dashboard\/feed$/],
  ] as const) {
    await page.getByRole("link", { name: tile }).tap();
    await expect(page).toHaveURL(url);
    await expect(page.locator("html")).not.toHaveClass(/growing-page/);
    await page.goBack();
    await onHome(page);
  }
});

test("all the quests open out of their tile, and close on a swipe down or Back", async ({ page }) => {
  await login(page);
  await openQuests(page);
  // Down from the middle of the list, not only its top.
  await swipe(page, [200, 420], [205, 660]);
  await expect(allQuests(page)).toBeHidden();

  await openQuests(page);
  await swipe(page, [200, 420], [200, 450]); // a nudge springs back
  await page.waitForTimeout(400);
  await expect(allQuests(page)).toBeVisible();
  await page.goBack();
  await expect(allQuests(page)).toBeHidden();
  await onHome(page);

  // A quest's own sheet over it closes first.
  await openQuests(page);
  await allQuests(page).getByRole("button", { name: "Edit quests" }).tap();
  const manager = page.getByRole("dialog").filter({ hasNot: page.getByRole("button", { name: "Back to Home" }) });
  await expect(manager).toBeVisible();
  await page.waitForTimeout(600);
  await page.goBack();
  await expect(manager).toBeHidden();
  await expect(allQuests(page)).toBeVisible();
  await page.goBack();
  await expect(allQuests(page)).toBeHidden();
  await onHome(page);
});

test("Back closes More and the tray, and any tab goes back to Home", async ({ page }) => {
  await login(page);
  await bar(page).getByRole("button", { name: "More" }).tap();
  const more = page.getByRole("dialog", { name: "More pages" });
  await expect(more).toBeVisible();
  await page.goBack();
  await expect(more).toBeHidden();
  await onHome(page);

  await bar(page).getByRole("button", { name: "Kanban", exact: true }).tap();
  await expect(page).toHaveURL(/kanban/);
  await bar(page).getByRole("button", { name: "Feed", exact: true }).tap();
  await expect(bar(page).getByRole("button", { name: "Feed", exact: true })).toHaveAttribute("aria-current", "page");
  await bar(page).getByRole("button", { name: "Feed", exact: true }).tap();
  const tray = page.getByRole("menu", { name: "Feed pages" });
  await expect(tray).toBeVisible();
  await swipe(page, [200, 300], [200, 480]);
  await expect(tray).toBeHidden();
  await page.goBack();
  await onHome(page);

  // Going on from More leaves no dead step behind.
  await bar(page).getByRole("button", { name: "More" }).tap();
  await more.getByRole("button", { name: "Calendar", exact: true }).tap();
  await expect(page).toHaveURL(/calendar$/);
  await page.goBack();
  await onHome(page);
  await expect(more).toBeHidden();
});

test("+ writes a note to the Feed, from any page", async ({ page }) => {
  await login(page);
  await bar(page).getByRole("button", { name: "Money", exact: true }).tap();
  await expect(page).toHaveURL(/budget$/);
  const add = page.getByRole("button", { name: "Add", exact: true });
  const box = (await add.boundingBox())!;
  expect(box.x + box.width / 2).toBeCloseTo(195, 0);
  // It stands over the bar's top edge (coregateway#240).
  const edge = (await bar(page).boundingBox())!.y;
  expect(edge - box.y).toBeGreaterThan(10);
  expect(box.y + box.height).toBeGreaterThan(edge + 30);

  // The Feed's own chat box takes it, focused, from a page without it and
  // from the Feed itself (coregateway#252).
  const note = async (text: string) => {
    await add.tap();
    await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: /^Note/ }).tap();
    await expect(page).toHaveURL(/\/dashboard\/feed$/);
    const box = page.getByRole("textbox", { name: "New note" });
    await expect(box).toBeFocused();
    // What held the keyboard is gone.
    await expect(page.locator("textarea[aria-label='Opening the Feed']")).toHaveCount(0);
    await page.keyboard.type(text);
    await page.getByRole("button", { name: "Send", exact: true }).tap();
    await expect(page.getByRole("log", { name: "Feed" })).toContainText(text);
  };
  const texts = ["one", "two"].map((n) => `Quick note ${n} ${Date.now().toString(36)}`);
  for (const text of texts) await note(text);

  const saved = async () => {
    const { notes } = (await (await page.request.get(`${api}/api/coreban/notes`)).json()) as { notes: { id: string; text: string }[] };
    return notes.filter((n) => texts.includes(n.text));
  };
  await expect.poll(async () => (await saved()).length).toBe(2);
  for (const n of await saved()) await page.request.delete(`${api}/api/coreban/notes/${n.id}`);
  // One step back to the page + was opened on, and one more to Home.
  await page.goBack();
  await expect(page).toHaveURL(/budget$/);
  await page.goBack();
  await onHome(page);
});

test("+ opens the app's own money and card sheets, and Back closes them", async ({ page }) => {
  await login(page);
  for (const [choice, sheet] of [
    [/^Money/, /expense/i],
    [/^Card/, /card/i],
  ] as const) {
    await page.getByRole("button", { name: "Add", exact: true }).tap();
    await page.getByRole("dialog", { name: "Add" }).getByRole("button", { name: choice }).tap();
    const opened = page.getByRole("dialog", { name: sheet });
    await expect(opened).toBeVisible();
    await page.waitForTimeout(700);
    await expect(opened).toBeVisible();
    await page.goBack();
    await expect(opened).toBeHidden();
    await onHome(page);
  }
  // And + still answers after.
  await page.getByRole("button", { name: "Add", exact: true }).tap();
  await expect(page.getByRole("dialog", { name: "Add" })).toBeVisible();
  await swipe(page, [200, 200], [200, 400]);
  await expect(page.getByRole("dialog", { name: "Add" })).toBeHidden();
});

// coregateway#240: what Home says at a glance, in the order it is wanted.
test("the last note is one that was written, not a card's or an expense's", async ({ page }) => {
  await login(page);
  const at = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
  const note = (id: string, n: number, more: object) => ({ id, text: "", link: null, archived_at: null, posted_at: at(n), origin: "feed", created_at: at(n), updated_at: at(n), ...more });
  const reminders = Array.from({ length: 3 }, (_, i) => note(`r${i}`, 5 - i, { link: { kind: "reminder", deleted: false, reminder: { message: "Water the plants" } } }));
  await page.route(/\/api\/coreban\/notes(\?.*)?$/, (route) => {
    const older = new URL(route.request().url()).searchParams.has("before");
    return route.fulfill({
      json: older ? { notes: [note("n0", 90, { text: "Older" }), note("p1", 60, { text: "# **Plan** for 2027\nSave more", page_made_at: at(60) })], older: null } : { notes: reminders, older: "c1" },
    });
  });
  await page.goto("/dashboard");
  const last = page.getByRole("link", { name: "Last note" });
  await expect(last).toContainText("Plan for 2027");
  await expect(last).toContainText("1 hour ago");
  await expect(last).not.toContainText("#");
});

test("the next event says its date, today or on a day to come", async ({ page }) => {
  await login(page);
  const day = (n: number) => {
    const d = new Date(Date.now() + n * 86_400_000);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const label = (n: number) => {
    const d = new Date(Date.now() + n * 86_400_000);
    // Another year is named: in the last days of December this one is.
    const year = d.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
    return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year }).format(d);
  };
  const event = (title: string, n: number) => ({ feed_id: "f", uid: title, title, location: "", description: "", all_day: false, start: `${day(n)}T09:30:00+00:00`, end: `${day(n)}T10:30:00+00:00` });
  await page.route(/\/api\/coreban\/boards$/, (route) => route.fulfill({ json: [] }));
  await page.route(/\/api\/coreban\/reminders(\?.*)?$/, (route) => route.fulfill({ json: [] }));
  await page.route("**/api/coreban/calendars/events*", (route) => {
    const from = new URL(route.request().url()).searchParams.get("from")!;
    return route.fulfill({ json: from > day(0) ? [event("Dentist", 3)] : [] });
  });
  await page.goto("/dashboard");
  const next = page.getByRole("link", { name: "Next event" });
  await expect(next).toContainText("Dentist");
  // In the row, a day this week by its name; in words, its date too.
  const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short" }).format(new Date(Date.now() + 3 * 86_400_000));
  await expect(next).toContainText(`${weekday} 9:30 AM`);
  await expect(next).toHaveAccessibleName(`Next event: Dentist, ${weekday} ${label(3)}, 9:30 AM`);

  await page.route("**/api/coreban/calendars/events*", (route) =>
    route.fulfill({ json: [{ ...event("Payday", 0), all_day: true, start: day(0), end: day(1) }] }),
  );
  await page.reload();
  await expect(next).toContainText("Payday");
  await expect(next).toContainText("Today");
  await expect(next).toHaveAccessibleName(new RegExp(`${label(0)}$`));
});

test("Core's reminder is under the tiles, and the calendar is last", async ({ page }) => {
  await login(page);
  const calendar = page.getByRole("region", { name: "Calendar" });
  await expect(calendar.getByRole("group", { name: /^Days of/ })).toBeVisible();
  const top = async (l: Locator) => (await l.boundingBox())!.y;
  const order = [
    await top(page.getByRole("region", { name: "Daily quests" })),
    await top(page.getByText("Core reminds you")),
    await top(page.getByRole("link", { name: "Cards due today" })),
    await top(page.getByRole("link", { name: "Last note" })),
    await top(calendar),
    await top(page.getByText(/services up/)),
  ];
  expect(order).toEqual([...order].sort((a, b) => a - b));
  // A tapped day lists what is on it, still on Home; Open goes to the page.
  await calendar.getByRole("button", { name: /^\w{3} 15 / }).tap();
  await expect(calendar.getByRole("heading", { name: /^\w{3} 15 / })).toBeVisible();
  await onHome(page);
  await calendar.getByRole("link", { name: "Open" }).tap();
  await expect(page).toHaveURL(/kanban\/calendar$/);
});

// coregateway#250
test("the Feed opens on its newest note and stays there until scrolled up", async ({ page }) => {
  await login(page);
  const at = (n: number) => new Date(Date.now() - n * 60_000).toISOString();
  const note = (i: number) => ({ id: `n${i}`, text: `Note ${i}`, link: null, archived_at: null, posted_at: at(100 - i), origin: "feed", created_at: at(100 - i), updated_at: at(100 - i) });
  await page.route(/\/api\/coreban\/notes(\?.*)?$/, (route) => route.fulfill({ json: { notes: Array.from({ length: 30 }, (_, i) => note(i)), older: null } }));
  await bar(page).getByRole("button", { name: "Feed", exact: true }).tap();
  const feed = page.getByRole("log", { name: "Feed" });
  await expect(feed).toContainText("Note 29");
  const gap = () => feed.evaluate((el) => Math.round(el.scrollHeight - el.clientHeight - el.scrollTop));
  await expect.poll(gap).toBeLessThanOrEqual(1);
  // The list gets shorter under a banner or the keyboard, nothing rendering.
  const shrink = (px: number) => feed.evaluate((el, h) => void (el.style.marginBottom = `${h}px`), px);
  await shrink(200);
  await expect.poll(gap).toBeLessThanOrEqual(1);
  await shrink(0);
  await expect.poll(gap).toBeLessThanOrEqual(1);
  // A nudge that goes nowhere doesn't let go: what loads after is followed.
  const grow = () =>
    feed.evaluate((el) => {
      const late = document.createElement("div");
      late.style.height = "150px";
      el.lastElementChild!.append(late);
    });
  await swipe(page, [200, 500], [200, 440]);
  await grow();
  await expect.poll(gap).toBeLessThanOrEqual(1);
  // Scrolled up, it is left alone; back at the end, it follows again.
  await swipe(page, [200, 300], [200, 560]);
  await page.waitForTimeout(400);
  const away = await gap();
  expect(away).toBeGreaterThan(100);
  await grow();
  await page.waitForTimeout(200);
  expect(await gap()).toBeGreaterThanOrEqual(away + 140);
  await feed.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await page.waitForTimeout(100);
  await grow();
  await expect.poll(gap).toBeLessThanOrEqual(1);
});
