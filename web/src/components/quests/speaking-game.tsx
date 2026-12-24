import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { format } from "date-fns";
import { ExternalLink, NotebookPen, Shuffle } from "lucide-react";
import { BottomSheet, Pill } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FillBar } from "@/components/ui/fill-bar";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { useCountdown } from "@/hooks/use-countdown";
import { useQueryClient } from "@tanstack/react-query";
import { type ShownPracticeNote, keptPracticeNote, usePracticeNotes } from "@/hooks/use-practice-notes";
import {
  KINDS, KIND_IDS, LOOK_UP, MINUTES, STEPS, type Kind, aboutOf, climb, describeSubject, gameToday, partsOf, readLadder, saveLadder, searchFor, stepFor,
} from "@/lib/describe";
import { newId } from "@/lib/new-id";
import { nextSeq, noteItem } from "@/lib/outbox-notes";
import {
  GAMES, PRACTICE_TAG, type Game, adviceFor, clockText, openersFor, phaseAt, practiceNoteText, roundSeconds, subjectOf,
} from "@/lib/speaking";

const dayText = (at: string) => format(new Date(at), "EEE d MMM");

// NoteText is one practice note: when, which game, and what was written.
function NoteText({ note, clamp }: { note: ShownPracticeNote; clamp?: boolean }) {
  return (
    <>
      <p className="text-[13px] text-muted-foreground">
        <time dateTime={note.at}>{dayText(note.at)}</time> · {note.game}
        {note.subject && ` · ${note.subject}`}
      </p>
      <p className={cn("mt-1 whitespace-pre-line leading-snug", clamp && "line-clamp-3")}>{note.text}</p>
    </>
  );
}

// Notes is every practice note, newest first, to see how it's going.
function Notes({ notes, isLoading }: { notes: ShownPracticeNote[]; isLoading: boolean }) {
  if (isLoading) return <p className="py-3 text-muted-foreground" role="status">Loading your notes…</p>;
  if (notes.length === 0)
    return <p className="py-3 text-muted-foreground">No notes yet. After a round, write a line on how it went, and it shows here.</p>;
  return (
    <ol className="divide-y divide-border lg:grid lg:grid-cols-2 lg:gap-x-10 lg:divide-y-0" aria-label="Your notes">
      {notes.map((n) => (
        <li key={n.id} className="py-3 lg:border-b lg:border-border">
          <NoteText note={n} />
        </li>
      ))}
    </ol>
  );
}

