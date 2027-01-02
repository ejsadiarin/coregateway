import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

// The script in index.html that reloads when the app's own script is missing
// (coregateway#283, D5).
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];

function boot() {
  vi.useFakeTimers({ now: 1_000_000 });
  const kept = new Map<string, string>();
  const sessionStorage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) };
  const navigator = { onLine: true };
  const reload = vi.fn();
  let onError: (e: unknown) => void = () => {};
  const window = { addEventListener: (_: string, f: typeof onError) => void (onError = f) };
  const document = { documentElement: { dataset: {} } };
  const localStorage = { getItem: () => null };
  new Function("window", "document", "localStorage", "sessionStorage", "navigator", "location", script)(
    window, document, localStorage, sessionStorage, navigator, { reload },
  );
  const fail = (target: unknown = { tagName: "SCRIPT", type: "module" }) => {
    onError({ target });
    vi.advanceTimersByTime(2000);
  };
  return { fail, reload, navigator };
}

it("reloads when the app's script is missing, five times a minute at most", () => {
  const { fail, reload } = boot();
  for (let i = 0; i < 8; i++) fail();
  expect(reload).toHaveBeenCalledTimes(5);
  vi.advanceTimersByTime(60_000);
  fail();
  expect(reload).toHaveBeenCalledTimes(6);
});

it("leaves other errors alone, and a phone that is offline", () => {
  const { fail, reload, navigator } = boot();
  fail({ tagName: "IMG" });
  fail({});
  navigator.onLine = false;
  fail();
  expect(reload).not.toHaveBeenCalled();
});
