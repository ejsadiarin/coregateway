import { expect, login, test } from "./fixtures";

// Saving a link as a page (coregateway#287), against the real coreban. It
// reads nothing from the internet here: how each site is read is coreban's
// own tests.

test("a link Core can't read is saved with the pasted text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto("/dashboard/feed/pages");
  await page.getByRole("button", { name: "Save a link" }).click();
  const dialog = page.getByRole("dialog", { name: "Save a link" });
  const save = dialog.getByRole("button", { name: "Save as a page" });
  await dialog.getByLabel("Link").fill("not a link");
  await save.click();
  await expect(dialog.getByRole("alert")).toContainText("full web link");

  // An address inside the homelab is never read.
  await dialog.getByLabel("Link").fill("Look: https://127.0.0.1/post");
  await save.click();
  await expect(dialog.getByRole("status")).toContainText("private network");
  await expect(save).toBeDisabled();
  await dialog.getByLabel("Text").fill("How lamps work\n\nThe wick **draws** the oil.");
  await page.screenshot({ path: "test-results/save-link.png" });
  await save.click();
  await expect(page).toHaveURL(/\/dashboard\/feed\/pages\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { name: "How lamps work" })).toBeVisible();
  await expect(page.getByText("Original")).toBeVisible();
  await expect(page.getByText("The wick draws the oil.")).toBeVisible();
  await page.screenshot({ path: "test-results/save-link-page.png" });
});

test("a Reddit link asks for the text at once, and a saved page says what it lacks", async ({ page }) => {
  await login(page);
  let sent: { id: string; url: string; text?: string } | undefined;
  await page.route("**/api/coreban/links/save", async (route) => {
    sent = route.request().postDataJSON();
    const made = await page.request.post(route.request().url(), { data: { id: sent!.id, url: "https://127.0.0.1/x", text: "Generics\n\nbody" } });
    await route.fulfill({ status: 201, json: { ...(await made.json()), missing_images: 2 } });
  });
  await page.goto("/dashboard/feed/pages?save");
  const dialog = page.getByRole("dialog", { name: "Save a link" });
  await dialog.getByLabel("Link").fill("https://www.reddit.com/r/golang/comments/abc123/generics/");
  await expect(dialog.getByRole("status")).toContainText("Reddit only gives");
  await dialog.getByRole("button", { name: "Save as a page" }).click();
  await expect(page.getByText("2 images couldn't be copied, so the page links them")).toBeVisible();
  expect(sent).toMatchObject({ url: "https://www.reddit.com/r/golang/comments/abc123/generics/" });
  expect(sent!.text).toBeUndefined();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
