import type { Page } from "@playwright/test";
import { API_URL as api, expect, holdToConfirm, login, readMessages, test } from "./fixtures";

// Daily quests (coregateway#209) and what they open (coregateway#211). They
// share one account's list, so they run in order and start from none.
test.describe.configure({ mode: "serial" });
test.use({ viewport: { width: 390, height: 844 } });

type Quest = { id: string; title: string; recent: { date: string; progress: number }[] };
const all = async (page: Page): Promise<Quest[]> =>
  (await page.request.get(`${api}/api/coreban/quests?archived=include`)).json();

async function clean(page: Page) {
  for (const q of await all(page)) await page.request.delete(`${api}/api/coreban/quests/${q.id}`);
}

async function add(page: Page, more: object): Promise<string> {
  const res = await page.request.post(`${api}/api/coreban/quests`, {
    data: { title: "Move", area: "body", days: [1, 2, 3, 4, 5, 6, 7], ...more },
  });
  expect(res.ok()).toBe(true);
  return ((await res.json()) as Quest).id;
}

const quests = (page: Page) => page.getByRole("region", { name: "Daily quests" });
// On a phone Home has them as a tile, whose heading opens them all, where
// they are written and edited (coregateway#238).
const openAll = async (page: Page) => {
  await quests(page).getByRole("button", { name: /^Daily quests/ }).click();
  const all = page.getByRole("dialog", { name: "All quests" });
  await expect(all.getByRole("button", { name: "Write your own" })).toBeVisible();
  return all;
};
const progressOf = async (page: Page, title: string) => (await all(page)).find((q) => q.title === title)?.recent.at(-1)?.progress;

// Clearing a day's last quest opens the pop-up, once a date
// (e2e/messages.spec.ts). Have it behind us, so it never covers these.
async function clearedAlready(page: Page) {
  const id = await add(page, {});
  const today = (await (await page.request.get(`${api}/api/coreban/quests/summary?days=1`)).json()).to;
  await page.request.put(`${api}/api/coreban/quests/${id}/days/${today}`, { data: { progress: 1 } });
  await readMessages(page);
}

test.beforeEach(async ({ page }) => {
  await login(page);
  await clean(page);
  await clearedAlready(page);
  await clean(page);
});
test.afterAll(async ({ browser }) => {
  const page = await browser.newPage();
  await login(page);
  await clean(page);
  await page.close();
});

test("the five quests are there from the start, and kept with the first change to any", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(quests(page).getByLabel("0 of 5 cleared")).toBeVisible();
  expect(await all(page)).toEqual([]);
  await page.getByRole("button", { name: "Complete Move" }).click();
  await expect(quests(page).getByLabel("1 of 5 cleared")).toBeVisible();
  const five = ["Move", "Articulation practice", "Reflect", "Learn", "Build"];
  await expect.poll(async () => (await all(page)).map((q) => q.title)).toEqual(five);
  await expect.poll(() => progressOf(page, "Move")).toBe(1);
  // Once: another visit and another change add nothing more.
  await page.reload();
  await (await openAll(page)).getByRole("button", { name: "Write your own" }).click();
  const editor = page.getByRole("dialog", { name: "New quest" });
  await editor.getByLabel("Name").fill("Call home");
  await editor.getByRole("button", { name: "Add quest" }).click();
  await expect(quests(page).getByLabel("1 of 6 cleared")).toBeVisible();
  await expect.poll(async () => (await all(page)).map((q) => q.title)).toEqual([...five, "Call home"]);
});

test("a default left out before anything is kept stays out", async ({ page }) => {
  await page.goto("/dashboard");
  await quests(page).getByRole("button", { name: /^Build/ }).click();
  await page.getByRole("dialog", { name: "Build" }).getByRole("button", { name: "Edit" }).click();
  await holdToConfirm(page, page.getByRole("dialog", { name: "Edit quest" }).getByRole("button", { name: "Hold to delete" }));
  await expect(quests(page).getByLabel("0 of 4 cleared")).toBeVisible();
  await expect.poll(async () => (await all(page)).map((q) => q.title)).toEqual(["Move", "Articulation practice", "Reflect", "Learn"]);
});

