import { type ReactNode, useEffect, useRef, useState } from "react";
import { Trash2 } from "lucide-react";
import { useLocation } from "react-router-dom";
import { Pill } from "@/components/budget/ledger/bottom-sheet";
import { AnotherLine, WordsToUse } from "@/components/home/daily-quote";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { useToday } from "@/hooks/use-today";
import { addQuotes, holdLine, linesOf, saveQuotes, saveTechniques, useQuotes, useReminder, useTechniques } from "@/lib/quotes";
import { TECHNIQUE_GROUPS, TECHNIQUES } from "@/lib/techniques";
import { cn } from "@/lib/utils";
import { SwitchRow } from "@/pages/dashboard/kanban/kanban-settings";

const YOURS = "Yours";
const FIELD = "block w-full resize-none bg-transparent leading-snug text-foreground outline-none [field-sizing:content] placeholder:text-muted-foreground";

// RemindsYouPage is every line behind Home's "Core reminds you": today's, a
// field to add to them, and the list by topic. From lg up today's and the
// field stay on the left while the list scrolls.
export default function RemindsYouPage() {
  const { showToast } = useToast();
  const today = useToday();
  const { line, another } = useReminder(today);
  const quotes = useQuotes();
  const builtIn = useTechniques();
  const [topic, setTopic] = useState<string | null>(null);

  // Every change goes through here, so today's line stays the same through it.
  const change = (save: () => boolean | void, todays = line?.do) => {
    if (todays !== undefined) holdLine(today, todays);
    if (save() !== false) return true;
    showToast("Couldn't save that: this browser is blocking storage.", "error");
    return false;
  };
  const edit = (at: number, text: string) =>
    change(() => saveQuotes(quotes.map((q, i) => (i === at ? text : q))), line?.do === quotes[at] ? text : undefined);
  const remove = (at: number) => {
    const before = quotes;
    const was = line?.do;
    if (change(() => saveQuotes(quotes.filter((_, i) => i !== at)))) {
      showToast("Line removed.", "success", { label: "Undo", onClick: () => change(() => saveQuotes(before), was) });
    }
  };

  const topics = [{ name: YOURS, count: quotes.length }, ...(builtIn ? TECHNIQUE_GROUPS.map((g) => ({ name: g.name, count: g.lines.length })) : [])];
  const shows = (name: string) => topic === null || topic === name;
  return (
    <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-y-8 px-4 py-6 md:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-x-16 lg:py-10">
      <div className="space-y-8 self-start lg:sticky lg:top-10">
        <section aria-labelledby="today-title">
          <div className="-my-2.5 flex items-center gap-1">
            <h1 id="today-title" className="text-sm text-muted-foreground">
              Core reminds you today
            </h1>
            {another && <AnotherLine onClick={another} />}
          </div>
          {line ? (
            <>
              <p data-testid="todays-line" className="mt-2 text-balance text-2xl font-semibold leading-tight tracking-tight wrap-anywhere md:text-3xl">
                {line.do}
              </p>
              <WordsToUse line={line} className="mt-4" />
            </>
          ) : (
            <p className="mt-2 text-muted-foreground">Nothing yet. Add your first line below.</p>
          )}
        </section>
        <AddLines
          onAdd={(text) => {
            const added = change(() => addQuotes(text));
            if (added && topic !== null) setTopic(YOURS);
            return added;
          }}
        />
        <SwitchRow
          id="built-in"
          label="Built-in lines"
          on={builtIn}
          onToggle={() => {
            setTopic(null);
            change(() => saveTechniques(!builtIn));
          }}
        >
          Mixes {TECHNIQUES.length} lines on work, focus, learning, talking and good habits in with yours.
        </SwitchRow>
      </div>

      <div className="min-w-0">
        {builtIn && (
          <div role="group" aria-label="Topic" className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0">
            <Pill on={topic === null} onClick={() => setTopic(null)} className="max-md:h-11">
              All
            </Pill>
            {topics.map((t) => (
              <Pill key={t.name} on={topic === t.name} onClick={() => setTopic(t.name)} className="whitespace-nowrap max-md:h-11">
                {t.name} <span className="font-mono text-[11px] tabular-nums opacity-70">{t.count}</span>
              </Pill>
            ))}
          </div>
        )}
        <div className={cn("space-y-8", builtIn && "mt-6")}>
          {shows(YOURS) && (
            <Topic name={YOURS}>
              {quotes.length === 0 && <li className="py-3 text-muted-foreground">None of your own yet.</li>}
              {/* Newest first, so a line just added is the one on top. */}
              {quotes.map((q, i) => <OwnLine key={`${i}-${q}`} text={q} today={q === line?.do} onEdit={(text) => edit(i, text)} onRemove={() => remove(i)} />).reverse()}
            </Topic>
          )}
          {builtIn &&
            TECHNIQUE_GROUPS.filter((g) => shows(g.name)).map((g) => (
              <Topic key={g.name} name={g.name}>
                {g.lines.map((t) => (
                  <li key={t.do} className="py-3.5">
                    <p className="font-medium leading-snug">
                      {t.do}
                      {t.do === line?.do && <TodayMark />}
                    </p>
                    <WordsToUse line={t} className="mt-1.5 text-sm" />
                  </li>
                ))}
              </Topic>
            ))}
        </div>
      </div>
    </div>
  );
}

