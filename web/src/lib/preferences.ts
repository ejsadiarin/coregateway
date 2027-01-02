// Device preferences: the settings this app keeps in one browser's
// localStorage, which an export carries as its preferences part and an
// import applies back to the browser that imports (coregateway ADR-0008
// amendment, 2026-12-08). Only these keys travel: caches (saved rates,
// records last shown), sign-in state and review cursors stay where they are.
export const PREFERENCE_KEYS: { key: string; label: string }[] = [
  { key: "core-theme", label: "Color scheme" },
  { key: "kanban-view", label: "Board view" },
  { key: "kanban-open-default", label: "Open the default board" },
  { key: "kanban-default-board-calendars", label: "Calendars on the default board" },
  { key: "kanban-feed-board", label: "Board for cards from the Feed" },
  { key: "core-reminders-view", label: "Reminders view" },
  { key: "core-exchange", label: "Exchange currencies" },
  { key: "coredraw:boards-sort", label: "Draw boards order" },
  { key: "coredraw:focus", label: "Draw focus mode" },
  { key: "coredraw:last-shape", label: "Draw's last shape" },
  { key: "coredraw:recent-inserts", label: "Draw's recent inserts" },
  { key: "calendar:week-start", label: "First day of the week" },
  { key: "calendar-mode", label: "Calendar view" },
  { key: "kanban.subtasks", label: "Subtasks on the board" },
  { key: "kanban-list-group", label: "List grouping" },
  { key: "home-shows", label: "Board or calendar on Home" },
  { key: "home:quotes", label: "Core reminds you" },
  { key: "home:cities", label: "Cities on Home" },
  { key: "pages:vim", label: "Vim keys in pages" },
  { key: "pages:vimrc", label: "Vim settings in pages" },
];

const known = new Set(PREFERENCE_KEYS.map((p) => p.key));

function store(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

// readPreferences is this device's preferences that are set, by key.
export function readPreferences(storage: Storage | undefined = store()): Record<string, string> {
  const out: Record<string, string> = {};
  if (!storage) return out;
  for (const { key } of PREFERENCE_KEYS) {
    const v = storage.getItem(key);
    if (v !== null) out[key] = v;
  }
  return out;
}

// applyPreferences writes an export's preferences to this device: only the
// keys this app knows, and only string values. It returns how many it set.
// The page reloads after, so every screen reads them afresh.
export function applyPreferences(data: unknown, storage: Storage | undefined = store()): number {
  if (!storage || !data || typeof data !== "object" || Array.isArray(data)) return 0;
  let n = 0;
  for (const [key, value] of Object.entries(data as Record<string, unknown>)) {
    if (!known.has(key) || typeof value !== "string") continue;
    try {
      storage.setItem(key, value);
      n++;
    } catch {
      // storage full or refused: leave the rest as they are
    }
  }
  return n;
}
