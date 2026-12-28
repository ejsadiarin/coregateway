import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AGAIN_MS, LASTS_MS, Reach } from "./reach";

const json = (status: number) => new Response("{}", { status, headers: { "content-type": "application/json" } });
const board = "/api/coreban/boards/1";

let online: boolean;
let visible: boolean;
let answer: (url: string) => Response | Error;
let reach: Reach;
let get: typeof fetch;
let real: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.useFakeTimers();
  online = true;
  visible = true;
  answer = () => json(500);
  reach = new Reach({ base: "", origin: "https://core.test", isOnline: () => online, isVisible: () => visible });
  real = vi.fn(async (input: RequestInfo | URL) => {
    const a = answer(String(input));
    if (a instanceof Error) throw a;
    return a;
  });
  get = reach.watch(real as unknown as typeof fetch);
});
afterEach(() => vi.useRealTimers());

describe("Reach (coregateway#276)", () => {
  it.each([
    ["the database is down (500)", () => json(500)],
    ["a service is down (502)", () => json(502)],
    ["a proxy has nowhere to send it (503, not JSON)", () => new Response("no healthy upstream", { status: 503 })],
    ["nothing answers", () => new TypeError("Failed to fetch")],
  ])("says CORE can't be reached when %s, and stops once it answers", async (_, how) => {
    answer = how;
    await get(board).catch(() => {});
    expect(reach.isDown()).toBe(false); // a blip shows nothing
    await vi.advanceTimersByTimeAsync(LASTS_MS);
    expect(reach.isDown()).toBe(true);

    answer = () => json(200);
    await vi.advanceTimersByTimeAsync(AGAIN_MS);
    expect(reach.isDown()).toBe(false);
    const asked = real.mock.calls.length;
    await vi.advanceTimersByTimeAsync(AGAIN_MS * 4);
    expect(real).toHaveBeenCalledTimes(asked); // nothing left to ask
  });

  it("shows nothing for a failure that is over in time", async () => {
    await get(board);
    answer = () => json(200);
    await vi.advanceTimersByTimeAsync(LASTS_MS);
    expect(reach.isDown()).toBe(false);
  });

  it("isn't hidden by another service that answers", async () => {
    answer = (url) => json(url.includes("coreban") ? 502 : 200);
    await get(board);
    await vi.advanceTimersByTimeAsync(LASTS_MS);
    await get("/api/budget/expenses");
    expect(reach.isDown()).toBe(true);
  });

  it.each([
    ["a site a link points to", "/api/coreban/links/preview?url=x", () => json(502)],
    ["the exchange rates", "/api/budget/rates/live", () => json(502)],
    ["another site", "https://weather.test/api/now", () => json(500)],
    ["a feature that is off", "/api/coreban/journal", () => json(503)],
    ["a refusal", board, () => json(404)],
    ["a read the page gave up on", board, () => new DOMException("left", "AbortError")],
  ])("doesn't count %s", async (_, url, how) => {
    answer = how;
    await get(url).catch(() => {});
    await vi.advanceTimersByTimeAsync(LASTS_MS + AGAIN_MS);
    expect(reach.isDown()).toBe(false);
  });

  it("doesn't count a write, and never sends one again", async () => {
    await get(board, { method: "POST" });
    await vi.advanceTimersByTimeAsync(LASTS_MS + AGAIN_MS);
    expect(reach.isDown()).toBe(false);
    expect(real).toHaveBeenCalledTimes(1);
  });

  it("leaves being offline to the Offline mark, and asks nothing while hidden", async () => {
    online = false;
    await get(board);
    await vi.advanceTimersByTimeAsync(LASTS_MS);
    expect(reach.isDown()).toBe(false);

    online = true;
    visible = false;
    await get(board);
    const asked = real.mock.calls.length;
    await vi.advanceTimersByTimeAsync(AGAIN_MS * 3);
    expect(real).toHaveBeenCalledTimes(asked);
  });

  it("gives the caller the same answer, or the same error", async () => {
    expect((await get(board)).status).toBe(500);
    const error = new TypeError("Failed to fetch");
    answer = () => error;
    await expect(get(board)).rejects.toBe(error);
  });
});
