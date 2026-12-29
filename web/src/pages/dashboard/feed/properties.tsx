import { useEffect, useId, useState } from "react";
import { format } from "date-fns";
import { TableProperties, X } from "lucide-react";
import { TAG_RULE, validTag } from "@/lib/journal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

// The properties of a journal entry (coregateway#177) or a page (#299).
// Both screens open with them folded into one quiet line under the title;
// the icon at its far right shows and hides the box that edits them
// (useProperties).

// PropertiesLine is the line under the title: when, how it is saved, its
// tags and the icon. Without onToggle there is no icon.
export function PropertiesLine({
  when,
  timed = true,
  status,
  statusClassName,
  tags,
  open = false,
  onToggle,
}: {
  when: Date | null;
  // Whether when has a time, not only a day.
  timed?: boolean;
  status?: string;
  statusClassName?: string;
  tags: string[];
  open?: boolean;
  onToggle?: () => void;
}) {
  return (
    <div className="mt-1 flex items-start gap-2 text-muted-foreground">
      <div className="flex min-h-11 min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1 py-1">
        <p className="flex flex-wrap items-center gap-x-2 font-mono text-[10px] uppercase tabular-nums tracking-[0.18em]">
          {when && (
            <time dateTime={format(when, timed ? "yyyy-MM-dd'T'HH:mm" : "yyyy-MM-dd")}>
              {format(when, timed ? "MMM d, yyyy · h:mm a" : "MMM d, yyyy")}
            </time>
          )}
          {when && status && <span aria-hidden>·</span>}
          {status && (
            <span role="status" className={statusClassName}>
              {status}
            </span>
          )}
        </p>
        {tags.length > 0 && (
          <ul aria-label="Tags" className="flex min-w-0 flex-wrap gap-x-2 text-xs">
            {tags.map((t) => (
              <li key={t} className="break-all">
                #{t}
              </li>
            ))}
          </ul>
        )}
      </div>
      {onToggle && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn("h-11 w-11 shrink-0", open && "bg-muted text-foreground")}
          aria-label="Properties"
          aria-expanded={open}
          onClick={onToggle}
        >
          <TableProperties className="h-5 w-5" aria-hidden />
        </Button>
      )}
    </div>
  );
}

// PropertiesBox edits the date and tags, as Obsidian's properties show
// them, and the whole front matter as text for the rest (id, aliases and
// any other key). Each change is handed up as soon as it's made.
export function PropertiesBox({
  hidden,
  date,
  tags,
  inner,
  knownTags,
  onDate,
  onTags,
  onInner,
}: {
  hidden: boolean;
  // YYYY-MM-DDTHH:mm, or "".
  date: string;
  tags: string[];
  // The front matter as written, between its --- lines.
  inner: string;
  knownTags: string[];
  onDate: (wall: string) => void;
  onTags: (tags: string[]) => void;
  onInner: (inner: string) => void;
}) {
  const ids = useId();
  const [when, setWhen] = useState(date);
  useEffect(() => setWhen(date), [date]);
  const [tag, setTag] = useState("");
  const [tagError, setTagError] = useState("");
  const [asText, setAsText] = useState<string | null>(null);

  const commitDate = () => {
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(when) && when !== date) onDate(when);
    else setWhen(date);
  };

  const addTag = () => {
    const t = tag.trim().replace(/^#/, "");
    if (!t) return;
    if (!validTag(t)) {
      setTagError(TAG_RULE);
      return;
    }
    setTagError("");
    setTag("");
    if (!tags.some((x) => x.toLowerCase() === t.toLowerCase())) onTags([...tags, t]);
  };

  const suggestions = knownTags.filter((k) => !tags.some((t) => t.toLowerCase() === k.toLowerCase()));

  return (
    <section aria-label="Properties" hidden={hidden} className="mt-2 rounded-lg border border-border px-3 py-2 text-sm">
      <div className="grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-2">
        <label htmlFor={`${ids}-date`} className="text-muted-foreground">
          Date
        </label>
        <Input
          id={`${ids}-date`}
          type="datetime-local"
          step={60}
          value={when}
          onChange={(e) => setWhen(e.target.value)}
          onBlur={commitDate}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commitDate();
            }
          }}
          className="min-h-11 w-full max-w-64 tabular-nums"
        />

        <label htmlFor={`${ids}-tag`} className="self-start pt-3 text-muted-foreground">
          Tags
        </label>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 py-1">
          {tags.map((t) => (
            <span key={t} className="inline-flex items-center gap-0.5 rounded bg-muted py-0.5 pl-1.5 text-[13px]">
              #{t}
              <button
                type="button"
                aria-label={`Remove tag ${t}`}
                className="grid h-8 w-8 place-items-center rounded text-muted-foreground hover:text-foreground"
                onClick={() => onTags(tags.filter((x) => x !== t))}
              >
                <X className="h-3.5 w-3.5" aria-hidden />
              </button>
            </span>
          ))}
          <input
            id={`${ids}-tag`}
            list={`${ids}-known`}
            value={tag}
            onChange={(e) => {
              setTag(e.target.value);
              setTagError("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === ",") {
                e.preventDefault();
                addTag();
              } else if (e.key === "Backspace" && !tag && tags.length) {
                onTags(tags.slice(0, -1));
              }
            }}
            onBlur={addTag}
            placeholder="Add a tag"
            aria-describedby={tagError ? `${ids}-tag-error` : undefined}
            className="min-h-9 min-w-28 flex-1 bg-transparent outline-none placeholder:text-muted-foreground/70"
          />
          <datalist id={`${ids}-known`}>
            {suggestions.map((k) => (
              <option key={k} value={k} />
            ))}
          </datalist>
        </div>
      </div>
      {tagError && (
        <p id={`${ids}-tag-error`} role="alert" className="mt-1 text-destructive">
          {tagError}
        </p>
      )}

      {asText === null ? (
        <button
          type="button"
          className="mt-1 min-h-9 text-muted-foreground underline-offset-2 hover:underline"
          onClick={() => setAsText(inner)}
        >
          Edit all properties as text
        </button>
      ) : (
        <form
          className="mt-2 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (asText !== inner) onInner(asText);
            setAsText(null);
          }}
        >
          <Textarea
            autoFocus
            value={asText}
            onChange={(e) => setAsText(e.target.value)}
            aria-label="Front matter"
            spellCheck={false}
            rows={Math.min(14, Math.max(4, asText.split("\n").length + 1))}
            className="font-mono text-[13px]"
          />
          <div className="flex gap-2">
            <Button type="submit" size="sm" className="min-h-11">
              Save properties
            </Button>
            <Button type="button" size="sm" variant="ghost" className="min-h-11" onClick={() => setAsText(null)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </section>
  );
}
