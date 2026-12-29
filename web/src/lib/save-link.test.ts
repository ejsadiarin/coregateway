import { afterEach, expect, it, vi } from "vitest";
import { Unreadable, lackOf, linkIn, saveLink } from "./save-link";

afterEach(() => vi.unstubAllGlobals());

it("finds the link in what was pasted", () => {
  expect(linkIn("https://x.com/a/status/1?s=20")).toBe("https://x.com/a/status/1?s=20");
  expect(linkIn(" Look at this: https://a.example/b\nnice ")).toBe("https://a.example/b");
  expect(linkIn("a.example/post")).toBe("https://a.example/post");
  for (const no of ["", "hello", "two words.here", "ftp://a.example/"]) expect(linkIn(no)).toBeNull();
});

it("tells a site that can't be read from a save that failed", async () => {
  const answer = (status: number, body: unknown) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));
  const save = () => saveLink({ id: "1", url: "https://a.example/", text: "  " });
  answer(422, { error: "the site doesn't let Core read it" });
  await expect(save()).rejects.toThrow(Unreadable);
  answer(500, { error: "failed" });
  await expect(save()).rejects.not.toThrow(Unreadable);
  vi.stubGlobal("fetch", async () => Promise.reject(new TypeError("Failed to fetch")));
  await expect(save()).rejects.toThrow(/connection/);
});

it("says what a page lacks", () => {
  const saved = { note: {} as never, missing_images: 0, no_text: false };
  expect(lackOf(saved)).toBeNull();
  expect(lackOf({ ...saved, missing_images: 1 })).toMatch(/1 image couldn't be copied, so the page links it/);
  expect(lackOf({ ...saved, missing_images: 2, missing_videos: 1 })).toBe("Saved. 2 images and 1 video couldn't be copied, so the page links them");
  expect(lackOf({ ...saved, no_text: true })).toMatch(/title and link only/);
});
