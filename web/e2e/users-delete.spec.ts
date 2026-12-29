import type { Browser } from "@playwright/test";
import { API_URL as api, expect, holdToConfirm, login, test } from "./fixtures";

// Deleting a user waits a week, during which they are signed out and can be
// kept (coregateway#279, ADR-0011). What the eraser does when the week is
// over has Go tests: internal/user/erase_integration_test.go.

const password = "short-lived-user-1";

// signIn signs in as someone else, in a browser of their own.
async function signIn(browser: Browser, email: string) {
  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Access System" }).click();
  return page;
}

test("a deleted user is signed out at once, and Keep lets them back in", async ({ page, browser }) => {
  await login(page);
  const email = `gone-${Date.now().toString(36)}@e2e.local`;
  const made = await page.request.post(`${api}/api/users`, { data: { email, password, role: "user" } });
  expect(made.status()).toBe(201);
  const theirs = await signIn(browser, email);
  await theirs.waitForURL("**/dashboard");

  await page.goto("/dashboard/admin/users");
  const row = page.getByRole("row", { name: new RegExp(email) });
  // An admin can't be deleted, the one signed in least of all.
  await expect(page.getByRole("button", { name: "Delete admin@e2e.local" })).toBeDisabled();

  await row.getByRole("button", { name: `Delete ${email}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("In 7 days everything of theirs is deleted for good");
  await holdToConfirm(page, dialog.getByRole("button", { name: "Hold to delete" }));
  await expect(dialog).toHaveCount(0);
  await expect(row.getByRole("status")).toContainText(/^Signed out\. Everything of theirs is deleted on /);

  expect((await theirs.request.get(`${api}/api/auth/me`)).status()).toBe(401);
  const refused = await signIn(browser, email);
  await expect(refused.getByText("This account is being deleted. If that's a mistake, ask an admin to keep it.")).toBeVisible();

  await row.getByRole("button", { name: `Keep ${email}` }).click();
  await expect(row.getByRole("status")).toHaveCount(0);
  await expect(row.getByRole("button", { name: `Delete ${email}` })).toBeEnabled();
  const back = await signIn(browser, email);
  await back.waitForURL("**/dashboard");

  await page.request.delete(`${api}/api/users/${((await made.json()) as { id: string }).id}`);
  await Promise.all([theirs, refused, back].map((p) => p.context().close()));
});

test("signing in with a wrong password says so", async ({ browser }) => {
  const page = await signIn(browser, "admin@e2e.local");
  await expect(page.getByText("Invalid email or password")).toBeVisible();
  await page.context().close();
});
