import { useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { motion, useReducedMotion } from "motion/react";
import { X } from "lucide-react";
import { Pill } from "@/components/budget/ledger/bottom-sheet";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { useCountdown } from "@/hooks/use-countdown";
import { newId } from "@/lib/new-id";
import { nextSeq, noteItem } from "@/lib/outbox-notes";
import { clockText, reflectionOf } from "@/lib/speaking";

const MINUTES = [5, 10, 15];

// Reflect is a dim full screen to lie down with: a timer, and something to
// look back on. What is written at the end is kept only if the owner saves
// it, to their Feed. It never touches the journal.
export function Reflect({ date, onFinish, onClose }: { date: string; onFinish: () => void; onClose: () => void }) {
  const { user } = useAuth();
  const outbox = useOutbox();
  const reduce = useReducedMotion();
  const [minutes, setMinutes] = useState(10);
  const [over, setOver] = useState(false);
  const [line, setLine] = useState("");
  const reflection = reflectionOf(date);
  const total = minutes * 60;
  const end = () => {
    if (over) return;
    setOver(true);
    onFinish();
  };
  const timer = useCountdown(total, end);
  const begun = timer.running || timer.elapsed > 0;
  const at = Math.min(reflection.prompts.length - 1, Math.floor((timer.elapsed / total) * reflection.prompts.length));

  const save = async () => {
    const text = line.trim();
    if (text && user && outbox.enabled) {
      await outbox.enqueue(noteItem({ account: user.id, id: newId(), text, now: new Date(), seq: nextSeq(), queued: new Set() }));
    }
    onClose();
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background px-6 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] duration-500 data-[state=open]:animate-in data-[state=open]:fade-in-0"
        >
          <div className="flex items-center justify-between">
            <Dialog.Title className="text-sm text-muted-foreground">{reflection.title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" className="-mr-3 size-11 text-muted-foreground" aria-label="Close">
                <X className="h-5 w-5" aria-hidden />
              </Button>
            </Dialog.Close>
          </div>

          {over ? (
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4">
              <p className="text-2xl font-semibold tracking-tight" role="status">
                That's it for today.
              </p>
              <label htmlFor="reflect-line" className="text-muted-foreground">
                Anything worth keeping? It goes to your Feed. Leave it empty to keep nothing.
              </label>
              <Textarea id="reflect-line" value={line} maxLength={4000} onChange={(e) => setLine(e.target.value)} className="min-h-28 text-base" />
              <Button className="h-12 text-base" onClick={save}>
                {line.trim() ? "Save to Feed" : "Close"}
              </Button>
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center gap-10 text-center">
              <div className="relative grid size-56 place-items-center">
                {/* A slow breath: in for four seconds, out for six. */}
                <motion.span
                  aria-hidden
                  className="absolute inset-0 rounded-full bg-primary/10"
                  animate={timer.running && !reduce ? { scale: [0.72, 1, 0.72], opacity: [0.5, 1, 0.5] } : { scale: 0.86, opacity: 0.7 }}
                  transition={timer.running && !reduce ? { duration: 10, times: [0, 0.4, 1], repeat: Infinity, ease: "easeInOut" } : { duration: 0.6 }}
                />
                <p className="relative font-mono text-4xl tabular-nums text-foreground/80" role="timer">
                  {clockText(timer.left)}
                </p>
              </div>
              <motion.p
                key={begun ? at : "before"}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: reduce ? 0 : 1.2 }}
                className="min-h-16 max-w-[26ch] text-balance text-xl leading-snug"
                aria-live="polite"
              >
                {begun ? reflection.prompts[at] : "Lie down somewhere quiet. You don't have to write anything."}
              </motion.p>
              {begun ? (
                <div className="flex gap-2">
                  <Button variant="ghost" className="min-h-11 text-muted-foreground" onClick={timer.running ? timer.pause : timer.start}>
                    {timer.running ? "Pause" : "Carry on"}
                  </Button>
                  <Button variant="ghost" className="min-h-11 text-muted-foreground" onClick={() => { timer.pause(); end(); }}>
                    Finish early
                  </Button>
                </div>
              ) : (
                <div className="grid justify-items-center gap-5">
                  <div className="flex gap-2" role="group" aria-label="How long">
                    {MINUTES.map((m) => (
                      <Pill key={m} on={m === minutes} onClick={() => setMinutes(m)} className="h-11">
                        {m} min
                      </Pill>
                    ))}
                  </div>
                  <Button className="h-12 min-w-40 text-base" onClick={timer.start}>
                    Begin
                  </Button>
                </div>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