// SpeakingGame is Articulation practice: the day's game, or another the
// owner picks. Finishing a round clears the quest; a note on how it went is
// kept only if one is written (coregateway#225).
export function SpeakingGame({ date, cleared, onFinish, onClose }: { date: string; cleared: boolean; onFinish: () => void; onClose: () => void }) {
  const [game, setGame] = useState<Game>(() => gameToday(date, readLadder()));
  const [view, setView] = useState<"game" | "pick" | "notes">("game");
  const picking = view === "pick";
  const [round, setRound] = useState(0);
  const { notes, isLoading } = usePracticeNotes();
  return (
    <BottomSheet
      open
      // On a desktop the round lays out across (coregateway#229): what to
      // talk about on the left, the parts, the clock and the buttons on the
      // right.
      wide="desktop"
      className="max-sm:h-[92dvh] lg:w-[min(880px,calc(100vw-4rem))]"
      onOpenChange={(open) => !open && onClose()}
      title={game.name}
      description={game.how}
      header={
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight">{game.name}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{game.trains}</p>
          </div>
          {view === "game" && (
            <Button variant="ghost" size="icon" className="size-11 text-muted-foreground" aria-label="Your notes" onClick={() => setView("notes")}>
              <NotebookPen className="h-4 w-4" aria-hidden />
            </Button>
          )}
          <Button variant="ghost" className="min-h-11" aria-expanded={picking} onClick={() => setView(view === "game" ? "pick" : "game")}>
            {view === "game" ? "Other games" : "Back"}
          </Button>
        </div>
      }
    >
      {view === "notes" ? (
        <Notes notes={notes} isLoading={isLoading} />
      ) : picking ? (
        <ul className="divide-y divide-border lg:grid lg:grid-cols-2 lg:gap-2 lg:divide-y-0">
          {GAMES.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                aria-current={g.id === game.id}
                className="w-full py-3 text-left lg:h-full lg:rounded-xl lg:border lg:border-border lg:px-4 lg:hover:bg-muted/40 lg:aria-[current=true]:border-primary/60"
                onClick={() => {
                  setGame(g);
                  setRound((n) => n + 1);
                  setView("game");
                }}
              >
                <span className="block font-medium">{g.name}</span>
                <span className="block text-[13px] text-muted-foreground">{g.trains}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Round
          key={`${game.id}-${round}`}
          game={game}
          date={date}
          cleared={cleared}
          last={notes[0]}
          onFinish={onFinish}
          onAgain={() => setRound((n) => n + 1)}
          onClose={onClose}
        />
      )}
    </BottomSheet>
  );
}

function Round({
  game,
  date,
  cleared,
  last,
  onFinish,
  onAgain,
  onClose,
}: {
  game: Game;
  date: string;
  cleared: boolean;
  last?: ShownPracticeNote;
  onFinish: () => void;
  onAgain: () => void;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const outbox = useOutbox();
  const queryClient = useQueryClient();
  const [note, setNote] = useState("");
  // Describe anything chooses its own subject and length (lib/describe.ts).
  const anything = game.about === "anything";
  const [step] = useState(() => stepFor(readLadder(), date));
  const [kind, setKind] = useState<Kind>(step.kind);
  const [minutes, setMinutes] = useState<number>(step.minutes);
  const [lookUp, setLookUp] = useState(false);
  const [climbed, setClimbed] = useState(0);
  const [subject, setSubject] = useState(() => (anything ? describeSubject(step.kind) : subjectOf(game, undefined)));
  const [advice] = useState(() => adviceFor(undefined));
  const [openers] = useState(() => openersFor());
  const [at, setAt] = useState(0);
  const [chain, setChain] = useState<string[]>([]);
  const [fillers, setFillers] = useState(0);
  const [over, setOver] = useState(false);
  // A made-up business says what it does instead: there is nothing to find.
  const about = anything ? aboutOf(kind, subject) : undefined;
  const canLookUp = kind === "business" && !about;
  const phases = anything ? partsOf(kind, minutes, lookUp && canLookUp) : game.phases;
  const how = anything ? KINDS[kind].how : game.how;
  const total = roundSeconds({ ...game, phases });
  const another = (last?: string) => setSubject(anything ? describeSubject(kind, last) : subjectOf(game, last));
  const end = (whole = false) => {
    if (over) return;
    setOver(true);
    if (anything && whole) {
      const before = readLadder();
      const after = climb(before, date, minutes);
      if (after !== before) {
        saveLadder(after);
        setClimbed(after.climbed);
      }
    }
    onFinish();
  };
  const timer = useCountdown(total ?? Infinity, () => end(true));
  const begun = timer.running || timer.elapsed > 0 || at > 0;
  const phase = phases ? phaseAt(phases, timer.elapsed) : null;

  // Describe anything counts the whole talk down, not its parts: only the
  // time to look a business up has a clock of its own.
  const lookingUp = !!phase && phases![phase.index] === LOOK_UP;

  // A light tap as each part ends, felt without looking.
  const index = phase?.index ?? 0;
  const felt = useRef(0);
  useEffect(() => {
    if (index > felt.current && timer.running) navigator.vibrate?.(60);
    felt.current = index;
  }, [index, timer.running]);

  // A note written is kept, to the Feed, however the round is left.
  const keep = async () => {
    const text = note.trim();
    if (!text || !user || !outbox.enabled) return;
    const body = practiceNoteText({ game: game.name, subject: game.about === "openers" ? "" : subject, text });
    const id = newId();
    const now = new Date();
    await outbox.enqueue(noteItem({ account: user.id, id, text: body, now, seq: nextSeq(), queued: new Set() }));
    keptPracticeNote(queryClient, { id, text: body, posted_at: now.toISOString() });
  };

  if (over) {
    return (
      <div className="flex flex-1 flex-col justify-between gap-6 py-4 lg:grid lg:grid-cols-2 lg:items-start lg:gap-10">
        <div role="status">
          <p className="text-3xl font-semibold tracking-tight">
            {game.id === "words" && chain.length > 0
              ? `${chain.length + 1} words linked`
              : game.id === "pause"
                ? fillers === 0
                  ? "Not one filler"
                  : `${fillers} filler ${fillers === 1 ? "word" : "words"}`
                : climbed > 0
                  ? `${minutes} ${minutes === 1 ? "minute" : "minutes"}, start to finish`
                  : "Done"}
          </p>
          <p className="mt-2 max-w-[40ch] text-muted-foreground">
            {game.id === "pause" && fillers > 0 ? "Next time, let the gap be silent. It feels longer to you than to them." : advice}
          </p>
          {climbed > 0 && <p className="mt-4 max-w-[40ch]">{nextStep(climbed)}</p>}
        </div>
        <div className="max-lg:contents lg:flex lg:flex-col lg:gap-6">
          <div className="grid gap-2">
            <label htmlFor="practice-note" className="font-medium">
              How did it go? <span className="font-normal text-muted-foreground">(optional)</span>
            </label>
            <Textarea
              id="practice-note"
              value={note}
              maxLength={3000}
              placeholder="What went well, what slipped, what to try next time"
              onChange={(e) => setNote(e.target.value)}
              className="min-h-28 text-base"
            />
            <p className="text-[13px] text-muted-foreground">Kept in your Feed under {PRACTICE_TAG}, so you can look back on how you're doing.</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" className="h-12 flex-1 text-base" onClick={() => void keep().then(onAgain)}>
              One more
            </Button>
            <Button className="h-12 flex-1 text-base" onClick={() => void keep().then(onClose)}>
              {note.trim() ? "Save and close" : "Close"}
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-5 pt-1 lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:gap-10">
      {/* On a phone the two columns are one: each is display: contents. */}
      <div className="max-lg:contents lg:flex lg:flex-col lg:gap-5">
        {game.about !== "openers" && (
          <div className="flex items-center gap-2">
            <p className="min-w-0 flex-1 text-balance text-3xl font-semibold tracking-tight first-letter:uppercase">{subject}</p>
            {!begun && (
              <Button variant="ghost" size="icon" className="size-11" aria-label="Another one" onClick={() => another(subject)}>
                <Shuffle className="h-4 w-4" aria-hidden />
              </Button>
            )}
          </div>
        )}

        {about && (
          <p className="max-w-[40ch] text-lg leading-snug">
            {about} <span className="text-muted-foreground">(Made up.)</span>
          </p>
        )}

        {!begun && !about && game.about !== "openers" && <p className="max-w-[48ch] text-muted-foreground">{how}</p>}

        {anything && !begun && (
          <div className="grid gap-3">
            <div role="group" aria-label="What to describe" className="flex flex-wrap gap-2">
              {KIND_IDS.map((k) => (
                <Pill
                  key={k}
                  on={k === kind}
                  className="h-11"
                  onClick={() => {
                    if (k === kind) return;
                    setKind(k);
                    setSubject(describeSubject(k));
                  }}
                >
                  {KINDS[k].label}
                </Pill>
              ))}
            </div>
            <div role="group" aria-label="How long" className="flex flex-wrap gap-2">
              {MINUTES.map((m) => (
                <Pill key={m} on={m === minutes} className="h-11" onClick={() => setMinutes(m)}>
                  {m} min
                </Pill>
              ))}
            </div>
            {canLookUp && (
              <Pill on={lookUp} className="h-11 justify-self-start" onClick={() => setLookUp(!lookUp)}>
                Look it up first, 2 min
              </Pill>
            )}
          </div>
        )}

        {!begun && last && (
          <section aria-label="Last time" className="rounded-lg border border-border px-3 py-2.5">
            <NoteText note={last} clamp />
          </section>
        )}

        {phase && begun && (
          <div className="min-h-28">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div key={phase.index} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} aria-live="polite">
                <p className="text-2xl font-semibold tracking-tight text-primary">{phases![phase.index].name}</p>
                <p className="mt-1 max-w-[36ch] text-lg leading-snug">{phases![phase.index].hint}</p>
                {lookingUp && (
                  <a href={searchFor(subject)} target="_blank" rel="noreferrer" className="mt-2 inline-flex min-h-11 items-center gap-2 font-medium text-primary">
                    Search for {subject}
                    <ExternalLink className="h-4 w-4" aria-hidden />
                  </a>
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        )}

        {game.about === "openers" && <Openers how={game.how} line={openers[at]} at={at} />}
      </div>

      <div className="max-lg:contents lg:flex lg:flex-col lg:gap-5">
        {phases && (
          <ol className="flex gap-1.5" aria-label="Parts">
            {phases.map((p, i) => (
              <li key={i} className="min-w-0" style={{ flexGrow: p.seconds, flexBasis: 0 }}>
                <div className="h-1 overflow-hidden rounded-full bg-muted">
                  <FillBar share={!phase || i > phase.index ? 0 : i < phase.index ? 1 : 1 - phase.left / p.seconds} className="bg-primary" />
                </div>
                <span className="mt-1.5 block truncate text-[12px] text-muted-foreground">{p.name}</span>
              </li>
            ))}
          </ol>
        )}

        {total !== undefined && (
          <p className="font-mono text-5xl font-semibold tabular-nums tracking-tight" role="timer">
            {clockText(phase && begun && (!anything || lookingUp) ? phase.left : timer.left)}
          </p>
        )}

        {game.id === "words" && begun && <Chain words={[subject, ...chain]} onAdd={(w) => setChain((c) => [...c, w])} />}

        {game.id === "pause" && begun && (
          <button
            type="button"
            onClick={() => setFillers((n) => n + 1)}
            className="grid min-h-40 flex-1 place-content-center gap-1 rounded-xl border border-border bg-muted/40 text-center transition-transform active:scale-[0.98]"
          >
            <span className="font-mono text-4xl font-semibold tabular-nums">{fillers}</span>
            <span className="text-sm text-muted-foreground">Tap when you say “um”</span>
          </button>
        )}

        <div className="mt-auto grid gap-3 pt-2">
          <p className="text-sm text-muted-foreground">{advice}</p>
          {game.about === "openers" ? (
            <Button className="h-12 text-base" onClick={() => (at + 1 < openers.length ? setAt(at + 1) : end())}>
              {at + 1 < openers.length ? `Next (${at + 1} of ${openers.length})` : "Finish"}
            </Button>
          ) : !begun ? (
            <Button className="h-12 text-base" onClick={timer.start}>
              {cleared ? "Play again" : "Start"}
            </Button>
          ) : (
            <div className="flex gap-2">
              <Button variant="outline" className="h-12 flex-1 text-base" onClick={timer.running ? timer.pause : timer.start}>
                {timer.running ? "Pause" : "Carry on"}
              </Button>
              <Button variant="outline" className="h-12 flex-1 text-base" onClick={() => { timer.pause(); end(); }}>
                Finish early
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// nextStep is what climbing so many steps leads to.
function nextStep(climbed: number): string {
  const next = STEPS[climbed];
  if (!next) return "That's the top: five minutes on your own work. From tomorrow it takes turns with the other games.";
  return `Next day: ${next.minutes} minutes, on ${KINDS[next.kind].on}.`;
}

// Openers is the openers game's line to say, one after another.
function Openers({ how, line, at }: { how: string; line: string; at: number }) {
  return (
    <div className="flex-1">
      <p className="max-w-[48ch] text-muted-foreground">{how}</p>
      <AnimatePresence mode="wait" initial={false}>
        <motion.p
          key={at}
          className="mt-6 text-balance text-3xl font-semibold leading-tight tracking-tight"
          initial={{ opacity: 0, x: 16 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -16 }}
          transition={{ duration: 0.2 }}
          aria-live="polite"
        >
          {line}
        </motion.p>
      </AnimatePresence>
    </div>
  );
}

// Chain is the words linked so far. Typing them is optional: the game is
// said out loud.
function Chain({ words, onAdd }: { words: string[]; onAdd: (word: string) => void }) {
  const [word, setWord] = useState("");
  return (
    <div className="grid gap-3">
      <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto" aria-live="polite">
        {words.map((w, i) => (
          <Pill key={i} className="pointer-events-none" tabIndex={-1}>
            {w}
          </Pill>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const next = word.trim();
          if (!next) return;
          onAdd(next);
          setWord("");
        }}
      >
        <label htmlFor="next-word" className="sr-only">
          Next word
        </label>
        <Input
          id="next-word"
          value={word}
          maxLength={40}
          onChange={(e) => setWord(e.target.value)}
          placeholder="Type it too, if you like"
          autoComplete="off"
          autoCapitalize="off"
          enterKeyHint="next"
          className="h-12 text-base"
        />
      </form>
    </div>
  );
}
