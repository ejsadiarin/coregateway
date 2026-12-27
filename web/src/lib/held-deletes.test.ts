import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { UNDO_MS, heldDeletes, holdDelete, releaseDelete, sendHeldDeletes } from "./held-deletes";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it("hides a record at once and sends its delete once Undo has gone", async () => {
  const commit = vi.fn(async () => {});
  holdDelete("a", commit);
  expect(heldDeletes().has("a")).toBe(true);
  await vi.advanceTimersByTimeAsync(UNDO_MS - 1);
  expect(commit).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(commit).toHaveBeenCalledOnce();
  expect(heldDeletes().has("a")).toBe(false);
});

it("sends nothing after an undo", async () => {
  const commit = vi.fn(async () => {});
  holdDelete("a", commit);
  releaseDelete("a");
  expect(heldDeletes().size).toBe(0);
  await vi.advanceTimersByTimeAsync(UNDO_MS * 2);
  expect(commit).not.toHaveBeenCalled();
});

it("sends every held delete once when the app is left", async () => {
  const commit = vi.fn(async () => {});
  holdDelete("a", commit);
  holdDelete("b", commit);
  sendHeldDeletes();
  sendHeldDeletes();
  await vi.advanceTimersByTimeAsync(UNDO_MS);
  expect(commit).toHaveBeenCalledTimes(2);
  expect(heldDeletes().size).toBe(0);
});
