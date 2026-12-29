import { expect, login, test } from "./fixtures";

// Calendar feeds (coreban#59): Google calendars read in by their secret
// iCal address and shown on Kanban → Calendar. The e2e stack can't reach
// Google, so adding one is checked against the real coreban (which refuses
// private addresses), and the Calendar's events are served by the test.

test.beforeEach(async ({ page }) => {
  await login(page);
});

test("a calendar is added in Settings, says why it can't be read, and is removed", async ({ page }) => {
  await page.goto("/dashboard/settings#calendars");
  const section = page.locator("section#calendars");
  await section.getByRole("button", { name: "Add a calendar" }).click();

  const form = section.getByRole("form", { name: "Add a calendar" });
  await form.getByLabel("Secret address in iCal format").fill("https://127.0.0.1/calendar/ical/me%40gmail.com/private-s3cret/basic.ics");
  await form.getByLabel("Name").fill("E2E private");
  await form.getByRole("radio", { name: "Teal" }).click();
  await form.getByRole("button", { name: "Add calendar" }).click();
  await expect(form).toBeHidden();

  const list = section.getByRole("list", { name: "Your calendars" });
  const row = list.getByRole("listitem").filter({ hasText: "E2E private" });
  await expect(row).toContainText("private network");
  // The secret never comes back; only what names the calendar.
  await expect(row).toContainText("127.0.0.1");
  await expect(page.getByText("s3cret")).toHaveCount(0);

  // Hidden and shown again.
  const show = row.getByRole("switch", { name: "Show E2E private on the calendar" });
  await expect(show).toHaveAttribute("aria-checked", "true");
  await show.click();
  await expect(show).toHaveAttribute("aria-checked", "false");

  // Renamed through Edit, keeping its address.
  await row.getByRole("button", { name: "Edit E2E private" }).click();
  const edit = section.getByRole("form", { name: "Edit E2E private" });
  await expect(edit).toContainText("Now reading 127.0.0.1");
  await edit.getByLabel("Name").fill("E2E renamed");
  await edit.getByRole("button", { name: "Save" }).click();
  const renamed = list.getByRole("listitem").filter({ hasText: "E2E renamed" });
  await expect(renamed).toBeVisible();

  await renamed.getByRole("button", { name: "Remove E2E renamed" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
  await expect(section.getByText("E2E renamed")).toHaveCount(0);
});

// overflow is how far anything inside el runs past its right edge.
const overflow = (el: Element) => {
  const right = el.getBoundingClientRect().right;
  return Math.max(0, ...[...el.querySelectorAll("*")].map((c) => c.getBoundingClientRect().right - right));
};

test("the Calendar shows the shown calendars' events on their days", async ({ page }) => {
  const today = await page.evaluate(() => new Date().toLocaleDateString("en-CA"));
  const feed = {
    id: "11111111-1111-4111-8111-111111111111",
    name: "Work (Google)",
    color: "blue",
    shown: true,
    address_hint: "calendar.google.com · me@work.example",
    last_synced_at: new Date().toISOString(),
    last_error: null,
    events: 2,
  };
  await page.route("**/api/coreban/calendars", (route) =>
    route.fulfill({ contentType: "application/json", body: JSON.stringify([feed]) }),
  );
  await page.route("**/api/coreban/calendars/events*", (route) =>
    route.fulfill({
      contentType: "application/json",
      body: JSON.stringify([
        {
          feed_id: feed.id,
          uid: "standup",
          title: "Team standup",
          location: "Room 4",
          description:
            "Hi all,<br>Agenda: <a href=\"https://docs.example/agenda\">the doc</a><br>" +
            "-".repeat(160) +
            "<br>Join: https://teams.microsoft.com/meet/" + "x".repeat(200),
          link: "https://meet.google.com/abc-defg-hij",
          all_day: false,
          start: `${today}T09:00:00+08:00`,
          end: `${today}T09:30:00+08:00`,
        },
        { feed_id: feed.id, uid: "trip", title: "Offsite", location: "", description: "", all_day: true, start: today, end: today },
      ]),
    }),
  );

  await page.goto("/dashboard/kanban/calendar");
  const main = page.getByRole("main");
  const days = main.getByRole("group", { name: /^Days of / });
  await expect(days.getByRole("button", { pressed: true })).toHaveAccessibleName(/2 events/);

  const events = main.getByRole("list", { name: /^Events / });
  await expect(events.getByRole("listitem")).toHaveCount(2);
  // All-day first, then by time, each naming its calendar.
  await expect(events.getByRole("listitem").first()).toContainText("Offsite");
  await expect(events.getByRole("listitem").first()).toContainText("All day");
  const standup = events.getByRole("listitem").nth(1);
  await expect(standup).toContainText("Team standup");
  await expect(standup).toContainText("9:00");
  await expect(standup).toContainText("Room 4");
  await expect(standup).toContainText("Work (Google)");

  // Tapped, it opens in full: when, where, a button to join and its
  // description with its links; Back closes it and stays on the Calendar.
  await standup.getByRole("button").click();
  const details = page.getByRole("dialog", { name: "Team standup" });
  // On a wide screen it's the side panel a card opens in.
  await page.waitForTimeout(600);
  const panel = (await details.boundingBox())!;
  const width = page.viewportSize()!.width;
  expect(Math.abs(panel.x + panel.width - width)).toBeLessThan(2);
  expect(panel.width).toBeGreaterThan(600);
  await expect(details).toContainText("9:00 AM – 9:30 AM");
  await expect(details).toContainText("Room 4");
  await expect(details.getByRole("link", { name: /Join on Google Meet/ })).toHaveAttribute(
    "href",
    "https://meet.google.com/abc-defg-hij",
  );
  await expect(details.getByRole("link", { name: "https://docs.example/agenda" })).toBeVisible();
  await expect(details).toContainText("Hi all,");
  // A long line or link wraps inside it rather than running off its side.
  expect(await details.evaluate(overflow)).toBeLessThanOrEqual(1);
  await page.goBack();
  await expect(details).toBeHidden();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/calendar$/);

  // On a phone it's the window a card opens in: in the middle, closed by its
  // ✕ or a tap outside.
  await page.setViewportSize({ width: 390, height: 844 });
  await standup.getByRole("button").click();
  await expect(details).toBeVisible();
  expect(await details.evaluate(overflow)).toBeLessThanOrEqual(1);
  const at = (await details.boundingBox())!;
  expect(Math.abs(at.y + at.height / 2 - 422)).toBeLessThan(2);
  await details.getByRole("button", { name: "Close" }).click();
  await expect(details).toBeHidden();
  await standup.getByRole("button").click();
  await expect(details).toBeVisible();
  await page.mouse.click(195, 830);
  await expect(details).toBeHidden();
  await expect(page).toHaveURL(/\/dashboard\/kanban\/calendar$/);
});
