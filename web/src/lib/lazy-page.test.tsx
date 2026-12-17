// @vitest-environment jsdom
import { act, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { fetchPage, lazyPage, lazyPart } from "./lazy-page";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function show(Page: React.ComponentType) {
  const host = document.createElement("div");
  const root = createRoot(host);
  let first = "";
  await act(async () => {
    root.render(<Suspense fallback="waiting"><Page /></Suspense>);
    await new Promise((r) => setTimeout(r, 0));
    first = host.innerHTML;
  });
  return { first, then: host.innerHTML };
}

afterEach(() => sessionStorage.clear());

it("fetches the page a path opens, a literal path before a parameter", async () => {
  const board = vi.fn(async () => ({ default: () => <p>board</p> }));
  const reminders = vi.fn(async () => ({ default: () => <p>reminders</p> }));
  const Reminders = lazyPage("/k/reminders", reminders);
  lazyPage("/k/:id", board);
  fetchPage("/k/reminders");
  expect(reminders).toHaveBeenCalledOnce();
  expect(board).not.toHaveBeenCalled();
  fetchPage("/k/42");
  expect(board).toHaveBeenCalledOnce();
  await Promise.resolve();
  expect((await show(Reminders)).then).toBe("<p>reminders</p>");
  expect(reminders).toHaveBeenCalledOnce();
});

it("a part that cannot load says so, with a way to try again", async () => {
  const load = vi.fn().mockRejectedValueOnce(new Error("gone")).mockResolvedValue({ default: () => <p>here</p> });
  const Part = lazyPart(load);
  expect((await show(Part)).then).toContain("Try again");
  await act(async () => undefined);
  expect(load).toHaveBeenCalledOnce();
});