const TodayMark = () => <span className="ml-2 whitespace-nowrap text-xs font-medium text-primary">Today</span>;

function Topic({ name, children }: { name: string; children: ReactNode }) {
  return (
    <section aria-label={name}>
      <h2 className="pb-2 text-base font-semibold tracking-tight">{name}</h2>
      <ul className="divide-y divide-border border-y border-border">{children}</ul>
    </section>
  );
}

// AddLines is always there to type in. Enter adds; a pasted list adds one a
// line, so the field grows to show it first.
function AddLines({ onAdd }: { onAdd: (text: string) => boolean }) {
  const { hash } = useLocation();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const count = linesOf(text).length;
  // Home's + opens the page ready to type.
  useEffect(() => {
    if (hash === "#add") field.current?.focus({ preventScroll: true });
  }, [hash]);
  const add = () => {
    if (count > 0 && onAdd(text)) setText("");
    field.current?.focus();
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <label htmlFor="add-lines" className="text-sm font-medium">
        Add your own
      </label>
      <div className="mt-2 flex items-end gap-2 rounded-xl border border-border bg-card p-1.5 transition-colors focus-within:border-ring">
        <textarea
          ref={field}
          id="add-lines"
          rows={1}
          value={text}
          enterKeyHint="done"
          aria-describedby="add-lines-hint"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
            e.preventDefault();
            add();
          }}
          className={cn(FIELD, "max-h-48 min-h-11 px-2.5 py-2.5 text-base")}
        />
        <Button type="submit" className="min-h-11 shrink-0" disabled={count === 0}>
          {count > 1 ? `Add ${count}` : "Add"}
        </Button>
      </div>
      <p id="add-lines-hint" className="mt-2 text-sm text-muted-foreground">
        Paste a list to add several, one a line. Kept on this device.
      </p>
    </form>
  );
}

// OwnLine is one of the owner's: a tap writes in it where it stands. Enter or
// leaving it saves, Escape puts back what was there.
function OwnLine({ text, today, onEdit, onRemove }: { text: string; today: boolean; onEdit: (text: string) => void; onRemove: () => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = () => {
    const next = linesOf(draft ?? "").join(" ");
    setDraft(null);
    if (next && next !== text) onEdit(next);
  };
  return (
    <li className="flex items-start gap-1">
      {draft === null ? (
        <button
          type="button"
          aria-label={`Edit: ${text}`}
          onClick={() => setDraft(text)}
          className="min-h-11 min-w-0 flex-1 cursor-text rounded-md py-3 text-left font-medium leading-snug outline-none wrap-anywhere focus-visible:ring-2 focus-visible:ring-ring"
        >
          {text}
          {today && <TodayMark />}
        </button>
      ) : (
        <textarea
          autoFocus
          rows={1}
          aria-label="Your line"
          value={draft}
          enterKeyHint="done"
          onFocus={(e) => e.target.setSelectionRange(draft.length, draft.length)}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Escape") setDraft(null);
            if (e.key === "Enter") {
              e.preventDefault();
              save();
            }
          }}
          className={cn(FIELD, "min-h-11 min-w-0 flex-1 py-3 font-medium")}
        />
      )}
      <Button variant="ghost" size="icon" className="size-11 shrink-0 text-muted-foreground" aria-label={`Remove: ${text}`} onClick={onRemove}>
        <Trash2 className="size-4" aria-hidden />
      </Button>
    </li>
  );
}
