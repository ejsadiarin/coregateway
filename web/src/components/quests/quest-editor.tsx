import { useState } from "react";
import { BottomSheet, Field, Pill, Segmented } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Input } from "@/components/ui/input";
import { AREAS, EVERY_DAY, fieldsError } from "@/lib/quests";
import type { Quest, QuestFields, QuestKind } from "@/types/quest";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAYS = [1, 2, 3, 4, 5];
const same = (a: number[], b: number[]) => a.length === b.length && a.every((d) => b.includes(d));

const KINDS: { id: QuestKind; label: string; hint: string }[] = [
  { id: "plain", label: "Just a quest", hint: "You do it, then tick it." },
  { id: "speak", label: "Speaking game", hint: "Opens the day's speaking game. Finishing it clears the quest." },
  { id: "reflect", label: "Reflect", hint: "Opens a quiet timer with something to look back on." },
];

// QuestEditor makes a quest from `start`, or changes `quest`.
export function QuestEditor({
  start,
  quest,
  offered = false,
  onSave,
  onArchive,
  onDelete,
  onClose,
}: {
  start: QuestFields;
  quest?: Quest;
  // Changes a starting quest before it is added.
  offered?: boolean;
  onSave: (fields: QuestFields) => void;
  onArchive?: (archived: boolean) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [f, setF] = useState<QuestFields>({ ...start });
  const [counted, setCounted] = useState(start.goal > 1);
  // Number fields are kept as typed, so one can be emptied and retyped.
  const [goal, setGoal] = useState(String(start.goal > 1 ? start.goal : 20));
  const [step, setStep] = useState(String(start.goal > 1 ? start.step : 5));
  const [tried, setTried] = useState(false);
  const set = (more: Partial<QuestFields>) => setF((now) => ({ ...now, ...more }));
  const fields: QuestFields =
    counted && f.kind === "plain" ? { ...f, goal: Number(goal), step: Number(step) } : { ...f, goal: 1, step: 1, unit: "" };
  const error = fieldsError(fields) ?? (counted && f.kind === "plain" && fields.goal === 1 ? "Count to 2 or more, or pick Done or not." : null);

  const title = quest || offered ? "Edit quest" : "New quest";

  return (
    <BottomSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={title}
      header={<h2 className="text-lg font-semibold tracking-tight">{title}</h2>}
      footer={
        <div className="grid gap-2">
          {tried && error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <Button
            className="h-12 w-full text-base"
            onClick={() => {
              setTried(true);
              if (error) return;
              onSave(fields);
            }}
          >
            {quest || offered ? "Save" : "Add quest"}
          </Button>
        </div>
      }
    >
      <Field label="Name" htmlFor="quest-title">
        <Input id="quest-title" value={f.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} className="h-12 text-base" autoComplete="off" />
      </Field>
      <Field label="Note (optional)" htmlFor="quest-detail">
        <Input id="quest-detail" value={f.detail} maxLength={300} onChange={(e) => set({ detail: e.target.value })} className="h-12 text-base" autoComplete="off" />
      </Field>
      <Field label="Area of your life">
        <Segmented label="Area of your life" options={AREAS.map((a) => a.id)} value={f.area} onChange={(area) => set({ area })} />
      </Field>
      <Field
        label="Days"
        aside={
          <div className="flex gap-1">
            <button type="button" className="min-h-9 px-2 text-[13px] text-primary" onClick={() => set({ days: same(f.days, EVERY_DAY) ? WEEKDAYS : EVERY_DAY })}>
              {same(f.days, EVERY_DAY) ? "Weekdays" : "Every day"}
            </button>
          </div>
        }
      >
        <div className="flex justify-between gap-1" role="group" aria-label="Days">
          {DAY_NAMES.map((name, i) => {
            const on = f.days.includes(i + 1);
            return (
              <Pill
                key={name}
                on={on}
                aria-label={name}
                onClick={() => set({ days: on ? f.days.filter((d) => d !== i + 1) : [...f.days, i + 1].sort() })}
                className="size-11 justify-center px-0"
              >
                {name[0]}
              </Pill>
            );
          })}
        </div>
      </Field>
      <Field label="What it opens">
        <div className="flex flex-wrap gap-2" role="group" aria-label="What it opens">
          {KINDS.map((k) => (
            <Pill key={k.id} on={f.kind === k.id} onClick={() => set({ kind: k.id })} className="h-11">
              {k.label}
            </Pill>
          ))}
        </div>
        <p className="text-[13px] text-muted-foreground">{KINDS.find((k) => k.id === f.kind)!.hint}</p>
      </Field>
      {f.kind === "plain" && (
        <Field label="How you clear it">
          <Segmented
            label="How you clear it"
            options={["tick", "count"] as const}
            labels={{ tick: "Done or not", count: "Count up to" }}
            value={counted ? "count" : "tick"}
            onChange={(v) => setCounted(v === "count")}
          />
          {counted && (
            <div className="grid grid-cols-3 gap-2 pt-1">
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                Amount
                <Input inputMode="numeric" value={goal} onChange={(e) => setGoal(e.target.value.replace(/\D/g, ""))} className="h-12 font-mono text-base text-foreground" />
              </label>
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                Of what
                <Input value={f.unit} maxLength={16} placeholder="min" onChange={(e) => set({ unit: e.target.value })} className="h-12 text-base text-foreground" autoCapitalize="off" />
              </label>
              <label className="grid gap-1 text-[13px] text-muted-foreground">
                Each tap adds
                <Input inputMode="numeric" value={step} onChange={(e) => setStep(e.target.value.replace(/\D/g, ""))} className="h-12 font-mono text-base text-foreground" />
              </label>
            </div>
          )}
        </Field>
      )}
      {quest && (onArchive || onDelete) && (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {onArchive && (
            <Button variant="outline" className="min-h-11" onClick={() => onArchive(!quest.archived_at)}>
              {quest.archived_at ? "Bring back" : "Archive"}
            </Button>
          )}
          {onDelete && (
            <HoldToConfirm onConfirm={onDelete} className="min-h-11">
              Hold to delete
            </HoldToConfirm>
          )}
          <p className="w-full text-[13px] text-muted-foreground">Archiving keeps its history on Status. Deleting removes it.</p>
        </div>
      )}
    </BottomSheet>
  );
}
