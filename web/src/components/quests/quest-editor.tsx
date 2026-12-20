import { useState } from "react";
import { Plus, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BottomSheet, Field, Pill, Segmented } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { HoldToConfirm } from "@/components/ui/hold-to-confirm";
import { Input } from "@/components/ui/input";
import { AREAS, EVERY_DAY, MAX_PARTS, fieldsError, partsOf } from "@/lib/quests";
import type { Quest, QuestFields, QuestKind } from "@/types/quest";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAYS = [1, 2, 3, 4, 5];
const same = (a: number[], b: number[]) => a.length === b.length && a.every((d) => b.includes(d));

const KINDS: { id: QuestKind; label: string; hint: string }[] = [
  { id: "plain", label: "Just a quest", hint: "You do it, then tick it." },
  { id: "speak", label: "Speaking game", hint: "Opens the day's speaking game. Finishing it clears the quest." },
  { id: "reflect", label: "Reflect", hint: "Opens a quiet timer with something to look back on." },
];

type Clear = "tick" | "count" | "parts";
// A part as typed: its numbers kept as text, so one can be emptied.
type PartDraft = { name: string; goal: string; unit: string; step: string };
const BLANK_PART: PartDraft = { name: "", goal: "1", unit: "", step: "1" };

// QuestEditor makes a quest from `start`, or changes `quest`.
export function QuestEditor({
  start,
  quest,
  onSave,
  onArchive,
  onDelete,
  onClose,
}: {
  start: QuestFields;
  quest?: Quest;
  onSave: (fields: QuestFields) => void;
  onArchive?: (archived: boolean) => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const [f, setF] = useState<QuestFields>({ ...start });
  const [clear, setClear] = useState<Clear>(partsOf(start).length > 0 ? "parts" : start.goal > 1 ? "count" : "tick");
  const counted = clear === "count";
  const [parts, setParts] = useState<PartDraft[]>(() =>
    partsOf(start).map((p) => ({ name: p.name, goal: String(p.goal), unit: p.unit, step: String(p.step) })),
  );
  const setPart = (i: number, more: Partial<PartDraft>) => setParts((now) => now.map((p, j) => (j === i ? { ...p, ...more } : p)));
  // Number fields are kept as typed, so one can be emptied and retyped.
  const [goal, setGoal] = useState(String(start.goal > 1 ? start.goal : 20));
  const [step, setStep] = useState(String(start.goal > 1 ? start.step : 5));
  const [tried, setTried] = useState(false);
  const set = (more: Partial<QuestFields>) => setF((now) => ({ ...now, ...more }));
  const inParts = clear === "parts" && f.kind === "plain";
  const fields: QuestFields = inParts
    ? {
        ...f,
        goal: parts.length,
        step: 1,
        unit: "",
        parts: parts.map((p) => ({ name: p.name, goal: Number(p.goal), unit: p.unit, step: Number(p.goal) === 1 ? 1 : Number(p.step) })),
      }
    : counted && f.kind === "plain"
      ? { ...f, goal: Number(goal), step: Number(step), parts: [] }
      : { ...f, goal: 1, step: 1, unit: "", parts: [] };
  const error =
    (inParts && parts.length === 0 ? "Add a part, or pick another way to clear it." : null) ??
    fieldsError(fields) ??
    (counted && f.kind === "plain" && fields.goal === 1 ? "Count to 2 or more, or pick Done or not." : null);

  const title = quest ? "Edit quest" : "New quest";
  // The right column holds how it clears and archiving; a game or Reflect
  // being added has neither, so its form stays one column.
  const twoColumns = f.kind === "plain" || (!!quest && !!(onArchive || onDelete));

  return (
    <BottomSheet
      open
      // On a desktop the form is two columns (coregateway#229): what the
      // quest is on the left, how it works on the right.
      wide={twoColumns ? "desktop" : undefined}
      className={twoColumns ? "lg:w-[min(880px,calc(100vw-4rem))]" : undefined}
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
            {quest ? "Save" : "Add quest"}
          </Button>
        </div>
      }
    >
      <div className={cn("flex flex-col gap-5", twoColumns && "lg:grid lg:grid-cols-2 lg:items-start lg:gap-10")}>
        <div className="flex flex-col gap-5">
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
        </div>
        {twoColumns && (
          <div className="flex flex-col gap-5">
            {f.kind === "plain" && (
              <Field label="How you clear it">
                <Segmented
                  label="How you clear it"
                  options={["tick", "count", "parts"] as const}
                  labels={{ tick: "Done or not", count: "Count up to", parts: "In parts" }}
                  value={clear}
                  onChange={(v) => {
                    setClear(v);
                    if (v === "parts" && parts.length === 0) setParts([{ ...BLANK_PART }]);
                  }}
                />
                {inParts && (
                  <div className="grid gap-3 pt-1">
                    <p className="text-[13px] text-muted-foreground">Each part counts on its own; the quest clears when every part does. An amount of 1 is a tick.</p>
                    {parts.map((p, i) => (
                      <fieldset key={i} className="grid gap-2 rounded-lg border border-border p-3" aria-label={`Part ${i + 1}`}>
                        <div className="flex items-center gap-2">
                          <Input
                            aria-label={`Part ${i + 1} name`}
                            value={p.name}
                            maxLength={40}
                            placeholder={i === 0 ? "Push-ups" : "Name"}
                            onChange={(e) => setPart(i, { name: e.target.value })}
                            className="h-11 flex-1 text-base"
                            autoComplete="off"
                          />
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-11 shrink-0 text-muted-foreground"
                            aria-label={`Remove ${p.name.trim() || `part ${i + 1}`}`}
                            onClick={() => setParts((now) => now.filter((_, j) => j !== i))}
                          >
                            <X className="h-4 w-4" aria-hidden />
                          </Button>
                        </div>
                        <div className="grid grid-cols-3 gap-2">
                          <label className="grid gap-1 text-[13px] text-muted-foreground">
                            Amount
                            <Input inputMode="numeric" value={p.goal} onChange={(e) => setPart(i, { goal: e.target.value.replace(/\D/g, "") })} className="h-11 font-mono text-base text-foreground" />
                          </label>
                          {Number(p.goal) > 1 && (
                            <>
                              <label className="grid gap-1 text-[13px] text-muted-foreground">
                                Of what
                                <Input value={p.unit} maxLength={16} placeholder="reps" onChange={(e) => setPart(i, { unit: e.target.value })} className="h-11 text-base text-foreground" autoCapitalize="off" />
                              </label>
                              <label className="grid gap-1 text-[13px] text-muted-foreground">
                                Each tap adds
                                <Input inputMode="numeric" value={p.step} onChange={(e) => setPart(i, { step: e.target.value.replace(/\D/g, "") })} className="h-11 font-mono text-base text-foreground" />
                              </label>
                            </>
                          )}
                        </div>
                      </fieldset>
                    ))}
                    {parts.length < MAX_PARTS && (
                      <Button variant="ghost" className="-ml-3 min-h-11 justify-self-start text-primary" onClick={() => setParts((now) => [...now, { ...BLANK_PART }])}>
                        <Plus className="h-4 w-4" aria-hidden /> Add a part
                      </Button>
                    )}
                  </div>
                )}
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
          </div>
        )}
      </div>
    </BottomSheet>
  );
}
