import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Shuffle } from "lucide-react";
import { BottomSheet, Pill } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { FillBar } from "@/components/ui/fill-bar";
import { Input } from "@/components/ui/input";
import { useCountdown } from "@/hooks/use-countdown";
import { GAMES, type Game, adviceFor, clockText, gameOf, openersFor, phaseAt, roundSeconds, subjectOf } from "@/lib/speaking";

// SpeakingGame is Articulation practice: the day's game, or another the
// owner picks. Finishing a round clears the quest. Nothing is recorded.
export function SpeakingGame({ date, cleared, onFinish, onClose }: { date: string; cleared: boolean; onFinish: () => void; onClose: () => void }) {
  const [game, setGame] = useState<Game>(() => gameOf(date));
  const [picking, setPicking] = useState(false);
  const [round, setRound] = useState(0);
  return (
    <BottomSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={game.name}
      description={game.how}
      className="max-sm:h-[92dvh]"
      header={
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <h2 className="text-xl font-semibold tracking-tight">{game.name}</h2>
            <p className="mt-0.5 text-sm text-muted-foreground">{game.trains}</p>
          </div>
          <Button variant="ghost" className="min-h-11" aria-expanded={picking} onClick={() => setPicking((p) => !p)}>
            {picking ? "Back" : "Other games"}
          </Button>
        </div>
      }
    >
      {picking ? (
        <ul className="divide-y divide-border">
          {GAMES.map((g) => (
            <li key={g.id}>
              <button
                type="button"
                aria-current={g.id === game.id}
                className="w-full py-3 text-left"
                onClick={() => {
                  setGame(g);
                  setRound((n) => n + 1);
                  setPicking(false);
                }}
              >
                <span className="block font-medium">{g.name}</span>
                <span className="block text-[13px] text-muted-foreground">{g.trains}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Round key={`${game.id}-${round}`} game={game} cleared={cleared} onFinish={onFinish} onAgain={() => setRound((n) => n + 1)} onClose={onClose} />
      )}
    </BottomSheet>
  );
}

function Round({ game, cleared, onFinish, onAgain, onClose }: { game: Game; cleared: boolean; onFinish: () => void; onAgain: () => void; onClose: () => void }) {
  const [subject, setSubject] = useState(() => subjectOf(game, undefined));
  const [advice] = useState(() => adviceFor(undefined));
  const [openers] = useState(() => openersFor());
  const [at, setAt] = useState(0);
  const [chain, setChain] = useState<string[]>([]);
  const [fillers, setFillers] = useState(0);
  const [over, setOver] = useState(false);
  const total = roundSeconds(game);
  const end = () => {
    if (over) return;
    setOver(true);
    onFinish();
  };
  const timer = useCountdown(total ?? Infinity, end);
  const begun = timer.running || timer.elapsed > 0 || at > 0;
  const phase = game.phases ? phaseAt(game.phases, timer.elapsed) : null;

  // A light tap as each part ends, felt without looking.
  const index = phase?.index ?? 0;
  const felt = useRef(0);
  useEffect(() => {
    if (index > felt.current && timer.running) navigator.vibrate?.(60);
    felt.current = index;
  }, [index, timer.running]);

  if (over) {
    return (
      <div className="flex flex-1 flex-col justify-between gap-6 py-4">
        <div role="status">
          <p className="text-3xl font-semibold tracking-tight">
            {game.id === "words" && chain.length > 0
              ? `${chain.length + 1} words linked`
              : game.id === "pause"
                ? fillers === 0
                  ? "Not one filler"
                  : `${fillers} filler ${fillers === 1 ? "word" : "words"}`
                : "Done"}
          </p>
          <p className="mt-2 max-w-[40ch] text-muted-foreground">
            {game.id === "pause" && fillers > 0 ? "Next time, let the gap be silent. It feels longer to you than to them." : advice}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-12 flex-1 text-base" onClick={onAgain}>
            One more
          </Button>
          <Button className="h-12 flex-1 text-base" onClick={onClose}>
            Close
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col gap-5 pt-1">
      {game.about !== "openers" && (
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 text-balance text-3xl font-semibold tracking-tight first-letter:uppercase">{subject}</p>
          {!begun && (
            <Button variant="ghost" size="icon" className="size-11" aria-label="Another one" onClick={() => setSubject((s) => subjectOf(game, s))}>
              <Shuffle className="h-4 w-4" aria-hidden />
            </Button>
          )}
        </div>
      )}

      {!begun && game.about !== "openers" && <p className="max-w-[48ch] text-muted-foreground">{game.how}</p>}

      {phase && begun && (
        <div className="min-h-28">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div key={phase.index} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} aria-live="polite">
              <p className="text-2xl font-semibold tracking-tight text-primary">{game.phases![phase.index].name}</p>
              <p className="mt-1 max-w-[36ch] text-lg leading-snug">{game.phases![phase.index].hint}</p>
            </motion.div>
          </AnimatePresence>
        </div>
      )}

      {game.phases && (
        <ol className="flex gap-1.5" aria-label="Parts">
          {game.phases.map((p, i) => (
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
          {clockText(phase && begun ? phase.left : timer.left)}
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

      {game.about === "openers" && (
        <div className="flex-1">
          <p className="max-w-[48ch] text-muted-foreground">{game.how}</p>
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
              {openers[at]}
            </motion.p>
          </AnimatePresence>
        </div>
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
