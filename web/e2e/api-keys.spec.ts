import { API_URL, expect, holdToConfirm, login, test } from "./fixtures";

// Admin → API keys (coregateway#200): a key made on the page carries the
// scopes it shows, the gateway honours exactly those, and revoking it
// stops it at once.
test("an admin creates a read-only key, uses it, and revokes it", async ({ page, playwright }) => {
  await login(page);
  await page.getByRole("button", { name: "API keys" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "API keys" })).toBeVisible();

  const label = `e2e-read ${Date.now().toString(36)}`;
  await page.getByRole("button", { name: "New key" }).click();
  const dialog = page.getByRole("dialog", { name: "New API key" });
  await dialog.getByLabel("Label").fill(label);
  await dialog.getByRole("radiogroup", { name: "Kanban access" }).getByRole("radio", { name: "Read" }).click();
  await dialog.getByRole("radiogroup", { name: "Finance access" }).getByRole("radio", { name: "Write" }).click();
  // Write includes read: the preview shows both, as the gateway needs them.
  await expect(dialog.getByText("corefinance:read corefinance:write coreban:read")).toBeVisible();
  await dialog.getByRole("radiogroup", { name: "Finance access" }).getByRole("radio", { name: "None" }).click();
  await expect(dialog.getByText("coreban:read", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Create key" }).click();

  const shown = page.getByRole("dialog", { name: "Copy your key" });
  const key = (await shown.locator("code").textContent())!.trim();
  expect(key).toMatch(/^cgw_live_/);
  await shown.getByRole("button", { name: "Done" }).click();
  await expect(page.getByRole("main").getByText(label)).toBeVisible();

  // The key alone, with no session: it reads Kanban and nothing else.
  const bare = await playwright.request.newContext({ extraHTTPHeaders: { Authorization: `Bearer ${key}` } });
  expect((await bare.get(`${API_URL}/api/coreban/boards`)).status()).toBe(200);
  expect((await bare.post(`${API_URL}/api/coreban/boards`, { data: { name: "nope" } })).status()).toBe(403);
  expect((await bare.get(`${API_URL}/api/budget/expenses`)).status()).toBe(403);

  const row = page.getByRole("main").getByRole("listitem").filter({ hasText: label });
  await row.getByRole("button", { name: "Revoke" }).click();
  await holdToConfirm(page, page.getByRole("dialog", { name: "Revoke key" }).getByRole("button", { name: "Hold to revoke" }));
  await expect(page.getByRole("main").getByText(label)).toBeHidden();
  expect((await bare.get(`${API_URL}/api/coreban/boards`)).status()).toBe(401);
  await bare.dispose();
});

test("the gateway refuses a scope for a service it doesn't proxy", async ({ page }) => {
  await login(page);
  const res = await page.request.post(`${API_URL}/api/auth/keys`, {
    data: { label: "bogus", scopes: ["corereminder:read"] },
  });
  expect(res.status()).toBe(400);
  const catalog = await (await page.request.get(`${API_URL}/api/auth/keys/scopes`)).json();
  expect(catalog.services.map((s: { name: string }) => s.name).sort()).toEqual(["coreban", "coredraw", "corefinance"]);
});
