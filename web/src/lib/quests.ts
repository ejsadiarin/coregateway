import { apiBaseUrl } from "@/lib/api";
import { addDays, weekdayOf } from "@/lib/daily";
import { newId } from "@/lib/new-id";
import { ordered, outboxKey, type OutboxItem } from "@/lib/outbox";
import type { Quest, QuestArea, QuestDay, QuestFields, QuestPart, QuestSummary } from "@/types/quest";

// Quests (coregateway#209): what they are today, and their writes through
// the Outbox queue (ADR-0009). A day's progress is sent as its total and
// one queue item holds it, so taps made offline send once, as they ended.

export const QUESTS_PATH = "/api/coreban/quests";

export const questKeys = {
  all: ["quests"] as const,
  list: () => [...questKeys.all, "list"] as const,
  summary: () => [...questKeys.all, "summary"] as const,
};

async function read<T>(path: string, what: string): Promise<T> {
  const res = await fetch(`${apiBaseUrl}${path}`, { credentials: "include" });
  if (!res.ok) throw new Error(`Couldn't load ${what} (error ${res.status}).`);
  return res.json();
}

export const fetchQuests = () => read<Quest[]>(`${QUESTS_PATH}?archived=include`, "your quests");
export const fetchQuestSummary = () => read<QuestSummary>(`${QUESTS_PATH}/summary?days=30`, "your last 30 days");

export const AREAS: { id: QuestArea; label: string }[] = [
  { id: "body", label: "Body" },
  { id: "voice", label: "Voice" },
  { id: "mind", label: "Mind" },
  { id: "craft", label: "Craft" },
];
export const areaLabel = (area: QuestArea) => AREAS.find((a) => a.id === area)?.label ?? area;

export const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];
const SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// daysText says which days a quest comes round.
export function daysText(days: number[]): string {
  const set = [...days].sort((a, b) => a - b);
  const key = set.join("");
  if (key === "1234567") return "Every day";
  if (key === "12345") return "Weekdays";
  if (key === "67") return "Weekends";
  return set.map((d) => SHORT[d - 1]).join(", ");
}

export const isOn = (q: Quest, date: string) =>
  !q.archived_at && q.starts_on <= date && q.days.includes(weekdayOf(date));

export const questsOn = (quests: Quest[], date: string) => quests.filter((q) => isOn(q, date));

export const MAX_PARTS = 6;

// partsOf is a quest's parts; [] for a quest with one counter.
export const partsOf = (q: Pick<QuestFields, "parts">): QuestPart[] => q.parts ?? [];
export const hasParts = (q: Pick<QuestFields, "parts">) => partsOf(q).length > 0;

// countsOn is each part's count on a date, one per part.
export function countsOn(q: Quest, date: string): number[] {
  const written = q.recent.find((d) => d.date === date)?.parts ?? [];
  return partsOf(q).map((_, i) => written[i] ?? 0);
}

// tally is how many parts reached their goal.
export const tally = (parts: QuestPart[], counts: number[]) => parts.filter((p, i) => (counts[i] ?? 0) >= p.goal).length;

// partTap is a part's count after a tap: a tick done or undone, or a
// counted one a step further (past its goal too: 140 push-ups were done).
export function partTap(p: QuestPart, count: number, by: 1 | -1 = 1): number {
  if (p.goal === 1) return count >= 1 ? 0 : 1;
  return Math.max(0, count + by * p.step);
}

// dayOf is how far a quest got on a date. Today's goal is the quest's own,
// which an edit made offline may have just changed; a quest with parts is
// as far as its parts that reached their goal.
export function dayOf(q: Quest, date: string): QuestDay {
  const written = q.recent.find((d) => d.date === date);
  if (hasParts(q)) {
    const parts = countsOn(q, date);
    return { date, progress: tally(partsOf(q), parts), goal: partsOf(q).length, parts };
  }
  return { date, progress: written?.progress ?? 0, goal: q.goal };
}

export const isCleared = (q: Quest, date: string) => {
  const d = dayOf(q, date);
  return d.progress >= d.goal;
};

// A quest that is ticked rather than counted.
export const isTick = (q: Pick<QuestFields, "goal">) => q.goal === 1;

