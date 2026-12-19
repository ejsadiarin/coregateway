// A quest (coregateway#209, coreban's internal/quest): something the owner
// means to do on set weekdays. A goal of 1 with no unit is done or not done;
// otherwise progress counts up to the goal by step.
export type QuestArea = "body" | "voice" | "mind" | "craft";

// What opening a quest does: nothing more, a speaking game, or a quiet timer
// to look back.
export type QuestKind = "plain" | "speak" | "reflect";

export interface QuestDay {
  // The date in the owner's timezone, YYYY-MM-DD.
  date: string;
  progress: number;
  goal: number;
  // Each part's count that day, for a quest with parts.
  parts?: number[];
}

// One counter of a quest with parts (coregateway#223), such as "Push-ups,
// 100 reps, by 10". A goal of 1 is ticked.
export interface QuestPart {
  name: string;
  goal: number;
  unit: string;
  step: number;
}

export interface QuestFields {
  title: string;
  detail: string;
  area: QuestArea;
  kind: QuestKind;
  // ISO weekday numbers: Monday is 1.
  days: number[];
  goal: number;
  unit: string;
  step: number;
  // Its counters, when it has them: then the goal is how many there are,
  // and the quest clears when each reaches its own.
  parts?: QuestPart[];
}

export interface Quest extends QuestFields {
  id: string;
  position: number;
  starts_on: string;
  archived_at: string | null;
  // The days written in the last 30, oldest first.
  recent: QuestDay[];
  created_at: string;
  updated_at: string;
  // Set on this device for one with a write still in the Outbox queue.
  queued?: { state: "waiting" | "refused"; reason?: string };
}

export interface QuestSummary {
  from: string;
  to: string;
  days: { date: string; scheduled: number; cleared: number }[];
  areas: { area: QuestArea; scheduled: number; cleared: number }[];
  streaks: { id: string; title: string; days: number }[];
}
