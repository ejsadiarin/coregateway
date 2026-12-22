import type { Page } from "@playwright/test";
import { API_URL as api, expect, login, test } from "./fixtures";

// Messages (coregateway#212) and the Status page (#213). A reminder that
// fires is the message a test can make at will.
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 844 } });

const pad = (n: number) => String(n).padStart(2, "0");

// fire makes a reminder for the next minute and waits for its message.
async function fire(page: Page, message: string): Promise<void> {
  const zone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const me = await (await page.request.get(`${api}/api/auth/me`)).json();
  await page.request.put(`${api}/api/users/${me.id}/timezone`, { data: { timezone: zone } });
  await page.request.put(`${api}/api/coreban/settings`, { data: { ntfy_topic: "coreban-e2e" } });
  const at = new Date(Math.ceil((Date.now() + 2_000) / 60_000) * 60_000);
  const wall = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}T${pad(at.getHours())}:${pad(at.getMinutes())}`;
  const res = await page.request.post(`${api}/api/coreban/reminders`, { data: { message, schedule: { kind: "once", at: wall } } });
  expect(res.ok(), await res.text()).toBe(true);
  await expect
    .poll(async () => JSON.stringify(await (await page.request.get(`${api}/api/coreban/messages`)).json()), {
      timeout: 90_000,
      intervals: [2_000],
    })
    .toContain(message);
}

test.beforeEach(async ({ page }) => {
  await login(page);
  // The test stack holds few reminders (REMINDER_CAP).
  for (const r of await (await page.request.get(`${api}/api/coreban/reminders`)).json()) {
    if (r.message.startsWith("Stretch ")) await page.request.delete(`${api}/api/coreban/reminders/${r.id}`);
  }
});

test("a fired reminder opens as the pop-up, not over typing, and reading it counts on every device", async ({ page, browser }) => {
  test.setTimeout(180_000);
  const message = `Stretch ${Date.now().toString(36)}`;
  const other = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await login(other);
  await other.goto("/dashboard/feed");
  await other.getByRole("textbox").first().click();
  await other.keyboard.type("half a thought");
  await fire(page, message);

  await page.goto("/dashboard");
  const popUp = page.getByRole("dialog", { name: message });
  await expect(popUp).toBeVisible();
  await expect(popUp.getByRole("button", { name: "Snooze 10 min" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Notifications, 1 unread", includeHidden: true })).toBeAttached();

  // It has reached the other device, and waits there for the typing to end.
  await expect(other.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible({ timeout: 70_000 });
  await other.waitForTimeout(2_500);
  await expect(other.getByRole("dialog")).toHaveCount(0);

  await popUp.getByRole("button", { name: "Got it" }).click();
  await expect(popUp).toBeHidden();
  await expect(page.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await other.goto("/dashboard");
  await expect(other.getByRole("button", { name: "Notifications", exact: true })).toBeVisible();
  await other.waitForTimeout(2_500);
  await expect(other.getByRole("dialog")).toHaveCount(0);
  await other.close();

  // It stays in the bell and the list.
  await page.getByRole("button", { name: "Notifications", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: new RegExp(message) })).toBeVisible();
  await page.getByRole("menuitem", { name: "All messages" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Messages" })).toBeVisible();
  await expect(page.getByRole("main").getByText(message)).toBeVisible();

  // On Status and in the list, a tap opens it over the page it is on.
  for (const path of ["/dashboard/status/messages", "/dashboard/status"]) {
    await page.goto(path);
    await page.getByRole("main").getByRole("button", { name: new RegExp(message) }).click();
    await expect(popUp).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await popUp.getByRole("button", { name: "Got it" }).click();
    await expect(popUp).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
  }
});

test("the quest messages' level and times are set beside the reminders'", async ({ page }) => {
  await page.goto("/dashboard/settings#reminders");
  const quests = page.getByRole("group", { name: "Daily quests" });
  await quests.getByText("High").click();
  await expect(quests.getByText("Vibrates, and shows over")).toBeVisible();
  await page.getByLabel("Quests arrive").fill("06:15");
  await page.getByLabel("What's still open").click();
  await expect
    .poll(async () => (await (await page.request.get(`${api}/api/coreban/alerts`)).json()).quests)
    .toEqual({ level: "high", morning: "06:15", evening: "20:00" });
  await page.getByLabel("Quests arrive").fill("21:00");
  await expect(page.getByText("The evening one must come after the morning one.")).toBeVisible();
  await page.request.put(`${api}/api/coreban/alerts`, { data: { quests: { level: "emergency", morning: "07:00", evening: "20:00" } } });
});

test("Status draws the last 30 days, and each day can be read by tap or arrow key", async ({ page }) => {
  for (const q of await (await page.request.get(`${api}/api/coreban/quests?archived=include`)).json()) {
    await page.request.delete(`${api}/api/coreban/quests/${q.id}`);
  }
  const { to } = await (await page.request.get(`${api}/api/coreban/quests/summary?days=1`)).json();
  const day = (back: number) => new Date(Date.parse(`${to}T00:00:00Z`) - back * 86_400_000).toISOString().slice(0, 10);
  const made = new Date(Date.parse(`${day(3)}T12:00:00Z`)).toISOString();
  const res = await page.request.post(`${api}/api/coreban/quests`, {
    data: { title: "Read", area: "mind", days: [1, 2, 3, 4, 5, 6, 7], edited_at: made },
  });
  const { id } = await res.json();
  for (const back of [2, 1]) {
    await page.request.put(`${api}/api/coreban/quests/${id}/days/${day(back)}`, { data: { progress: 1 } });
  }
  try {
    await page.goto("/dashboard");
    await page.getByRole("button", { name: /^Daily quests/ }).click();
    await page.getByRole("dialog", { name: "All quests" }).getByRole("link", { name: "Status" }).click();
    const sky = page.getByRole("slider", { name: "Day" });
    await expect(sky).toHaveAttribute("aria-valuetext", /0 of 1 cleared/);
    await sky.focus();
    await page.keyboard.press("ArrowLeft");
    await expect(sky).toHaveAttribute("aria-valuetext", /1 of 1 cleared/);
    await page.keyboard.press("Home");
    await expect(sky).toHaveAttribute("aria-valuetext", /0 of 1 cleared/);
    await expect(page.getByRole("region", { name: "Streaks" })).toContainText("2 days");
    await expect(page.getByRole("region", { name: "Last 30 days" })).toContainText("2 of 3 cleared");
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  } finally {
    await page.request.delete(`${api}/api/coreban/quests/${id}`);
  }
});

// A quest message's "See what's left" brings Home's Daily quests into view,
// with Home open and scrolled already too (coregateway#221). Quest messages
// come at set times, so this one is served in place of the real list.
test("See what's left scrolls Home to its quests, from anywhere on Home", async ({ page }) => {
  let shown = false;
  await page.route(`${api}/api/coreban/messages?*`, (route) => {
    const message = {
      id: "e2e-quests-evening",
      kind: "quests_evening",
      title: "Two quests left",
      body: "Finish strong.",
      day: null,
      reminder_id: null,
      card: null,
      created_at: new Date(Date.now() - 60_000).toISOString(),
      read_at: null,
    };
    return route.fulfill({ json: shown ? { messages: [], unread: 0 } : { messages: [message], unread: 1 } });
  });
  await page.route(`${api}/api/coreban/messages/read`, (route) => {
    shown = true;
    return route.fulfill({ status: 204 });
  });

  // Short enough that Home's tiles scroll its quests out of view.
  await page.setViewportSize({ width: 390, height: 480 });
  await page.goto("/dashboard");
  const popUp = page.getByRole("dialog", { name: "Two quests left" });
  await expect(popUp).toBeVisible();
  // Home is open, and scrolled down past its quests. (The pop-up hides the
  // page from the accessibility tree, so these are found by tag and id.)
  await page.locator("main").evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  const quests = page.locator("#quests");
  await expect(quests).not.toBeInViewport();

  await popUp.getByRole("button", { name: "See what's left" }).click();
  await expect(popUp).toBeHidden();
  await expect(quests).toBeInViewport();
  await expect(page).toHaveURL(/\/dashboard$/);
});