// afterTap is the progress a tap on a quest's check gives: a tick done or
// undone, or a counted one a step further, or a step back once cleared.
export function afterTap(q: Quest, date: string): number {
  const { progress } = dayOf(q, date);
  if (progress >= q.goal) return Math.max(0, q.goal - q.step);
  return Math.min(q.goal, progress + q.step);
}

// partsLeft says what a quest with parts still has to go today.
export function partsLeft(q: Quest, date: string): string {
  const counts = countsOn(q, date);
  return partsOf(q)
    .map((p, i) => ({ p, left: p.goal - counts[i] }))
    .filter(({ left }) => left > 0)
    .map(({ p, left }) => (p.goal === 1 ? p.name : `${p.name} ${left}`))
    .join(" · ");
}

const URL_IN = /https?:\/\/[^\s]+/i;

// linkOf is the first web link in a quest's note (its guide), or null.
export function linkOf(detail: string): string | null {
  const m = detail.match(URL_IN);
  if (!m) return null;
  const url = m[0].replace(/[).,;:!?]+$/, "");
  try {
    return new URL(url).toString();
  } catch {
    return null;
  }
}

// noteText is a quest's note without its link, which a button opens.
export const noteText = (detail: string) =>
  detail.replace(URL_IN, "").replace(/\s{2,}/g, " ").replace(/[\s:–—-]+$/, "").trim();

export function progressText(q: Quest, date: string): string {
  const d = dayOf(q, date);
  return `${d.progress}/${d.goal}${q.unit ? ` ${q.unit}` : ""}`;
}

// The five quests offered to someone with none, each editable first.
export const STARTERS: QuestFields[] = [
  {
    title: "Move",
    detail: "A workout, or a 20-minute walk on rest days",
    area: "body", kind: "plain", days: EVERY_DAY, goal: 1, unit: "", step: 1,
  },
  {
    title: "Articulation practice",
    detail: "One speaking game, out loud",
    area: "voice", kind: "speak", days: EVERY_DAY, goal: 1, unit: "", step: 1,
  },
  {
    title: "Reflect",
    detail: "Lie down and look back on the day",
    area: "mind", kind: "reflect", days: EVERY_DAY, goal: 1, unit: "", step: 1,
  },
  {
    title: "Learn",
    detail: "System design, Linux, Kubernetes or caching",
    area: "craft", kind: "plain", days: EVERY_DAY, goal: 20, unit: "min", step: 5,
  },
  {
    title: "Build",
    detail: "25 focused minutes on something of your own",
    area: "craft", kind: "plain", days: EVERY_DAY, goal: 1, unit: "", step: 1,
  },
];

export const EXTRAS: QuestFields[] = [
  {
    title: "Share one thing you did",
    detail: "Tell your team, your manager or a friend",
    area: "voice", kind: "plain", days: [5], goal: 1, unit: "", step: 1,
  },
  {
    title: "Revisit the backlog",
    detail: "Pick one item: do it, plan it or drop it",
    area: "craft", kind: "plain", days: [7], goal: 1, unit: "", step: 1,
  },
  {
    title: "Review one job opening",
    detail: "Read it closely, and apply if it fits",
    area: "craft", kind: "plain", days: [6], goal: 1, unit: "", step: 1,
  },
  {
    title: "Read",
    detail: "A book, not a feed",
    area: "mind", kind: "plain", days: EVERY_DAY, goal: 20, unit: "min", step: 5,
  },
  {
    title: "Sleep on time",
    detail: "Phone down at the hour you chose",
    area: "body", kind: "plain", days: [1, 2, 3, 4, 7], goal: 1, unit: "", step: 1,
  },
];

export const BLANK: QuestFields = {
  title: "", detail: "", area: "craft", kind: "plain", days: EVERY_DAY, goal: 1, unit: "", step: 1,
};

