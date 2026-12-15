import { describe, expect, it } from "vitest";
import { isRedditPost, previewTargets, subredditOf, youTubeId } from "@/lib/link-preview";

describe("youTubeId", () => {
  it("reads a video's id from every kind of link to it", () => {
    for (const link of [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://m.youtube.com/watch?v=dQw4w9WgXcQ&t=42s",
      "https://youtu.be/dQw4w9WgXcQ?si=abc",
      "https://www.youtube.com/shorts/dQw4w9WgXcQ",
      "https://youtube.com/live/dQw4w9WgXcQ",
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    ]) {
      expect(youTubeId(link), link).toBe("dQw4w9WgXcQ");
    }
  });
  it("takes no other link", () => {
    for (const link of [
      "https://www.youtube.com/@channel",
      "https://www.youtube.com/watch?v=short",
      "https://evil.com/watch?v=dQw4w9WgXcQ",
      "https://youtube.com.evil.io/watch?v=dQw4w9WgXcQ",
      "javascript:alert(1)",
    ]) {
      expect(youTubeId(link), link).toBeNull();
    }
  });
});

describe("isRedditPost", () => {
  it("takes a post, a short link and a share link, not a subreddit", () => {
    expect(isRedditPost("https://www.reddit.com/r/golang/comments/abc123/title/")).toBe(true);
    expect(isRedditPost("https://redd.it/abc123")).toBe(true);
    expect(isRedditPost("https://www.reddit.com/r/golang/s/AbC123")).toBe(true);
    expect(isRedditPost("https://www.reddit.com/r/golang/")).toBe(false);
    expect(isRedditPost("https://notreddit.com/r/x/comments/abc/")).toBe(false);
  });
  it("names the subreddit from the link", () => {
    expect(subredditOf("https://old.reddit.com/r/golang/comments/abc/")).toBe("golang");
    expect(subredditOf("https://redd.it/abc")).toBeUndefined();
  });
});

describe("previewTargets", () => {
  it("lists each previewable link once, in order, at most three", () => {
    const text = [
      "watch https://youtu.be/dQw4w9WgXcQ and https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      "[thread](https://www.reddit.com/r/golang/comments/abc123/x/) and https://example.com",
      "https://youtu.be/aaaaaaaaaaa https://youtu.be/bbbbbbbbbbb",
    ].join("\n");
    expect(previewTargets(text)).toEqual([
      { site: "youtube", id: "dQw4w9WgXcQ", url: "https://youtu.be/dQw4w9WgXcQ" },
      { site: "reddit", url: "https://www.reddit.com/r/golang/comments/abc123/x/" },
      { site: "youtube", id: "aaaaaaaaaaa", url: "https://youtu.be/aaaaaaaaaaa" },
    ]);
  });
  it("lists nothing for a note without such links", () => {
    expect(previewTargets("buy milk https://example.com")).toEqual([]);
  });
});