test("a tap clears a quest and another undoes it", async ({ page }) => {
  await add(page, {});
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Complete Move" }).click();
  await expect(quests(page).getByLabel("1 of 1 cleared")).toBeVisible();
  await expect.poll(() => progressOf(page, "Move")).toBe(1);
  await page.getByRole("button", { name: "Undo Move" }).click();
  await expect.poll(() => progressOf(page, "Move")).toBe(0);
});

test("a counted quest goes up by its step, in its row and in its sheet", async ({ page }) => {
  await add(page, { title: "Learn", goal: 20, unit: "min", step: 5 });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Add 5 min to Learn" }).click();
  await expect(quests(page).getByText("5/20 min")).toBeVisible();
  await quests(page).getByRole("button", { name: /^Learn/ }).click();
  const sheet = page.getByRole("dialog", { name: "Learn" });
  await sheet.getByRole("button", { name: "5 min", exact: true }).click();
  await expect.poll(() => progressOf(page, "Learn")).toBe(10);
  await sheet.getByRole("button", { name: "Take off 5 min" }).click();
  await expect.poll(() => progressOf(page, "Learn")).toBe(5);
});

test("a quest in parts counts each part, and clears once every part does (coregateway#223)", async ({ page }) => {
  await add(page, { detail: "A workout, or a 20-minute walk on rest days" });
  await page.goto("/dashboard");
  await quests(page).getByRole("button", { name: /^Move/ }).click();
  await page.getByRole("dialog", { name: "Move" }).getByRole("button", { name: "Edit" }).click();
  const editor = page.getByRole("dialog", { name: "Edit quest" });
  await editor.getByRole("radio", { name: "In parts" }).click();
  await editor.getByLabel("Part 1 name").fill("Workout or walk");
  for (const [i, name] of [[2, "Push-ups"], [3, "Squats"]] as const) {
    await editor.getByRole("button", { name: "Add a part" }).click();
    await editor.getByLabel(`Part ${i} name`).fill(name);
    const part = editor.getByRole("group", { name: `Part ${i}` });
    await part.getByLabel("Amount").fill("100");
    await part.getByLabel("Of what").fill("reps");
    await part.getByLabel("Each tap adds").fill("10");
  }
  await editor.getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => ((await all(page))[0] as Quest & { goal: number }).goal).toBe(3);

  // The row says what's left; its check opens the parts, not a guess.
  await expect(quests(page).getByText("Workout or walk · Push-ups 100 · Squats 100")).toBeVisible();
  await page.getByRole("button", { name: "Open Move's parts" }).click();
  const sheet = page.getByRole("dialog", { name: "Move" });
  await sheet.getByRole("button", { name: "Workout or walk: mark done" }).click();
  for (let i = 0; i < 10; i++) await sheet.getByRole("button", { name: "Add 10 reps to Push-ups" }).click();
  await expect(sheet.getByText("2 of 3 parts done")).toBeVisible();
  await expect.poll(() => progressOf(page, "Move")).toBe(2);
  await page.keyboard.press("Escape");
  await expect(quests(page).getByText("Squats 100", { exact: true })).toBeVisible();
  await expect(quests(page).getByLabel("0 of 1 cleared")).toBeVisible();

  // Squats in one go, as an import or another device would send them.
  const today = (await (await page.request.get(`${api}/api/coreban/quests/summary?days=1`)).json()).to;
  const id = (await all(page))[0].id;
  await page.request.put(`${api}/api/coreban/quests/${id}/days/${today}`, { data: { parts: [1, 100, 100] } });
  await page.reload();
  await expect(quests(page).getByLabel("1 of 1 cleared")).toBeVisible();
});

