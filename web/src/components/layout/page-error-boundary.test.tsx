// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageErrorBoundary, PartErrorBoundary } from "./page-error-boundary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Broken(): never {
  throw new TypeError("Cannot read properties of undefined (reading 'level')");
}

let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.append(host);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  host.remove();
  vi.restoreAllMocks();
});

describe("error boundaries (coregateway#234, #236)", () => {
  it("a page that throws says so, with the error and Reload, in place of a blank", () => {
    act(() =>
      createRoot(host).render(
        <PageErrorBoundary>
          <Broken />
        </PageErrorBoundary>,
      ),
    );
    expect(host.querySelector('[role="alert"] h1')?.textContent).toBe("This page stopped");
    expect(host.querySelector("pre")?.textContent).toContain("TypeError: Cannot read properties of undefined (reading 'level')");
    expect([...host.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Reload", "Copy the error"]);
  });

  it("a part of the shell that throws drops out, and what's beside it stays", () => {
    act(() =>
      createRoot(host).render(
        <>
          <PartErrorBoundary name="The header">
            <Broken />
          </PartErrorBoundary>
          <main>the page</main>
        </>,
      ),
    );
    expect(host.textContent).toBe("the page");
    expect(console.error).toHaveBeenCalledWith("The header stopped:", expect.any(TypeError), expect.any(String));
  });
});
