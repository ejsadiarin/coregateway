import { useId, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  describeOffset,
  presetsFor,
  sameOffset,
  type DueOffset,
  type EditorDue,
} from "@/lib/due-reminders";

// DueReminderMenu is the one way to add a reminder to a card: the usual
// times before its due, a custom one, and (where given) another time or a
// repeating reminder. chosen offsets are greyed out.
export function DueReminderMenu({
  due,
  chosen = [],
  onPick,
  onCustom,
  onPickTime,
  onOther,
  children,
}: {
  due: EditorDue;
  chosen?: DueOffset[];
  onPick: (offset: DueOffset) => void;
  onCustom: () => void;
  onPickTime: () => void;
  onOther?: () => void;
  children: ReactNode;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{children}</DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Before the due</DropdownMenuLabel>
        {presetsFor(due).map((o) => (
          <DropdownMenuItem
            key={describeOffset(o)}
            className="min-h-11 md:min-h-8"
            disabled={chosen.some((c) => sameOffset(c, o))}
            onSelect={() => onPick(o)}
          >
            {describeOffset(o)}
          </DropdownMenuItem>
        ))}
        <DropdownMenuItem className="min-h-11 md:min-h-8" onSelect={onCustom}>
          Custom…
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="min-h-11 md:min-h-8" onSelect={onPickTime}>
          Pick a date and time…
        </DropdownMenuItem>
        {onOther && (
          <>
            <DropdownMenuItem className="min-h-11 md:min-h-8" onSelect={onOther}>
              Another time or repeating…
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type Unit = "minutes" | "hours" | "days" | "weeks";
const unitMinutes: Record<Unit, number> = { minutes: 1, hours: 60, days: 1440, weeks: 10080 };

// CustomOffsetForm picks a reminder before the due that the presets don't
// have: so many minutes, hours, days or weeks before a timed due, or so many
// days before a day's due at a time of day (0 is the day itself).
export function CustomOffsetForm({
  due,
  onAdd,
  onCancel,
  pending = false,
}: {
  due: EditorDue;
  onAdd: (offset: DueOffset) => void;
  onCancel: () => void;
  pending?: boolean;
}) {
  const id = useId();
  const timed = due.kind === "at";
  const [amount, setAmount] = useState(timed ? "15" : "0");
  const [unit, setUnit] = useState<Unit>("minutes");
  const [time, setTime] = useState(timed ? "" : "09:00");
  const n = Number(amount);
  const valid = Number.isInteger(n) && n >= 0 && n <= 365 * (timed ? 1440 : 1) && (timed || /^\d\d:\d\d$/.test(time));
  const add = () => {
    if (valid && !pending) onAdd(timed ? { minutes: n * unitMinutes[unit] } : { days: n, time });
  };

  // A group, not a form: it sits inside the new card's form and the card
  // editor, so Enter here adds the reminder rather than submitting those.
  return (
    <div
      role="group"
      aria-label="Custom reminder before the due"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 pl-3"
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          e.stopPropagation();
          add();
        }
      }}
    >
      <label htmlFor={`${id}-amount`} className="sr-only">
        {timed ? "How long before the due" : "Days before the due"}
      </label>
      <Input
        id={`${id}-amount`}
        type="number"
        inputMode="numeric"
        min={0}
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        className="min-h-11 w-20 font-mono tabular-nums md:min-h-8"
      />
      {timed ? (
        <>
          <Select value={unit} onValueChange={(v) => setUnit(v as Unit)}>
            <SelectTrigger className="min-h-11 w-28 md:min-h-8" aria-label="Unit">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(unitMinutes) as Unit[]).map((u) => (
                <SelectItem key={u} value={u}>
                  {u}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <span className="text-sm text-muted-foreground">before</span>
        </>
      ) : (
        <>
          <span className="text-sm text-muted-foreground">days before, at</span>
          <label htmlFor={`${id}-time`} className="sr-only">
            Time of day
          </label>
          <Input
            id={`${id}-time`}
            type="time"
            required
            value={time}
            onChange={(e) => setTime(e.target.value)}
            className="min-h-11 w-32 font-mono tabular-nums md:min-h-8"
          />
        </>
      )}
      <div className="ml-auto flex gap-1">
        <Button type="button" variant="ghost" className="min-h-11 text-xs md:min-h-8" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" className="min-h-11 text-xs md:min-h-8" disabled={!valid || pending} onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}

// PickTimeForm picks a reminder's date and time outright, starting from the
// due (its moment, or 09:00 on its day). A group, not a form, for the same
// reason as CustomOffsetForm.
export function PickTimeForm({
  due,
  onAdd,
  onCancel,
  pending = false,
}: {
  due: EditorDue;
  onAdd: (offset: DueOffset) => void;
  onCancel: () => void;
  pending?: boolean;
}) {
  const id = useId();
  const [at, setAt] = useState(due.kind === "at" ? due.value.slice(0, 16) : `${due.value.slice(0, 10)}T09:00`);
  const valid = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(at);
  const add = () => {
    if (valid && !pending) onAdd({ at });
  };

  return (
    <div
      role="group"
      aria-label="Reminder at a date and time"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 pl-3"
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) {
          e.preventDefault();
          e.stopPropagation();
          add();
        }
      }}
    >
      <label htmlFor={`${id}-at`} className="text-sm text-muted-foreground">
        Remind at
      </label>
      <Input
        id={`${id}-at`}
        type="datetime-local"
        required
        value={at}
        onChange={(e) => setAt(e.target.value)}
        className="min-h-11 w-auto font-mono tabular-nums md:min-h-8"
      />
      <div className="ml-auto flex gap-1">
        <Button type="button" variant="ghost" className="min-h-11 text-xs md:min-h-8" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" className="min-h-11 text-xs md:min-h-8" disabled={!valid || pending} onClick={add}>
          Add
        </Button>
      </div>
    </div>
  );
}