test("a link in a quest's note opens as its guide (coregateway#224)", async ({ page }) => {
  await add(page, { title: "NSDR", area: "mind", detail: "10 minutes of guided non-sleep deep relaxation https://youtu.be/AKGrmY8OSHM" });
  await page.goto("/dashboard");
  await expect(quests(page).getByText("10 minutes of guided non-sleep deep relaxation", { exact: true })).toBeVisible();
  await quests(page).getByRole("button", { name: /^NSDR/ }).click();
  const guide = page.getByRole("dialog", { name: "NSDR" }).getByRole("link", { name: /Open the guide/ });
  await expect(guide).toHaveAttribute("href", "https://youtu.be/AKGrmY8OSHM");
  await expect(guide).toHaveAttribute("target", "_blank");
});

test("a quest ticked offline shows at once and is kept once back online", async ({ page, context }) => {
  await add(page, {});
  await page.goto("/dashboard");
  await expect(page.getByRole("button", { name: "Complete Move" })).toBeVisible();
  await context.setOffline(true);
  await page.getByRole("button", { name: "Complete Move" }).click();
  await expect(quests(page).getByLabel("1 of 1 cleared")).toBeVisible();
  await context.setOffline(false);
  await expect.poll(() => progressOf(page, "Move")).toBe(1);
  await expect(quests(page).getByLabel("1 of 1 cleared")).toBeVisible();
});

test("quests are written, reordered, archived, brought back and deleted", async ({ page }) => {
  await add(page, {});
  await page.goto("/dashboard");
  await (await openAll(page)).getByRole("button", { name: "Edit quests" }).click();
  await page.getByRole("button", { name: "New quest" }).click();
  const editor = page.getByRole("dialog", { name: "New quest" });
  await editor.getByRole("button", { name: "Add quest" }).click();
  await expect(editor.getByRole("alert")).toHaveText("Give the quest a name.");
  await editor.getByLabel("Name").fill("Stretch");
  await editor.getByRole("button", { name: "Add quest" }).click();
  const manager = page.getByRole("dialog", { name: "Your quests" });
  await manager.getByRole("button", { name: "Move Stretch up" }).click();
  await expect.poll(async () => (await all(page)).map((q) => q.title)).toEqual(["Stretch", "Move"]);

  await manager.getByRole("button", { name: /^Stretch/ }).click();
  await page.getByRole("button", { name: "Archive" }).click();
  await manager.getByRole("button", { name: "Stretch", exact: true }).click();
  await page.getByRole("button", { name: "Bring back" }).click();
  await manager.getByRole("button", { name: /^Stretch/ }).click();
  await holdToConfirm(page, page.getByRole("button", { name: "Hold to delete" }));
  await expect.poll(async () => (await all(page)).map((q) => q.title)).toEqual(["Move"]);
});

test("a speaking game can be switched, and finishing it clears the quest", async ({ page }) => {
  await add(page, { title: "Articulation practice", area: "voice", kind: "speak" });
  await page.goto("/dashboard");
  await quests(page).getByRole("button", { name: /^Articulation practice/ }).click();
  await page.getByRole("button", { name: "Other games" }).click();
  await page.getByRole("button", { name: /^Connect the words/ }).click();
  const game = page.getByRole("dialog", { name: "Connect the words" });
  await game.getByRole("button", { name: "Start" }).click();
  await game.getByLabel("Next word").fill("yellow");
  await game.getByLabel("Next word").press("Enter");
  await game.getByRole("button", { name: "Finish early" }).click();
  await expect(game.getByText("2 words linked")).toBeVisible();
  await expect.poll(() => progressOf(page, "Articulation practice")).toBe(1);
});

