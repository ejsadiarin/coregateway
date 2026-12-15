import type { Page } from "@playwright/test";

import { API_URL, expect, login, test } from "./fixtures";

// Link previews under a note (YouTube and Reddit), and dictation in the
// composer. YouTube and the speech engine are stood in for, so the suite
// never depends on them; Reddit's preview is coreban's (stood in for here,
// its reading of Reddit is coreban's own tests).

const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const feed = (page: Page) => page.getByRole("log", { name: "Feed" });
const noteItem = (page: Page, text: string) => feed(page).getByRole("listitem").filter({ hasText: text });

// A 1×1 grey JPEG-ish PNG for the thumbnail.
const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

test("a YouTube and a Reddit link show a preview, and words when it can't be read", async ({ page }) => {
  await page.context().route("https://i.ytimg.com/vi/**", (route) =>
    route.request().url().includes("/vi/aaaaaaaaaaa/")
      ? route.fulfill({ contentType: "image/png", body: pixel, headers: { "access-control-allow-origin": "*" } })
      : route.abort(),
  );
  await page.context().route("https://www.youtube.com/oembed?**", (route) =>
    route.request().url().includes("aaaaaaaaaaa")
      ? route.fulfill({ json: { title: "How CORS works", author_name: "Some Channel" }, headers: { "access-control-allow-origin": "*" } })
      : route.fulfill({ status: 404, body: "", headers: { "access-control-allow-origin": "*" } }),
  );
  await page.context().route("**/api/coreban/links/preview?**", (route) =>
    route.fulfill({ json: { site: "reddit", url: "x", title: "Ask me anything about Go", subreddit: "golang", author: "gopher" } }),
  );
  await login(page);
  const tag = unique("previews");
  await page.request.post(`${API_URL}/api/coreban/notes`, {
    data: { text: `${tag} https://youtu.be/aaaaaaaaaaa and https://www.reddit.com/r/golang/comments/abc123/ama/` },
  });
  const gone = unique("unreadable");
  await page.request.post(`${API_URL}/api/coreban/notes`, { data: { text: `${gone} https://youtu.be/bbbbbbbbbbb` } });
  await page.goto("/dashboard/feed");

  const note = noteItem(page, tag);
  const video = note.getByRole("link", { name: "How CORS works, on YouTube" });
  await expect(video).toHaveAttribute("href", "https://youtu.be/aaaaaaaaaaa");
  await expect(video.getByRole("img", { name: "How CORS works" })).toBeVisible();
  await expect(video).toContainText("YouTube · Some Channel");
  const post = note.getByRole("link", { name: /Ask me anything about Go/ });
  await expect(post).toContainText("Reddit · r/golang · u/gopher");
  await note.screenshot({ path: "test-results/link-previews.png" });

  // Neither the picture nor its title could be read: the link's words.
  const plain = noteItem(page, gone).getByRole("link", { name: "YouTube video, on YouTube" });
  await expect(plain).toBeVisible();
  await expect(plain.getByRole("img")).toHaveCount(0);
});

test("dictation writes what is heard into the note, at the cursor", async ({ page }) => {
  // A speech engine that hears two words, then a third, then stops.
  await page.addInitScript(() => {
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult: ((e: unknown) => void) | null = null;
      onerror: ((e: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      stopped = false;
      start() {
        (window as unknown as { heardLang: string }).heardLang = this.lang;
        const result = (text: string, isFinal: boolean) => Object.assign([{ transcript: text }], { isFinal });
        setTimeout(() => this.onresult?.({ results: [result("buy milk", false)] }), 50);
        setTimeout(() => this.onresult?.({ results: [result("buy milk", true), result(" and eggs", true)] }), 100);
      }
      stop() {
        if (this.stopped) return;
        this.stopped = true;
        setTimeout(() => this.onend?.(), 0);
      }
      abort() {
        this.stop();
      }
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
  });
  await login(page);
  await page.goto("/dashboard/feed");
  const editor = page.getByRole("textbox", { name: "New note" });
  await editor.click();
  await page.keyboard.type("todo:");
  await page.getByRole("button", { name: "Dictate" }).click();
  await expect(page.getByRole("button", { name: "Stop dictating" })).toHaveAttribute("aria-pressed", "true");
  await expect(editor).toHaveText("todo: buy milk and eggs");
  await page.getByRole("button", { name: "Stop dictating" }).click();
  await expect(page.getByRole("button", { name: "Dictate" })).toBeVisible();
});
