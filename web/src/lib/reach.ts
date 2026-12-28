// Whether CORE answers. A phone can be online while CORE is not: the server
// or its database is down, or a proxy between them is. Pages then show their
// last-seen data, so something has to say it isn't current (coregateway#276).
//
// Reach watches every read of CORE's API go by. It is kept per service, so
// one that is down isn't hidden by the others answering.

// LASTS_MS is how long a service must keep failing before the mark shows, so
// a deploy or a phone waking up doesn't flash it.
export const LASTS_MS = 3000;
// AGAIN_MS is how often a failed read is asked again until it is answered,
// which is what takes the mark away on a page that reads nothing itself.
export const AGAIN_MS = 15_000;

// Reads whose failure is about something other than CORE: a site on the
// internet, or the folder the backups are in.
const NOT_CORE = /^\/api\/(coreban\/links\/|budget\/rates\b|admin\/backups\b)/;

export interface ReachDeps {
  // The API's base, "" when it is the page's own origin.
  base: string;
  origin: string;
  isOnline: () => boolean;
  isVisible: () => boolean;
}

export class Reach {
  private failing = new Map<string, { url: string; since: number }>();
  private listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private down = false;
  private ask: typeof fetch = () => Promise.reject(new TypeError("not watching"));

  constructor(private deps: ReachDeps) {}

  // isDown is whether a read has gone unanswered for LASTS_MS.
  isDown = () => this.down;

  subscribe = (onChange: () => void) => {
    this.listeners.add(onChange);
    return () => void this.listeners.delete(onChange);
  };

  // watch is fetch, with what comes of each read noted on the way. The caller
  // gets the same answer or the same error.
  watch(real: typeof fetch): typeof fetch {
    this.ask = async (input, init) => {
      const read = this.readOf(input, init);
      if (!read) return real(input, init);
      try {
        const res = await real(input, init);
        // CORE's own 503s, in JSON, say one feature is off. A proxy's is not JSON.
        const featureOff = res.status === 503 && !!res.headers.get("content-type")?.includes("json");
        if (res.status < 500) this.answered(read.service);
        else if (!featureOff) this.failed(read.service, read.url);
        return res;
      } catch (e) {
        if ((e as { name?: string } | null)?.name !== "AbortError") this.failed(read.service, read.url);
        throw e;
      }
    };
    return this.ask;
  }

  // reset forgets every failure: the device went offline, or came back.
  reset = () => {
    this.failing.clear();
    this.update();
  };

  private readOf(input: RequestInfo | URL, init?: RequestInit) {
    const request = typeof input === "object" && "method" in input ? input : undefined;
    if ((init?.method ?? request?.method ?? "GET").toUpperCase() !== "GET") return undefined;
    const url = new URL(request?.url ?? String(input), this.deps.origin);
    if (url.origin !== new URL(this.deps.base, this.deps.origin).origin) return undefined;
    const service = /^\/api\/([^/]+)/.exec(url.pathname)?.[1];
    if (!service || NOT_CORE.test(url.pathname)) return undefined;
    return { service, url: url.href };
  }

  private answered(service: string) {
    if (this.failing.delete(service)) this.update();
  }

  private failed(service: string, url: string) {
    if (!this.deps.isOnline()) return; // the Offline mark says it
    this.failing.set(service, { url, since: this.failing.get(service)?.since ?? Date.now() });
    this.update();
  }

  private update() {
    const now = Date.now();
    const down = [...this.failing.values()].some((f) => now - f.since >= LASTS_MS) || (this.down && this.failing.size > 0);
    if (this.failing.size === 0) {
      clearTimeout(this.timer);
      this.timer = undefined;
    } else {
      this.timer ??= setTimeout(this.askAgain, down ? AGAIN_MS : LASTS_MS);
    }
    if (down === this.down) return;
    this.down = down;
    this.listeners.forEach((l) => l());
  }

  private askAgain = async () => {
    if (this.deps.isVisible()) {
      const urls = [...this.failing.values()].map((f) => f.url);
      await Promise.allSettled(urls.map((url) => this.ask(url, { credentials: "include", cache: "no-store" })));
    }
    this.timer = undefined;
    this.update();
  };
}