test("Describe anything starts at a minute on an object, and climbs once spoken to the end", async ({ page }) => {
  await add(page, { title: "Articulation practice", area: "voice", kind: "speak" });
  // Time jumps on by moving Date alone, so animations still run as they do.
  await page.addInitScript(() => {
    const real = Date.now.bind(Date);
    const w = window as unknown as { ahead: number };
    w.ahead = 0;
    Date.now = () => real() + w.ahead;
  });
  const skip = (seconds: number) => page.evaluate((s) => { (window as unknown as { ahead: number }).ahead += s * 1000; }, seconds);
  await page.goto("/dashboard");
  await quests(page).getByRole("button", { name: /^Articulation practice/ }).click();
  const game = page.getByRole("dialog", { name: "Describe anything" });
  await expect(game.getByRole("button", { name: "Object" })).toHaveAttribute("aria-pressed", "true");
  await expect(game.getByRole("timer")).toHaveText("1:00");

  // Finishing early clears the quest, but climbs nothing.
  await game.getByRole("button", { name: "Start" }).click();
  await game.getByRole("button", { name: "Finish early" }).click();
  await expect(game.getByText("Done", { exact: true })).toBeVisible();
  await expect(game.getByText(/^Next day/)).toHaveCount(0);
  await expect.poll(() => progressOf(page, "Articulation practice")).toBe(1);

  // Time to look a business up comes before the talk, with a search to open.
  await game.getByRole("button", { name: "One more" }).click();
  await game.getByRole("button", { name: "Business" }).click();
  // A made-up business says what it does; only a real one can be looked up.
  const lookUp = game.getByRole("button", { name: /^Look it up first/ });
  const madeUp = game.getByText("(Made up.)");
  let sawMadeUp = false;
  for (let i = 0; i < 60 && !(sawMadeUp && (await lookUp.isVisible())); i++) {
    if (await madeUp.isVisible()) {
      sawMadeUp = true;
      await expect(lookUp).toHaveCount(0);
    }
    await game.getByRole("button", { name: "Another one" }).click();
  }
  expect(sawMadeUp).toBe(true);
  await expect(madeUp).toHaveCount(0);
  await lookUp.click();
  await expect(game.getByRole("timer")).toHaveText("3:00");
  await game.getByRole("button", { name: "Play again" }).click();
  await expect(game.getByRole("link", { name: /^Search for/ })).toBeVisible();
  await skip(121);
  await expect(game.getByRole("link", { name: /^Search for/ })).toHaveCount(0);
  await expect(game.getByText("Picture one customer walking in.", { exact: false })).toBeVisible();
  await skip(61);
  await expect(game.getByText("1 minute, start to finish")).toBeVisible();
  await expect(game.getByText("Next day: 2 minutes, on a concept.")).toBeVisible();
});

test("Reflect keeps a line in the Feed only when one is written", async ({ page }) => {
  await add(page, { title: "Reflect", area: "mind", kind: "reflect" });
  await page.goto("/dashboard");
  await quests(page).getByRole("button", { name: /^Reflect/ }).click();
  await page.getByRole("button", { name: "Begin" }).click();
  await page.getByRole("button", { name: "Finish early" }).click();
  const line = `Kept ${Date.now().toString(36)}`;
  await page.getByLabel(/Anything worth keeping/).fill(line);
  await page.getByRole("button", { name: "Save to Feed" }).click();
  await expect(page.getByRole("button", { name: "Undo Reflect" })).toBeVisible();
  await expect
    .poll(async () => JSON.stringify(await (await page.request.get(`${api}/api/coreban/notes`)).json()))
    .toContain(line);
});

test("a speaking game keeps a note on how it went, and shows the last one next time (coregateway#225)", async ({ page }) => {
  await add(page, { title: "Articulation practice", area: "voice", kind: "speak" });
  await page.goto("/dashboard");
  await quests(page).getByRole("button", { name: /^Articulation practice/ }).click();
  await page.getByRole("button", { name: "Other games" }).click();
  await page.getByRole("button", { name: /^One sentence/ }).click();
  const game = page.getByRole("dialog", { name: "One sentence" });
  await game.getByRole("button", { name: "Start" }).click();
  await game.getByRole("button", { name: "Finish early" }).click();

  // Left empty, nothing is kept.
  await expect(game.getByRole("button", { name: "Close", exact: true })).toBeVisible();
  const line = `Lost my train of thought ${Date.now().toString(36)}`;
  await game.getByLabel(/How did it go/).fill(`${line}\nNext: one point, then an analogy.`);
  await game.getByRole("button", { name: "Save and close" }).click();
  await expect(game).toBeHidden();
  await expect
    .poll(async () => JSON.stringify(await (await page.request.get(`${api}/api/coreban/notes`)).json()))
    .toContain(`#articulation · One sentence · `);

  // Next time: the last note before starting, and every note in Your notes.
  await quests(page).getByRole("button", { name: /^Articulation practice/ }).click();
  const again = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Other games" }) });
  await expect(again.getByRole("region", { name: "Last time" })).toContainText(line);
  await again.getByRole("button", { name: "Your notes" }).click();
  const notes = page.getByRole("list", { name: "Your notes" });
  await expect(notes.getByRole("listitem").first()).toContainText("One sentence");
  await expect(notes.getByRole("listitem").first()).toContainText("Next: one point, then an analogy.");
});

