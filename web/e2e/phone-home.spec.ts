import type { Locator, Page } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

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

test("quests take 70% beside the day's money and what's next, and fit any phone", async ({ page }) => {
  await login(page);
  await page.route("**/api/budget/period-budget*", (route) =>
    route.fulfill({ json: { safe_to_spend_per_day: 123456.78, left: 123456.78, spent: 98765.43 } }),
  );
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/dashboard");
    const quests = page.getByRole("region", { name: "Daily quests" });
    await expect(page.getByTestId("money-tile")).toContainText("₱98,765 spent");
    const [q, m] = [(await quests.boundingBox())!, (await page.getByRole("link", { name: "Money today" }).boundingBox())!];
    expect(q.width / (q.width + m.width)).toBeCloseTo(0.7, 1);
    expect(m.x).toBeGreaterThan(q.x + q.width);
    const overflow = await page.evaluate(() => {
      const figure = document.querySelector('[data-testid="money-tile"]')!;
      return [document.documentElement, document.querySelector("main")!, figure].map((el) => el.scrollWidth - el.clientWidth);
    });
    expect(overflow, `overflow at ${width}px`).toEqual([0, 0, 0]);
  }
});

test("over budget, and a budget that can't be read, say so on the tile", async ({ page }) => {
  await login(page);
  await page.route("**/api/budget/period-budget*", (route) => route.fulfill({ json: { safe_to_spend_per_day: 0, left: -250, spent: 1050 } }));
  await page.goto("/dashboard");
  await expect(page.getByTestId("money-tile")).toContainText("Over");
  await expect(page.getByTestId("money-tile").locator(".text-destructive")).toBeVisible();
  await page.route("**/api/budget/period-budget*", (route) => route.fulfill({ status: 500, body: "{}" }));
  await page.reload();
  await expect(page.getByTestId("money-tile")).toContainText("Couldn't load your money.");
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

  await add.tap();
  const panel = page.getByRole("dialog", { name: "Add" });
  await panel.getByRole("button", { name: /^Note/ }).tap();
  const text = `Quick note ${Date.now().toString(36)}`;
  await panel.getByRole("textbox", { name: "Your note" }).fill(text);
  // Back goes to the choices, then closes; what was typed is kept.
  await page.goBack();
  await expect(panel.getByRole("button", { name: /^Expense/ })).toBeVisible();
  await page.goBack();
  await expect(panel).toBeHidden();
  await expect(page).toHaveURL(/budget$/);
  await add.tap();
  await panel.getByRole("button", { name: /^Note/ }).tap();
  await expect(panel.getByRole("textbox", { name: "Your note" })).toHaveValue(text);
  await panel.getByRole("button", { name: "Add note" }).tap();
  await expect(panel).toBeHidden();

  const saved = async () => {
    const { notes } = (await (await page.request.get(`${api}/api/coreban/notes`)).json()) as { notes: { id: string; text: string }[] };
    return notes.find((n) => n.text === text);
  };
  await expect.poll(async () => (await saved())?.text).toBe(text);
  await page.request.delete(`${api}/api/coreban/notes/${(await saved())!.id}`);
  await page.goBack();
  await onHome(page);
});

test("+ opens the app's own expense and card sheets, and Back closes them", async ({ page }) => {
  await login(page);
  for (const [choice, sheet] of [
    [/^Expense/, /expense/i],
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
  const label = (n: number) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(Date.now() + n * 86_400_000));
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
  await expect(next).toContainText(label(3));
  await expect(next).toContainText("9:30 AM");

  await page.route("**/api/coreban/calendars/events*", (route) =>
    route.fulfill({ json: [{ ...event("Payday", 0), all_day: true, start: day(0), end: day(1) }] }),
  );
  await page.reload();
  await expect(next).toContainText("Payday");
  await expect(next).toContainText(`Today, ${label(0)}`);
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