// fieldsError is why fields can't be saved, in words, or null.
export function fieldsError(f: QuestFields): string | null {
  if (!f.title.trim()) return "Give the quest a name.";
  if (f.days.length === 0) return "Pick at least one day.";
  if (f.parts && f.parts.length > MAX_PARTS) return `A quest can have up to ${MAX_PARTS} parts.`;
  for (const p of f.parts ?? []) {
    if (!p.name.trim()) return "Give each part a name.";
    if (!Number.isInteger(p.goal) || p.goal < 1 || p.goal > 100_000) return `${p.name.trim()}: the amount must be a whole number from 1.`;
    if (!Number.isInteger(p.step) || p.step < 1 || p.step > p.goal) return `${p.name.trim()}: each tap must add at least 1, and no more than the amount.`;
  }
  if (hasParts(f)) return null;
  if (!Number.isInteger(f.goal) || f.goal < 1 || f.goal > 100_000) return "The amount must be a whole number from 1.";
  if (!Number.isInteger(f.step) || f.step < 1 || f.step > f.goal) return "Each tap must add at least 1, and no more than the amount.";
  return null;
}

export interface QuestShows {
  quest: Quest;
}

interface Made {
  account: string;
  now: Date;
  seq: number;
}

function item(
  { account, now, seq }: Made,
  id: string,
  quest: Quest,
  rest: Pick<OutboxItem, "kind" | "method" | "path" | "body"> & { after?: string[] },
): OutboxItem {
  return {
    key: outboxKey(account, id),
    id,
    account,
    shows: { quest } satisfies QuestShows,
    made_at: now.toISOString(),
    seq,
    state: "waiting",
    attempts: 0,
    ...rest,
    after: rest.after ?? [quest.id],
  };
}

const trimmedPart = (p: QuestPart): QuestPart => ({
  name: p.name.trim(), goal: p.goal, unit: p.goal === 1 ? "" : p.unit.trim(), step: p.goal === 1 ? 1 : p.step,
});

// trimmed is fields as coreban keeps them: a quest with parts counts its
// parts, with no unit of its own.
const trimmed = (f: QuestFields): QuestFields => {
  const parts = partsOf(f).map(trimmedPart);
  const base = { title: f.title.trim(), detail: f.detail.trim(), area: f.area, kind: f.kind, days: f.days, parts };
  if (parts.length > 0) return { ...base, goal: parts.length, unit: "", step: 1 };
  return { ...base, goal: f.goal, unit: f.goal === 1 ? "" : f.unit.trim(), step: f.step };
};

// newQuest is a quest as it shows before coreban has it.
export function newQuest(f: QuestFields, position: number, date: string, now: Date, id = newId()): Quest {
  const at = now.toISOString();
  return { ...trimmed(f), id, position, starts_on: date, archived_at: null, recent: [], created_at: at, updated_at: at };
}

export function questCreateItem(made: Made, quest: Quest): OutboxItem {
  const { title, detail, area, kind, days, goal, unit, step, position, id } = quest;
  const parts = partsOf(quest);
  return item(made, id, quest, {
    kind: "quest",
    method: "POST",
    path: QUESTS_PATH,
    body: { id, title, detail, area, kind, days, goal, unit, step, ...(parts.length > 0 && { parts }), position, edited_at: made.now.toISOString() },
    after: [],
  });
}

export type QuestEdit = Partial<QuestFields> & { position?: number; archived?: boolean };

// changesOf is only what differs, so an edit here never undoes one made to
// another field elsewhere. A goal travels with its unit and step.
export function changesOf(quest: Quest, fields: QuestFields): QuestEdit {
  const to = trimmed(fields);
  const out: QuestEdit = {};
  if (to.title !== quest.title) out.title = to.title;
  if (to.detail !== quest.detail) out.detail = to.detail;
  if (to.area !== quest.area) out.area = to.area;
  if (to.kind !== quest.kind) out.kind = to.kind;
  if ([...to.days].sort().join() !== [...quest.days].sort().join()) out.days = [...to.days].sort((a, b) => a - b);
  const partsMoved = JSON.stringify(partsOf(to)) !== JSON.stringify(partsOf(quest));
  if (to.goal !== quest.goal || to.unit !== quest.unit || to.step !== quest.step || partsMoved) {
    out.goal = to.goal;
    out.unit = to.unit;
    out.step = to.step;
    if (partsMoved) out.parts = partsOf(to);
  }
  return out;
}