test.describe("on a desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("the quests' sheets lay out across (coregateway#229)", async ({ page }) => {
    await add(page, {
      parts: [
        { name: "Walk", goal: 1, step: 1 },
        { name: "Push-ups", goal: 100, unit: "reps", step: 10 },
        { name: "V-crunches", goal: 100, unit: "reps", step: 10 },
        { name: "Squats", goal: 100, unit: "reps", step: 10 },
      ],
    });
    await add(page, { title: "Articulation practice", area: "voice", kind: "speak" });
    await page.goto("/dashboard");
    // b sits to the right of a; in a row of cards, level with it too.
    const across = async (a: { boundingBox(): Promise<{ x: number; y: number; width: number } | null> }, b: typeof a, level = false) => {
      const [one, two] = [(await a.boundingBox())!, (await b.boundingBox())!];
      expect(two.x).toBeGreaterThan(one.x + one.width);
      if (level) expect(Math.abs(one.y - two.y)).toBeLessThan(2);
    };

    // Parts as cards, two across.
    await quests(page).getByRole("button", { name: "Open Move's parts" }).click();
    const sheet = page.getByRole("dialog", { name: "Move" });
    const parts = sheet.getByRole("list", { name: "Parts of Move" }).getByRole("listitem");
    await across(parts.nth(0), parts.nth(1), true);

    // The editor: what it is on the left, how it clears on the right.
    await sheet.getByRole("button", { name: "Edit" }).click();
    const editor = page.getByRole("dialog", { name: "Edit quest" });
    await across(editor.getByLabel("Name", { exact: true }), editor.getByRole("radiogroup", { name: "How you clear it" }));
    await page.keyboard.press("Escape");
    await expect(editor).toBeHidden();

    // The game: what to talk about on the left, the clock and Start on the right.
    await quests(page).getByRole("button", { name: /^Articulation practice/ }).click();
    const game = page.getByRole("dialog").last();
    await across(game.getByRole("button", { name: "Another one" }), game.getByRole("timer"));
    await game.getByRole("button", { name: "Other games" }).click();
    const games = game.getByRole("listitem");
    await across(games.nth(0), games.nth(1), true);
  });
});

test("Home gives cleared quests a small tile, and the wide one back once one is open", async ({ page }) => {
  const id = await add(page, { title: "Stretch" });
  const today = (await (await page.request.get(`${api}/api/coreban/quests/summary?days=1`)).json()).to;
  await page.request.put(`${api}/api/coreban/quests/${id}/days/${today}`, { data: { progress: 1 } });
  await page.goto("/dashboard/feed");
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Daily quests, 1 of 1 cleared" }).click();
  const all = page.getByRole("dialog", { name: "All quests" });
  await all.getByRole("button", { name: "Write your own" }).click();
  const editor = page.getByRole("dialog", { name: "New quest" });
  await editor.getByLabel("Name").fill("Call home");
  await editor.getByRole("button", { name: "Add quest" }).click();
  await expect(editor).toBeHidden();
  await page.waitForTimeout(600);
  await page.goBack(); // Back closes them all
  await expect(all).toBeHidden();
  await expect(quests(page).getByLabel("1 of 2 cleared")).toBeVisible();
  // Ticking the last one moves nothing.
  await quests(page).getByRole("button", { name: "Complete Call home" }).click();
  await expect(quests(page).getByLabel("2 of 2 cleared")).toBeVisible();
});
