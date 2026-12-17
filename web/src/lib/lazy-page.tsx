import { type ComponentType, lazy, useState } from "react";
import { matchPath } from "react-router-dom";
import { Button } from "@/components/ui/button";

// Pages as files of their own, fetched when needed and, once the first page
// is up, all the rest in the background: moving between pages then waits for
// nothing, and the service worker keeps each one for offline.

type Load = () => Promise<{ default: ComponentType }>;

const pages: { path?: string; get: () => Promise<void> }[] = [];

// lazyPage is the page at path, whose file load fetches.
export const lazyPage = (path: string, load: Load) => later(load, reloadOnce, path);

// lazyPart is a heavy part of a page that can arrive after the rest of it.
// One that fails says so in its place: reloading could lose what the owner
// is typing beside it.
export const lazyPart = (load: Load) => later(load, () => false);

// Once the file is here the component renders at once, without passing
// through Suspense, which would flash its fallback.
function later(load: Load, recover: () => boolean, path?: string): ComponentType {
  let Loaded: ComponentType | undefined;
  let loading: Promise<void> | undefined;
  const get = () =>
    (loading ??= load().then(
      (m) => {
        Loaded = m.default;
      },
      (err) => {
        // Not kept, so the next try fetches it again.
        loading = undefined;
        throw err;
      },
    ));
  pages.push({ path, get });
  const Waiting = lazy(() =>
    get().then(
      () => ({ default: Loaded! }),
      () => ({ default: recover() ? Nothing : CouldntLoad }),
    ),
  );
  return function Later() {
    const [Page] = useState<ComponentType>(() => Loaded ?? Waiting);
    return <Page />;
  };
}

// fetchPage starts fetching the page a path opens.
export function fetchPage(pathname: string): void {
  pages
    .find((p) => p.path && matchPath(p.path, pathname))
    ?.get()
    .catch(() => {});
}

// fetchPagesLater fetches every page, one at a time, whenever the browser
// has nothing else to do.
export function fetchPagesLater(): void {
  const idle = (then: () => void) =>
    "requestIdleCallback" in window ? requestIdleCallback(then, { timeout: 5000 }) : setTimeout(then, 500);
  const next = (i: number) => {
    if (i < pages.length) {
      idle(() => {
        void pages[i].get().catch(() => {}).finally(() => next(i + 1));
      });
    }
  };
  const start = () => setTimeout(() => next(0), 1500);
  if (document.readyState === "complete") start();
  else window.addEventListener("load", start, { once: true });
}

const RELOADED = "core-reloaded-at";

// reloadOnce reloads the app when a page's file is gone because a newer Core
// was deployed while this one was open. Not offline, and not twice within a
// minute, or a file that is really missing would reload forever.
function reloadOnce(): boolean {
  try {
    if (!navigator.onLine || Date.now() - Number(sessionStorage.getItem(RELOADED)) < 60_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

const Nothing = () => null;

function CouldntLoad() {
  return (
    <div role="alert" className="px-4 py-6 md:px-6">
      <p className="text-muted-foreground">Couldn't load this. Check your connection and try again.</p>
      <Button variant="outline" className="mt-3 min-h-11" onClick={() => window.location.reload()}>
        Try again
      </Button>
    </div>
  );
}
