import type { Page } from "@playwright/test";
import { OUTINGS, ROOMS, VILLAGES, WILDS, allGreetings } from "../src/lib/sky";
import { API_URL as api, addCard, deleteBoard, expect, login, outlookToday, newBoard, test } from "./fixtures";

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

const peso = (value: number) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);

async function budgetValues(page: import("@playwright/test").Page) {
  const date = today();
  const money = await page.request.get(`${api}/api/budget/current-total-money`);
  const budget = await page.request.get(`${api}/api/budget/outlook?week_start=sunday`);
  expect(money.ok()).toBe(true);
  expect(budget.ok()).toBe(true);
  return {
    date,
    money: (await money.json()) as { total_money: number },
    budget: ((await budget.json()) as { today: { left: number } }).today,
  };
}

test("admin home shows the summary and the service health line", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard");

  await expect(page.getByText("Latest notes", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  await expect(page.getByText("Quick capture", { exact: true })).toBeVisible();
  await expect(page.getByText(/services up/)).toBeVisible();
  await expect(page.getByText("SYSTEM VITALS", { exact: true })).toHaveCount(0);
  await expect(page.getByText("QUICK ACTIONS", { exact: true })).toHaveCount(0);
});

test("guest home is the personal summary and never calls the admin service endpoints", async ({ page }) => {
  const serviceCalls: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/api/services")) serviceCalls.push(request.url());
  });

  await page.goto("/login");
  await page.getByRole("button", { name: "Try Demo Mode (Guest Access)" }).click();
  await page.waitForURL("**/dashboard");
  const values = await budgetValues(page);
  await page.goto("/dashboard");
  await expect(page.getByTestId("home-sky").getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText("Latest notes", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  await expect(page.getByText("Quick capture", { exact: true })).toBeVisible();
  const budgetCard = page.getByTestId("budget-line");
  await expect(budgetCard).toContainText(peso(Number(values.money.total_money)));
  const safe = Math.abs(values.budget.left);
  await expect(budgetCard).toContainText(peso(Number(safe)));
  await expect(page.getByText(/services up/)).toHaveCount(0);
  expect(serviceCalls).toEqual([]);
});

test("budget today matches corefinance and opens the budget page", async ({ page }) => {
  await login(page);
  const values = await budgetValues(page);
  await page.goto("/dashboard");

  const card = page.getByTestId("budget-line");
  await expect(card).toContainText(peso(Number(values.money.total_money)));
  const safe = Math.abs(values.budget.left);
  await expect(card).toContainText(peso(Number(safe)));

  await card.click();
  await expect(page).toHaveURL(
    new RegExp(`/dashboard/budget\\?period=day&date=${values.date.replaceAll("-", "\\-")}`),
  );
});

test("negative left is flagged on the home budget card", async ({ page }) => {
  await login(page);
  const expense = await page.request.post(`${api}/api/budget/expenses`, {
    data: {
      amount: 5000000,
      currency: "PHP",
      description: `home over budget ${Date.now()}`,
      expense_date: today(),
      priority: "want",
      status: "posted",
      is_debt: false,
    },
  });
  expect(expense.ok()).toBe(true);
  const expenseId = ((await expense.json()) as { id: string }).id;

  try {
    await page.goto("/dashboard");
    const card = page.getByTestId("budget-line");
    await expect(card).toContainText("over today");
    await expect(card.locator(".text-destructive").first()).toBeVisible();
  } finally {
    await page.request.delete(`${api}/api/budget/expenses/${expenseId}`);
  }
});

test("a corefinance outage only breaks the budget section", async ({ page }) => {
  await login(page);
  await page.route("**/api/budget/outlook*", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
  );
  await page.goto("/dashboard");

  await expect(page.getByTestId("budget-line")).toContainText("Budget unavailable");
  await expect(page.getByText("Latest notes", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  await expect(page.getByText("Quick capture", { exact: true })).toBeVisible();
});

test("home shows the latest note and a reminder due today", async ({ page }) => {
  await login(page);
  const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;
  const noteText = unique("Home note");
  const reminderMessage = unique("Home reminder");
  const today = new Date();
  const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(
    today.getDate(),
  ).padStart(2, "0")}`;

  const note = await page.request.post(`${api}/api/coreban/notes`, { data: { text: noteText } });
  expect(note.ok()).toBe(true);
  const noteId = ((await note.json()) as { id: string }).id;
  const reminder = await page.request.post(`${api}/api/coreban/reminders`, {
    data: { message: reminderMessage, schedule: { kind: "once", at: `${date}T23:59:00` } },
  });
  expect(reminder.ok()).toBe(true);
  const reminderId = ((await reminder.json()) as { id: string }).id;

  try {
    await page.goto("/dashboard");
    await expect(page.getByText(noteText)).toBeVisible();
    await expect(page.getByText(reminderMessage)).toBeVisible();
  } finally {
    await page.request.delete(`${api}/api/coreban/notes/${noteId}`);
    await page.request.delete(`${api}/api/coreban/reminders/${reminderId}`);
  }
});

test("reminders of one name share a row in Coming up", async ({ page }) => {
  await login(page);
  const message = `Enlist ${Date.now().toString(36)}`;
  const day = today();
  const ids: string[] = [];
  try {
    for (const time of ["23:57", "23:59", "23:58"]) {
      const res = await page.request.post(`${api}/api/coreban/reminders`, {
        data: { message, schedule: { kind: "once", at: `${day}T${time}:00` } },
      });
      expect(res.ok(), await res.text()).toBe(true);
      ids.push(((await res.json()) as { id: string }).id);
    }
    await page.goto("/dashboard");
    const row = page.getByRole("region", { name: "Coming up" }).getByRole("link").filter({ hasText: message });
    await expect(row).toHaveCount(1);
    await expect(row).toContainText(/11:57 PM|23:57/);
    await expect(row).toContainText(/again (11|23):58 and (11|23):59/);
    await page.screenshot({ path: test.info().outputPath("coming-up.png") });
  } finally {
    for (const id of ids) await page.request.delete(`${api}/api/coreban/reminders/${id}`);
  }
});

test("home fits a phone width", async ({ page }) => {
  await login(page);
  // Real balances run to six digits; a fresh e2e account's are small. Large
  // amounts in fixed halves spilled past the budget card (coregateway#163).
  await outlookToday(page, { budget: 246913.56, left: 123456.78, spent: 123456.78 });
  // A long note is cut to a few lines; before, the notes
  // grid's one column grew to the note's unwrapped width (coregateway#164).
  const longText = `Long note ${Date.now().toString(36)} ${"that keeps going without a break ".repeat(8)}`;
  const note = await page.request.post(`${api}/api/coreban/notes`, { data: { text: longText } });
  expect(note.ok()).toBe(true);
  const noteId = ((await note.json()) as { id: string }).id;
  // A quest with a long unbroken word (a link) let main scroll sideways: the
  // quests' grid column grew to the word's width.
  const quest = await page.request.post(`${api}/api/coreban/quests`, {
    data: { title: `Read https://example.com/${"a_long_link_without_spaces_".repeat(3)}`, area: "mind", days: [1, 2, 3, 4, 5, 6, 7] },
  });
  expect(quest.ok()).toBe(true);
  const questId = ((await quest.json()) as { id: string }).id;
  try {
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/dashboard");
      await expect(page.getByRole("link", { name: "Money today: ₱123,456 left" })).toBeVisible();
      await expect(page.getByText(longText.trim())).toBeVisible();
      await expect(page.getByText(/a_long_link_without_spaces/)).toBeVisible();
      // main scrolls on its own, so the page can fit while main overflows.
      const overflow = await page.evaluate(() =>
        [document.documentElement, document.querySelector("main")!].map((el) => el.scrollWidth - el.clientWidth),
      );
      expect(overflow, `overflow at ${width}px`).toEqual([0, 0]);
    }
  } finally {
    await page.request.delete(`${api}/api/coreban/notes/${noteId}`);
    await page.request.delete(`${api}/api/coreban/quests/${questId}`);
  }
});

