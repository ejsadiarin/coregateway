import type { Page } from "@playwright/test";
import { expect, login, test } from "./fixtures";

// Which day weeks start on (coregateway#172): Sunday unless Monday is
// chosen in Settings → Appearance, on this device.

async function budgetWeek(page: Page) {
  // 10 Dec 2026 is a Thursday.
  const asked = page.waitForResponse((r) => r.url().includes("/period-budget?") && r.ok());
  await page.goto("/dashboard/budget?period=week&date=2026-12-10");
  const response = await asked;
  const body = (await response.json()) as { start_date: string; end_date: string };
  return { weekStart: new URL(response.url()).searchParams.get("week_start"), start_date: body.start_date, end_date: body.end_date };
}

// The x of a calendar's weekday heading, as the desktop shows it.
async function headingX(page: Page, day: string) {
  const box = await page.getByRole("main").getByText(day, { exact: true }).first().boundingBox();
  expect(box, `${day} heading`).not.toBeNull();
  return box!.x;
}

test("weeks start on Sunday, or on Monday once it's chosen", async ({ page }) => {
  await login(page);

  expect(await budgetWeek(page)).toEqual({ weekStart: "sunday", start_date: "2026-12-06", end_date: "2026-12-12" });
  await expect(page.getByText("6 Dec – 12 Dec 2026").first()).toBeVisible();
  await page.goto("/dashboard/kanban/calendar");
  expect(await headingX(page, "Sun")).toBeLessThan(await headingX(page, "Mon"));

  await page.goto("/dashboard/settings#appearance");
  const picker = page.getByRole("radiogroup", { name: "Week starts on" });
  await expect(picker.getByRole("radio", { name: "Sunday" })).toHaveAttribute("aria-checked", "true");
  await picker.getByRole("radio", { name: "Monday" }).click();
  await expect(picker.getByRole("radio", { name: "Monday" })).toHaveAttribute("aria-checked", "true");

  expect(await budgetWeek(page)).toEqual({ weekStart: "monday", start_date: "2026-12-07", end_date: "2026-12-13" });
  await expect(page.getByText("7 Dec – 13 Dec 2026").first()).toBeVisible();
  await page.goto("/dashboard/kanban/calendar");
  expect(await headingX(page, "Mon")).toBeLessThan(await headingX(page, "Sun"));
});