export function questEditItem(made: Made, quest: Quest, edit: QuestEdit): OutboxItem {
  return item(made, `${quest.id}:edit:${made.seq}:${newId()}`, quest, {
    kind: "quest-edit",
    method: "PATCH",
    path: `${QUESTS_PATH}/${quest.id}`,
    body: { ...edit, edited_at: made.now.toISOString() },
  });
}

export function questDeleteItem(made: Made, quest: Quest): OutboxItem {
  return item(made, `${quest.id}:delete:${made.seq}:${newId()}`, quest, {
    kind: "quest-delete",
    method: "DELETE",
    path: `${QUESTS_PATH}/${quest.id}`,
    body: {},
  });
}

// questDayItem sets a quest's progress on a date, or for a quest with parts
// each part's count. Its key is the day, so a newer tap takes the place of
// one still waiting.
export function questDayItem(made: Made, quest: Quest, date: string, progress: number, parts?: number[]): OutboxItem {
  return item(made, `${quest.id}:day:${date}`, quest, {
    kind: "quest-day",
    method: "PUT",
    path: `${QUESTS_PATH}/${quest.id}/days/${date}`,
    body: { progress, ...(parts && { parts }), edited_at: made.now.toISOString() },
  });
}

const withDay = (q: Quest, date: string, progress: number, parts?: number[]): Quest => ({
  ...q,
  recent: [...q.recent.filter((d) => d.date !== date), { date, progress, goal: q.goal, ...(parts && { parts }) }].sort(
    (a, b) => (a.date < b.date ? -1 : 1),
  ),
});

// withQueuedQuests applies the queue's writes to the quests coreban last
// gave, in their order. A write coreban refused didn't happen, but marks
// its quest so the owner can see why.
export function withQueuedQuests(quests: Quest[] | undefined, items: OutboxItem[]): Quest[] | undefined {
  const writes = ordered(items).filter((i) => i.kind === "quest" || i.kind.startsWith("quest-"));
  if (writes.length === 0) return quests;
  let list = [...(quests ?? [])];
  for (const i of writes) {
    const { quest } = i.shows as QuestShows;
    const queued = { state: i.state, ...(i.reason && { reason: i.reason }) };
    const change = (f: (q: Quest) => Quest) => {
      list = list.map((q) => (q.id === quest.id ? { ...f(q), queued } : q));
    };
    if (i.kind === "quest") {
      if (!list.some((q) => q.id === quest.id)) list.push({ ...quest, queued });
    } else if (i.state === "refused") {
      change((q) => q);
    } else if (i.kind === "quest-delete") {
      list = list.filter((q) => q.id !== quest.id);
    } else if (i.kind === "quest-day") {
      const date = i.path.slice(i.path.lastIndexOf("/") + 1);
      const { progress, parts } = i.body as { progress: number; parts?: number[] };
      change((q) => withDay(q, date, progress, parts));
    } else {
      const { archived, edited_at, ...fields } = i.body as QuestEdit & { edited_at: string };
      change((q) => ({
        ...q,
        ...fields,
        ...(archived !== undefined && { archived_at: archived ? edited_at : null }),
      }));
    }
  }
  return list.sort((a, b) => a.position - b.position);
}

// positionBetween is where a quest goes to sit at index among the others.
export function positionBetween(others: Quest[], index: number): number {
  const before = others[index - 1]?.position;
  const after = others[index]?.position;
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}

// streakText says a streak worth saying.
export const streakText = (days: number) => (days === 1 ? "1 day" : `${days} days`);

// withToday puts what this device knows of today into the summary coreban
// last gave, so the page moves with a tap made offline.
export function withToday(summary: QuestSummary, quests: Quest[], date: string): QuestSummary {
  const today = questsOn(quests, date);
  const now = { date, scheduled: today.length, cleared: today.filter((q) => isCleared(q, date)).length };
  const days = summary.days.filter((d) => d.date < date && d.date >= addDays(date, -29));
  // Dates coreban hasn't summed up yet, such as after a night offline.
  for (let d = addDays(days.at(-1)?.date ?? addDays(date, -30), 1); d < date; d = addDays(d, 1)) {
    const on = questsOn(quests, d);
    days.push({ date: d, scheduled: on.length, cleared: on.filter((q) => isCleared(q, d)).length });
  }
  return { ...summary, to: date, from: days[0]?.date ?? date, days: [...days, now] };
}