test("one failing downstream leaves the other sections standing", async ({ page }) => {
  await login(page);
  await page.route("**/api/coreban/notes*", (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: "{}" }),
  );
  await page.goto("/dashboard");

  await expect(page.getByText("Couldn't load your notes.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Coming up" })).toBeVisible();
  await expect(page.getByText("Quick capture", { exact: true })).toBeVisible();
});

test("the old mock endpoints are gone", async ({ page }) => {
  await login(page);
  for (const path of ["system/stats", "legacy/services"]) {
    const res = await page.request.get(`${api}/api/${path}`);
    expect(res.status()).toBe(404);
  }
});

// Home shows the Calendar to take in the month at a glance (coregateway#157),
// in the default board's place when switched to (coregateway#158).
test("home switches between the board and the Calendar", async ({ page, consoleErrors }) => {
  await login(page);
  await page.goto("/dashboard");
  const shows = page.getByRole("group", { name: "Show on Home" });
  await expect(shows.getByRole("button", { name: "Board" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("group", { name: /^Days of / })).toHaveCount(0);
  await shows.getByRole("button", { name: "Calendar" }).click();
  // Home remembers it.
  await page.reload();
  await expect(shows.getByRole("button", { name: "Calendar" })).toHaveAttribute("aria-pressed", "true");
  const days = page.getByRole("group", { name: /^Days of / });
  await expect(days).toBeVisible();
  await expect(days.getByRole("button", { pressed: true })).toBeVisible();
  await page.getByRole("button", { name: "Next month" }).click();
  await expect(days.getByRole("button", { pressed: true })).toHaveAccessibleName(/^\w+ 1 /);
  await page.getByRole("link", { name: "Open", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/calendar$/);
  expect(consoleErrors).toEqual([]);
});

// A card opened from Home's Calendar closes back to Home (coregateway#159).
test("a card opened from Home's Calendar closes back to Home", async ({ page, consoleErrors }) => {
  await login(page);
  const name = await newBoard(page, "HomeCal");
  await addCard(page, "Home calendar card");
  const main = page.getByRole("main");
  await main.getByRole("button", { name: /^Home calendar card/ }).click();
  const editor = page.getByRole("dialog", { name: "Edit card" });
  await editor.getByRole("button", { name: "Date", exact: true }).click();
  await editor.getByRole("button", { name: "Today", exact: true }).click();
  await editor.getByRole("button", { name: "Close", exact: true }).click();
  await expect(editor).toBeHidden();

  await page.goto("/dashboard");
  await page.getByRole("group", { name: "Show on Home" }).getByRole("button", { name: "Calendar" }).click();
  await page.getByRole("list", { name: /^Due / }).getByRole("link", { name: /Home calendar card/ }).click();
  await expect(page.getByRole("dialog", { name: "Edit card" })).toBeVisible();
  await page.getByRole("dialog", { name: "Edit card" }).getByRole("button", { name: "Close", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);

  // And the phone's Back does the same.
  await page.getByRole("list", { name: /^Due / }).getByRole("link", { name: /Home calendar card/ }).click();
  await expect(page.getByRole("dialog", { name: "Edit card" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/dashboard$/);

  await deleteBoard(page, name);
  expect(consoleErrors).toEqual([]);
});

test("the row under the sky opens Today's sky and the cities, and the sky follows the one picked", async ({ page }) => {
  const asked: URL[] = [];
  await page.route("https://geocoding-api.open-meteo.com/**", (route) =>
    route.fulfill({
      json: { results: [{ id: 1, name: "Manila", latitude: 14.6042, longitude: 120.9822, admin1: "Metro Manila", country: "Philippines" }] },
    }),
  );
  let down = false;
  let temperature = 25.6;
  await page.route("https://api.open-meteo.com/**", (route) => {
    asked.push(new URL(route.request().url()));
    // This hour and the next twelve, the third one wet.
    const hour = Math.floor(Date.now() / 3_600_000) * 3600;
    const hourly = {
      time: Array.from({ length: 13 }, (_, i) => hour + i * 3600),
      temperature_2m: Array.from({ length: 13 }, (_, i) => 26 - i * 0.3),
      precipitation_probability: Array.from({ length: 13 }, (_, i) => (i === 2 ? 70 : 10)),
      weather_code: Array.from({ length: 13 }, (_, i) => (i === 2 ? 63 : 2)),
    };
    return down ? route.abort() : route.fulfill({ json: { current: { temperature_2m: temperature, weather_code: 63 }, hourly } });
  });
  await login(page);
  await page.goto("/dashboard");
  const sky = page.getByTestId("home-sky");
  // No city: the date, and nothing asked of Open-Meteo.
  await expect(sky).toHaveAttribute("data-sky", "unknown");
  expect(asked).toEqual([]);
  await expect(page.getByTestId("day-line")).toHaveCount(0);

  await sky.getByRole("button", { name: /Choose a city for the weather$/ }).click();
  await page.getByRole("searchbox", { name: "Search for a city" }).fill("manil");
  await page.getByRole("button", { name: /^Manila/ }).click();
  await expect(sky.getByText(/^26° and raining in Manila/)).toBeVisible();
  await expect(sky.getByText(/^Rain (likeliest|unlikely)/)).toBeVisible();
  await expect(sky).toHaveAttribute("data-sky", "rain");
  // The city's sunrise and sunset, worked out here, under the sky.
  await expect(page.getByTestId("day-line")).toContainText(/(Sunrise|Sunset) \d{1,2}:\d{2} [AP]M, (sunset|sunrise) \d{1,2}:\d{2} [AP]M\./);
  expect(asked[0].searchParams.get("latitude")).toBe("14.6");
  expect(asked[0].searchParams.get("longitude")).toBe("121");

  // It is kept on this device, and listed first the next time.
  await page.reload();
  await expect(sky.getByText(/^26° and raining in Manila/)).toBeVisible();
  expect(asked).toHaveLength(1);
  // The sky and the words on it don't open Today's sky; the row under them
  // does: the next hours and the sun's day.
  await sky.click();
  await sky.getByText(/^26° and raining in Manila/).click({ force: true });
  await page.waitForTimeout(300);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Today's sky", exact: true }).click();
  const sheet = page.getByRole("dialog", { name: "Today's sky" });
  await expect(sheet).toBeVisible();
  // The sky goes on behind it.
  expect(await sky.locator(".sky-cross").first().evaluate((el) => getComputedStyle(el).animationPlayState)).toBe("running");
  const next = sheet.getByRole("region", { name: "Next 12 hours" });
  const hours = next.getByRole("listitem");
  await expect(hours).toHaveCount(13);
  await expect(hours.first()).toHaveText(/^Now: 26°, cloudy, 10% chance of rain$/);
  await expect(hours.nth(2)).toHaveText(/, raining, 70% chance of rain$/);
  await expect(next).toContainText(/Rain likeliest at \d+ [AP]M, 70%/);
  // The mouse, or the arrow keys, read an hour on the curve.
  const read = next.getByTestId("hour-read");
  await expect(read).toHaveText("Now26°10%");
  const plot = (await next.getByTestId("hour-curve").boundingBox())!;
  await page.mouse.move(plot.x + plot.width - 20, plot.y + 60);
  await expect(read).toHaveText(/^\d+ [AP]M22°10%$/);
  await page.mouse.move(plot.x, plot.y - 60);
  await expect(read).toHaveText(/^Now/);
  const slider = next.getByRole("slider", { name: "Hour" });
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", /raining, 70% chance of rain$/);
  await expect(read).toHaveText(/70%$/);
  // A desktop has two columns, now over the moon and the hours over the sun,
  // all in view; a tablet now beside the moon, over the other two.
  const [theSun, theMoon] = [sheet.getByRole("region", { name: "The sun" }), sheet.getByRole("region", { name: "The moon" })];
  const boxes = async () => (await Promise.all([sheet.getByRole("region", { name: "Now" }), theMoon, next, theSun].map((l) => l.boundingBox()))).map((b) => b!);
  let [nowBox, moonBox, hoursBox, sunBox] = await boxes();
  expect(moonBox.x).toBe(nowBox.x);
  expect(sunBox.x).toBe(hoursBox.x);
  expect(hoursBox.x).toBeGreaterThan(nowBox.x + nowBox.width);
  expect(Math.abs(sunBox.y - moonBox.y)).toBeLessThan(2);
  expect(sunBox.y + sunBox.height).toBeLessThan(900);
  await page.setViewportSize({ width: 820, height: 1180 });
  [nowBox, moonBox, hoursBox, sunBox] = await boxes();
  expect(Math.abs(moonBox.y - nowBox.y)).toBeLessThan(2);
  expect(moonBox.x).toBeGreaterThan(nowBox.x + nowBox.width);
  expect(hoursBox.y).toBeGreaterThan(nowBox.y + nowBox.height);
  expect(sunBox.y).toBeGreaterThan(hoursBox.y + hoursBox.height);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(theMoon).toContainText(/\d+% lit/);
  await expect(theMoon).toContainText(/Moonrise\s*\d+:\d\d [AP]M/);
  await expect(theMoon).toContainText(/Moonset\s*\d+:\d\d [AP]M/);
  await expect(theMoon.getByRole("listitem").filter({ hasText: /^Full moon\w{3} \d+ \w+$/ })).toHaveCount(1);
  await expect(theMoon.getByRole("listitem").filter({ hasText: /^New moon\w{3} \d+ \w+$/ })).toHaveCount(1);
  await expect(theSun).toContainText(/\d+h( \d+m)?of daylight/);
  await expect(theSun).toContainText(/Sunrise\s*\d+:\d\d [AP]M/);
  await expect(theSun).toContainText(/Sunset\s*\d+:\d\d [AP]M/);
  await expect(theSun).toContainText("Golden hours");
  await expect(theSun).toContainText("First and last light");
  // Refresh reads the weather again now, and the sky follows.
  await expect(sheet.getByRole("status").filter({ hasText: /^Updated / })).toBeVisible();
  const before = asked.length;
  temperature = 22.2;
  await sheet.getByRole("button", { name: "Refresh the weather" }).click();
  await expect(sheet).toContainText("22° and raining in Manila");
  expect(asked).toHaveLength(before + 1);
  // A failed refresh keeps what's shown and says so.
  down = true;
  await sheet.getByRole("button", { name: "Refresh the weather" }).click();
  await expect(sheet.getByRole("status").filter({ hasText: "Couldn't refresh. Try again" })).toBeVisible();
  await expect(sheet).toContainText("22° and raining in Manila");
  down = false;
  // The city is changed from there.
  await sheet.getByRole("button", { name: /Change city/ }).click();
  await expect(page.getByRole("list", { name: "Your cities" }).getByRole("button").first()).toContainText("Manila");
  await page.getByRole("button", { name: /No city/ }).click();
  await expect(sky).toHaveAttribute("data-sky", "unknown");

  // Unreachable: the hour alone, and no word of it.
  down = true;
  await page.evaluate(() =>
    localStorage.setItem("home:cities", JSON.stringify({ current: { id: 2, name: "Cebu", region: "", latitude: 10.3, longitude: 123.9 }, recent: [] })),
  );
  await page.reload();
  await expect(page.getByRole("button", { name: "Today's sky", exact: true })).toBeVisible();
  await expect(sky).toHaveAttribute("data-sky", "unknown");
  await expect(sky).not.toContainText(/weather/i);
});

test("the day line follows the sun by day and the moon by night (coregateway#226)", async ({ page }) => {
  const manila = { id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6042, longitude: 120.9822 };
  await page.addInitScript((city) => localStorage.setItem("home:cities", JSON.stringify({ current: city, recent: [city] })), manila);
  await page.route("https://api.open-meteo.com/**", (route) => route.fulfill({ json: { current: { temperature_2m: 27, weather_code: 0 } } }));
  await login(page);
  const line = page.getByTestId("day-line");

  // Noon in Manila: sunrise to sunset, the sun near the top of its arc.
  await page.clock.setFixedTime(new Date("2026-12-20T12:00:00+08:00"));
  await page.goto("/dashboard");
  await expect(line).toContainText(/Sunrise 6:\d\d AM, sunset 5:\d\d PM\. Sunset in 5h/);
  await expect(line.getByTestId("day-line-sun")).toBeVisible();
  await expect(line.getByTestId("day-line-moon")).toHaveCount(0);

  // Midnight: the night, from the last sunset to the next sunrise, and the
  // moon in its phase partway along it.
  await page.clock.setFixedTime(new Date("2026-12-21T00:00:00+08:00"));
  await page.reload();
  await expect(line).toContainText(/Sunset 5:\d\d PM, sunrise 6:\d\d AM\. Sunrise in 6h \d+m · (Waxing|Full|Waning|New|First|Last)/);
  const moon = line.getByTestId("day-line-moon");
  await expect(moon).toBeVisible();
  await expect(line.getByTestId("day-line-sun")).toHaveCount(0);
  // Midnight is about half-way through Manila's night.
  await expect
    .poll(async () => {
      const [m, track] = [await moon.boundingBox(), await line.getByTestId("day-line-track").boundingBox()];
      return Math.round(((m!.x + m!.width / 2 - track!.x) / track!.width) * 10) / 10;
    })
    .toBeCloseTo(0.5, 1);
});

test("the moon is red and lit from below as it rises, as it was over Manila (coregateway#301)", async ({ page }) => {
  const manila = { id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6042, longitude: 120.9822 };
  await page.addInitScript((city) => localStorage.setItem("home:cities", JSON.stringify({ current: city, recent: [city] })), manila);
  await page.route("https://api.open-meteo.com/**", (route) => route.fulfill({ json: { current: { temperature_2m: 25, weather_code: 0 } } }));
  await login(page);
  const moons = page.locator('[data-touch="moon"]');
  // Red is far more red than blue; pale is nearly even.
  const warmth = (i: number) =>
    moons.nth(i).evaluate((el) => {
      const c = document.createElement("canvas").getContext("2d")!;
      c.fillStyle = getComputedStyle(el).fill;
      c.fillRect(0, 0, 1, 1);
      const [r, , b] = c.getImageData(0, 0, 1, 1).data;
      return r - b;
    });

  await page.clock.setFixedTime(new Date("2027-01-01T01:30:00+08:00"));
  await page.goto("/dashboard?sky=hills");
  await expect(moons.first()).toHaveAttribute("data-facing", /^1(7\d|8\d)$/);
  expect(await warmth(0)).toBeGreaterThan(90);
  await page.getByRole("button", { name: "Today's sky" }).click();
  const card = page.getByRole("dialog").getByRole("region", { name: "The moon" });
  await expect(card).toContainText("Low and red in the east, lit from below. It turns pale as it climbs, by about 3:00 AM.");
  // Home's sky, now, and the card all draw the same moon.
  await expect(moons).toHaveCount(3);
  for (const i of [1, 2]) {
    await expect(moons.nth(i)).toHaveAttribute("data-facing", (await moons.first().getAttribute("data-facing"))!);
    expect(await warmth(i)).toBeGreaterThan(90);
  }

  await page.clock.setFixedTime(new Date("2027-01-01T03:30:00+08:00"));
  await page.goto("/dashboard?sky=hills");
  await expect(moons.first()).toBeVisible();
  expect(await warmth(0)).toBeLessThan(40);
});

test("eclipses show on the sun or moon where they are seen, and as a small note elsewhere (coregateway#302)", async ({ page }) => {
  test.slow();
  const manila = { id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6042, longitude: 120.9822 };
  const luxor = { id: 2, name: "Luxor", region: "Egypt", latitude: 25.7, longitude: 32.6 };
  await page.route("https://api.open-meteo.com/**", (route) => route.fulfill({ json: { current: { temperature_2m: 25, weather_code: 0 } } }));
  await login(page);
  const sky = page.getByTestId("home-sky");
  const note = page.getByTestId("eclipse-note");
  const open = async (city: typeof manila, at: string) => {
    await page.evaluate((c) => localStorage.setItem("home:cities", JSON.stringify({ current: c, recent: [c] })), city);
    await page.clock.setFixedTime(new Date(at));
    await page.goto("/dashboard?sky=hills");
  };

  // Total over Egypt, when the sun is down in Manila.
  await open(manila, "2027-08-02T10:05:00Z");
  await expect(note).toHaveText("Solar eclipse now, total over Luxor");
  await expect(sky.locator("[data-eclipse]")).toHaveCount(0);
  // It is small, and a tap goes through it.
  expect((await note.boundingBox())!.height).toBeLessThan(32);
  await page.getByRole("button", { name: "Today's sky" }).click();
  const list = page.getByRole("dialog").getByRole("list", { name: "Eclipses and meteors" });
  await expect(list.getByRole("listitem")).toHaveText([/^Solar eclipse now, total over Luxor\.$/, /^Meteors, \d+ Aug: Perseids, up to \d+ an hour from Manila, best about .+ AM$/, /^Lunar eclipse, 12 Jan 2028: 3% covered from .+, not seen from Manila$/]);

  // From Luxor itself, before and in totality.
  await open(luxor, "2027-08-02T09:30:00Z");
  await expect(note).toHaveText(/^Solar eclipse here now: \d\d% covered, until /);
  await expect(sky.locator('[data-eclipse="partial"]')).toHaveCount(1);
  await open(luxor, "2027-08-02T10:05:00Z");
  await expect(note).toHaveText(/^Solar eclipse here now: total, until /);
  await expect(sky.locator('[data-eclipse="total"]')).toHaveCount(1);

  // The moon in the earth's shadow over Manila, on New Year's night.
  await open(manila, "2028-12-31T16:52:00Z");
  await expect(note).toHaveText(/^Lunar eclipse here now: total, until 2:3\d AM$/);
  await expect(sky.locator('[data-touch="moon"] [data-eclipse="total"]')).toHaveCount(1);
  // The wide shadow doesn't make the moon any bigger to a tap.
  expect((await sky.locator('[data-touch="moon"]').boundingBox())!.width).toBeLessThan(60);
  // The note never covers it, on a phone either.
  await page.setViewportSize({ width: 390, height: 844 });
  await expect
    .poll(async () => (await sky.locator('[data-touch="moon"]').boundingBox())!.y - (await note.boundingBox())!.y - (await note.boundingBox())!.height)
    .toBeGreaterThan(0);

  // Any other day has no note.
  await open(manila, "2027-01-01T01:30:00+08:00");
  await page.waitForTimeout(1500);
  await expect(note).toHaveCount(0);
});

test("a meteor shower has a note on its best night, and shooting stars once it is up (coregateway#303)", async ({ page }) => {
  const manila = { id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6042, longitude: 120.9822 };
  await page.addInitScript((city) => localStorage.setItem("home:cities", JSON.stringify({ current: city, recent: [city] })), manila);
  await page.route("https://api.open-meteo.com/**", (route) => route.fulfill({ json: { current: { temperature_2m: 25, weather_code: 0 } } }));
  await login(page);
  const note = page.getByTestId("meteor-note");
  const meteors = page.getByTestId("meteor");

  await page.setViewportSize({ width: 360, height: 800 });
  await page.clock.setFixedTime(new Date("2027-01-03T20:00:00+08:00"));
  await page.goto("/dashboard?sky=hills");
  await expect(note).toHaveText(/^Quadrantid meteors tonight, best about .+ AM$/);
  expect((await note.boundingBox())!.height).toBeLessThan(32);
  await expect(meteors).toHaveCount(0);
  await page.getByRole("button", { name: "Today's sky" }).click();
  await expect(page.getByRole("list", { name: "Eclipses and meteors" }).getByRole("listitem").first()).toHaveText(/^Quadrantid meteors tonight: up to \d+ an hour, .+ City lights hide most\.$/);

  await page.clock.setFixedTime(new Date("2027-01-04T04:00:00+08:00"));
  await page.goto("/dashboard?sky=hills");
  await expect(meteors.first()).toBeAttached();

  await page.clock.setFixedTime(new Date("2027-01-04T12:30:00+08:00"));
  await page.goto("/dashboard?sky=hills");
  await expect(page.getByTestId("day-line")).toBeVisible();
  await expect(note).toHaveCount(0);
});

// Every scene in Home's sky, by kind, so no one test opens Home too often.
const KINDS = [["wilds", WILDS], ["villages", VILLAGES], ["stories", [...ROOMS, ...OUTINGS]]] as const;

for (const [kind, lands] of KINDS) test(`a wide screen spreads the five lights out, over a day line from edge to edge: ${kind}`, async ({ page }) => {
  // It opens Home up to sixteen times.
  test.slow();
  const manila = { id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6042, longitude: 120.9822 };
  await page.addInitScript((city) => localStorage.setItem("home:cities", JSON.stringify({ current: city, recent: [city] })), manila);
  await page.route("https://api.open-meteo.com/**", (route) => route.fulfill({ json: { current: { temperature_2m: 27, weather_code: 0 } } }));
  await login(page);
  const sky = page.getByTestId("home-sky");
  const line = page.getByTestId("day-line");
  const middle = async (what: import("@playwright/test").Locator) => {
    const b = (await what.boundingBox())!;
    return b.x + b.width / 2;
  };
  await page.clock.setFixedTime(new Date("2027-01-14T11:00:00+08:00"));

  // Every land at the narrowest, where it is tightest.
  for (const [width, land] of [...lands.map((l) => [1024, l] as const), [1440, lands[3]] as const, [1920, lands[8]] as const]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`/dashboard?sky=${land}`);
    await expect(sky).toHaveAttribute("data-land", land);
    await expect(line.getByTestId("day-line-hour").first()).toBeVisible();
    const box = (await sky.boundingBox())!;
    const houses = await sky.locator("[data-house]").evaluateAll((all) => all.map((h) => h.getBoundingClientRect().x));
    expect(houses).toHaveLength(5);
    expect(Math.max(...houses) - Math.min(...houses)).toBeGreaterThan(box.width * 0.25);
    // Clear of the words.
    const words = (await sky.getByRole("heading", { level: 1 }).boundingBox())!;
    expect(Math.min(...houses)).toBeGreaterThan(words.x + words.width);
    // The line takes the width, and its sun is right under the one in the sky.
    expect((await line.getByTestId("day-line-track").boundingBox())!.width).toBeGreaterThan(box.width - 290);
    await expect.poll(async () => Math.abs((await middle(line.getByTestId("day-line-sun"))) - (await middle(sky.locator('[data-touch="sun"]'))))).toBeLessThan(4);
  }

  // It opens Today's sky, with no glow under the mouse.
  const row = page.getByRole("button", { name: "Today's sky", exact: true });
  await row.hover();
  await expect(row).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await row.click();
  await expect(page.getByRole("dialog", { name: "Today's sky" })).toBeVisible();
});

for (const [kind, lands] of KINDS) test(`a phone's sky has the whole landscape, over the greeting: ${kind}`, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  // Two lines of greeting, the tallest there is, in each land.
  await page.clock.setFixedTime(new Date("2027-01-13T20:00:00+08:00"));
  for (const land of lands) {
    await page.goto(`/dashboard?sky=${land}`);
    const sky = page.getByTestId("home-sky");
    await expect(sky.locator("[data-house]")).toHaveCount(5);
    const words = await sky.getByRole("heading", { level: 1 }).evaluate((h1) => {
      h1.textContent = "A clear night to wind down";
      return h1.getBoundingClientRect().top;
    });
    const feet = await sky.locator('[data-touch="house"]').evaluateAll((all) => all.map((v) => v.getBoundingClientRect().bottom));
    expect(Math.max(...feet), land).toBeLessThanOrEqual(words + 1);
  }
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Today's sky fits a phone, the sun over the moon, and a finger reads the hours (coregateway#254)", async ({ page }) => {
    const manila = { id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6042, longitude: 120.9822 };
    await page.addInitScript((city) => localStorage.setItem("home:cities", JSON.stringify({ current: city, recent: [city] })), manila);
    const noon = new Date("2026-12-20T12:00:00+08:00").getTime();
    const each = <T,>(of: (i: number) => T) => Array.from({ length: 13 }, (_, i) => of(i));
    await page.route("https://api.open-meteo.com/**", (route) =>
      route.fulfill({
        json: {
          current: { temperature_2m: 31, weather_code: 0, apparent_temperature: 35.4, relative_humidity_2m: 64, wind_speed_10m: 12 },
          hourly: { time: each((i) => noon / 1000 + i * 3600), temperature_2m: each((i) => 31 - i * 0.5), precipitation_probability: each(() => 5), weather_code: each(() => 0) },
        },
      }),
    );
    await login(page);
    await page.clock.setFixedTime(new Date(noon));
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/dashboard");
      await page.getByRole("button", { name: "Today's sky", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: "Today's sky" });
      const now = sheet.getByRole("region", { name: "Now" });
      await expect(now).toContainText("Feels like 35°");
      await expect(now.getByRole("listitem", { name: "Humidity 64%" })).toBeVisible();
      await expect(sheet).toContainText("Rain unlikely");
      await page.waitForTimeout(600);
      const [sun, moon] = [(await sheet.getByRole("region", { name: "The sun" }).boundingBox())!, (await sheet.getByRole("region", { name: "The moon" }).boundingBox())!];
      expect(moon.y).toBeGreaterThan(sun.y + sun.height);
      expect(moon.x + moon.width).toBeLessThanOrEqual(width);
      expect(await sheet.evaluate((el) => [el, ...el.querySelectorAll("section")].filter((s) => s.scrollWidth > s.clientWidth + 1).length)).toBe(0);
      // At noon the sun is over the horizon, near the middle.
      const at = (await sheet.getByTestId("sun-now").boundingBox())!;
      expect(Math.abs(at.x + at.width / 2 - (sun.x + sun.width / 2))).toBeLessThan(20);
      const plot = (await sheet.getByTestId("hour-curve").boundingBox())!;
      await page.touchscreen.tap(plot.x + plot.width / 2, plot.y + 70);
      await expect(sheet.getByTestId("hour-read")).toHaveText("6 PM28°5%");
    }
  });
});

test("every greeting fits two lines on a small phone, clear of the village", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await login(page);
  await page.goto("/dashboard");
  const sky = page.getByTestId("home-sky");
  await expect(sky.getByRole("heading", { level: 1 })).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  const tooBig = await sky.evaluate((el, lines) => {
    const h1 = el.querySelector("h1")!;
    const houses = [...el.querySelectorAll("[data-house]")].map((h) => h.getBoundingClientRect().bottom);
    return lines.filter((line) => {
      h1.textContent = line;
      const rows = h1.getBoundingClientRect().height / parseFloat(getComputedStyle(h1).lineHeight);
      return rows > 2.1 || h1.getBoundingClientRect().top < Math.max(...houses);
    });
  }, allGreetings());
  expect(tooBig).toEqual([]);
});

test("Core reminds you has a page: add, change, remove and undo, with today's line kept", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard");
  const home = page.locator("figure", { hasText: "Core reminds you" }).locator("blockquote");
  const line = (await home.textContent())!;
  await page.getByRole("link", { name: "Add a reminder line" }).click();
  const field = page.getByLabel("Add your own");
  await expect(field).toBeFocused();
  await field.fill("Drink water.\nStretch.");
  await field.press("Enter");
  await expect(field).toHaveValue("");
  const yours = page.getByRole("region", { name: "Yours", exact: true });
  await expect(yours.getByRole("listitem")).toHaveCount(6);
  await expect(page.getByTestId("todays-line")).toHaveText(line);

  // A tap changes a line in place.
  await yours.getByRole("button", { name: "Edit: Stretch." }).click();
  await yours.getByRole("textbox").fill("Stretch every hour.");
  await yours.getByRole("textbox").press("Enter");
  await expect(yours.getByText("Stretch every hour.")).toBeVisible();

  await yours.getByRole("button", { name: "Remove: Drink water." }).click();
  await expect(yours.getByText("Drink water.")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(yours.getByText("Drink water.")).toBeVisible();

  // One topic at a time, or without the built-in ones.
  await page.getByRole("button", { name: /^Telling the story/ }).click();
  await expect(yours).toHaveCount(0);
  await page.getByRole("button", { name: /^All/ }).click();
  await page.getByRole("switch", { name: "Built-in lines" }).click();
  await expect(page.getByRole("region", { name: "Telling the story" })).toHaveCount(0);
  await expect(yours).toBeVisible();

  // Kept over a reload, with nothing left over the edge at any width.
  for (const width of [360, 820, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.reload();
    await expect(yours.getByText("Stretch every hour.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
  }
});

test("refresh shows another reminder, and it stays for the day", async ({ page }) => {
  await login(page);
  await page.goto("/dashboard");
  const line = page.locator("figure", { hasText: "Core reminds you" }).locator("blockquote");
  const seen = [(await line.textContent())!];
  for (let i = 0; i < 6; i++) {
    await page.getByRole("button", { name: "Show another reminder" }).click();
    await expect(line).not.toHaveText(seen.at(-1)!);
    seen.push((await line.textContent())!);
  }
  expect(new Set(seen).size).toBe(7);
  await page.reload();
  await expect(line).toHaveText(seen.at(-1)!);
  // The page has the same one, and its own refresh.
  await page.getByRole("link", { name: "All reminder lines" }).click();
  await expect(page.getByTestId("todays-line")).toHaveText(seen.at(-1)!);
  await page.getByRole("button", { name: "Show another reminder" }).click();
  await expect(page.getByTestId("todays-line")).not.toHaveText(seen.at(-1)!);
});

test("with no lines at all, Home still offers to add one", async ({ page }) => {
  await login(page);
  await page.evaluate(() => {
    localStorage.setItem("home:quotes", "");
    localStorage.setItem("home:techniques-off", "1");
  });
  await page.goto("/dashboard");
  await page.getByRole("link", { name: "Add a reminder line" }).click();
  await page.getByLabel("Add your own").fill("Drink water.");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await page.goto("/dashboard");
  await expect(page.getByText("Drink water.")).toBeVisible();
});

// Home's sky on a given day and hour (coregateway#246, #248), whatever now is.
const visitOn = async (page: Page, date: string, hour = "12:00", scene = "") => {
  await page.addInitScript((day) => {
    const Real = Date;
    const ahead = Real.parse(day) - Real.now();
    window.Date = class extends Real {
      constructor(...given: unknown[]) {
        super(...((given.length > 0 ? given : [Real.now() + ahead]) as [number]));
      }
      static now = () => Real.now() + ahead;
    } as DateConstructor;
  }, `${date}T${hour}:00`);
  await page.goto(`/dashboard${scene && `?sky=${scene}`}`);
};
const inked = (page: Page) =>
  page.getByTestId("sky-play").evaluate((el) => {
    const c = el as HTMLCanvasElement;
    return c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data.some((v) => v > 0);
  });

test("the sky answers a tap, and rests when nothing moves", async ({ page }) => {
  await login(page);
  await visitOn(page, "2027-03-09", "22:00", "hills-2");
  const sky = page.getByTestId("home-sky");
  const play = page.getByTestId("sky-play");
  await expect(sky).toHaveAttribute("data-time", "night");
  expect(await inked(page)).toBe(false);
  const box = (await sky.boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + 40);
  await expect(play).toHaveAttribute("data-did", "meteor");
  await expect.poll(() => inked(page)).toBe(true);
  // It is wiped clean once the last spark is out.
  await expect.poll(() => inked(page)).toBe(false);

  // A house turns its light on and off again.
  const house = sky.locator('[data-touch="house"]').nth(2);
  await expect(house).toHaveAttribute("data-on", "false");
  const at = (await house.boundingBox())!;
  const tap = () => page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await tap();
  await expect(house).toHaveAttribute("data-on", "true");
  await tap();
  await expect(house).toHaveAttribute("data-on", "false");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("a room stands before the weather and what a tap sets off, and its cat answers", async ({ page }) => {
  await login(page);
  await visitOn(page, "2027-03-09", "11:00", "sill-3");
  const sky = page.getByTestId("home-sky");
  const play = page.getByTestId("sky-play");
  const order = await sky.evaluate((el) => [...el.querySelectorAll(":scope > svg, :scope > canvas")].map((c) => Number(getComputedStyle(c).zIndex)));
  expect(order).toEqual([-10, -5, -7]);
  const at = (await sky.locator('[data-touch="cat"]').first().boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 3);
  await expect(play).toHaveAttribute("data-did", "cat");
});

test("each opening of Home has a new scene, and it holds while Home is open", async ({ page }) => {
  await login(page);
  const sky = page.getByTestId("home-sky");
  const lands: string[] = [];
  for (let i = 0; i < 5; i++) {
    await page.goto("/dashboard");
    await expect(sky).toBeVisible();
    lands.push((await sky.getAttribute("data-land"))!);
  }
  expect(new Set(lands).size).toBe(5);
  const seed = await sky.getAttribute("data-seed");
  await sky.click({ position: { x: 30, y: 200 } });
  await expect(sky).toHaveAttribute("data-seed", seed!);
});

test("a tap on the moon or the sun takes it to Today's sky", async ({ page }) => {
  const manila = { id: 1, name: "Manila", region: "Metro Manila, Philippines", latitude: 14.6042, longitude: 120.9822 };
  await page.addInitScript((city) => localStorage.setItem("home:cities", JSON.stringify({ current: city, recent: [city] })), manila);
  await page.route("https://api.open-meteo.com/**", (route) => route.fulfill({ json: { current: { temperature_2m: 28, weather_code: 0, apparent_temperature: 31 } } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  const sheet = page.getByRole("dialog", { name: "Today's sky" });
  const flight = page.getByTestId("orb-flight");
  const top = async (name: string) => (await sheet.getByRole("region", { name }).boundingBox())!.y;
  const tap = async (what: string) => {
    const at = (await page.locator(`.sky [data-touch="${what}"]`).boundingBox())!;
    await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  };

  for (const [what, hour, card, other] of [["moon", "21:00", "The moon", "The sun"], ["sun", "11:00", "The sun", "The moon"]] as const) {
    await page.clock.setFixedTime(new Date(`2027-03-26T${hour}:00+08:00`));
    await page.goto("/dashboard?sky=sea-1");
    // The sun and moon glide to their place once.
    await page.waitForTimeout(300);
    await tap(what);
    await expect(flight).toHaveCount(1);
    await expect(sheet.getByRole("region", { name: "Now" })).toContainText("Feels like 31°");
    // It lands, and what it landed on takes over.
    await expect(flight).toHaveCount(0);
    await expect(sheet.locator(`[data-orb="${what}"]`).first()).toHaveCSS("opacity", "1");
    expect(await top("Now")).toBeLessThan(await top(card));
    expect(await top(card)).toBeLessThan(await top(other));
    await page.keyboard.press("Escape");
    await expect(sheet).toHaveCount(0);
    await expect(page.locator(".sky-away")).toHaveCSS("opacity", "1");
  }

  // With reduced motion it opens without the flight.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(page.locator('.sky [data-touch="sun"]')).toBeVisible();
  await tap("sun");
  await expect(sheet).toBeVisible();
  await expect(flight).toHaveCount(0);
});

test("Christmas brings snow and lights to the sky, and Settings can switch them off", async ({ page }) => {
  await login(page);
  await visitOn(page, "2027-12-25");
  const sky = page.getByTestId("home-sky");
  const play = page.getByTestId("sky-play");
  await expect(sky.getByRole("heading", { level: 1 })).toHaveText("Merry Christmas");
  await expect.poll(() => inked(page)).toBe(true);

  // A tap on the lights moves the colours along.
  const lights = sky.getByRole("button", { name: "Christmas lights" });
  const first = lights.locator("circle").first();
  const colour = await first.getAttribute("fill");
  await lights.click();
  await expect(first).not.toHaveAttribute("fill", colour!);
  await expect(play).not.toHaveAttribute("data-did");
  // A stir with the mouse held down is not a tap; a tap adds snow.
  const box = (await sky.boundingBox())!;
  await page.mouse.move(box.x + 60, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + 260, box.y + 130, { steps: 6 });
  await page.mouse.up();
  await expect(play).not.toHaveAttribute("data-did");
  await page.mouse.click(box.x + 60, box.y + 120);
  await expect(play).toHaveAttribute("data-did", /flurry/);

  await page.goto("/dashboard/settings#home");
  const effects = page.getByRole("switch", { name: "Holiday effects" });
  await expect(effects).toBeChecked();
  await effects.click();
  await page.goto("/dashboard");
  await expect(sky.getByRole("heading", { level: 1 })).not.toHaveText("Merry Christmas");
  await expect(play).not.toHaveAttribute("data-effect");
  await expect(lights).toHaveCount(0);
});

test("New Year pops a firework at a tap, and none with reduced motion", async ({ page }) => {
  await login(page);
  await visitOn(page, "2028-01-01");
  const sky = page.getByTestId("home-sky");
  await expect(sky.getByRole("heading", { level: 1 })).toHaveText("Happy New Year");
  const box = (await sky.boundingBox())!;
  await page.mouse.click(box.x + 80, box.y + 90);
  await expect(page.getByTestId("sky-play")).toHaveAttribute("data-did", /firework/);
  await expect.poll(() => inked(page)).toBe(true);

  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await expect(sky.getByRole("heading", { level: 1 })).toHaveText("Happy New Year");
  await page.mouse.click(box.x + 80, box.y + 90);
  await page.waitForTimeout(300);
  expect(await inked(page)).toBe(false);
  // The houses still answer.
  const house = sky.locator('[data-touch="house"]').first();
  const at = (await house.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(house).toHaveAttribute("data-on", "true");
});

test("a birthday set in Settings brings a cake to blow out", async ({ page }) => {
  await login(page);
  await visitOn(page, "2027-05-17");
  await page.goto("/dashboard/settings#home");
  await page.getByLabel("Month").selectOption("May");
  await page.getByLabel("Day", { exact: true }).selectOption("31");
  // June has no 31st.
  await page.getByLabel("Month").selectOption("June");
  await expect(page.getByLabel("Day", { exact: true })).toHaveValue("30");
  await page.getByLabel("Month").selectOption("May");
  await page.getByLabel("Day", { exact: true }).selectOption("17");
  await page.goto("/dashboard");
  const sky = page.getByTestId("home-sky");
  await expect(sky.getByRole("heading", { level: 1 })).toHaveText("Happy birthday");
  await expect(sky.getByRole("button", { name: "Bunting" })).toBeVisible();
  const cake = sky.locator('[data-touch="cake"]');
  await expect(cake).toHaveAttribute("data-on", "true");
  const at = (await cake.boundingBox())!;
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
  await expect(cake).toHaveAttribute("data-on", "false");
});
