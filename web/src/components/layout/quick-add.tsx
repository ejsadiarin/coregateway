import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AnimatePresence, animate, motion, useMotionValue } from "motion/react";
import { ArrowLeft, NotebookPen, Plus, SquareKanban, Wallet, type LucideIcon } from "lucide-react";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { useToast } from "@/components/ui/toast";
import { SheetsCloseOnBack } from "@/components/budget/ledger/use-sheet-close";
import { useBackCloses } from "@/hooks/use-back-closes";
import { useSwipeDown } from "@/hooks/use-swipe-down";
import { feedKey, postNote } from "@/lib/feed";
import { lazyPart } from "@/lib/lazy-page";
import { newId } from "@/lib/new-id";
import { nextSeq, noteItem } from "@/lib/outbox-notes";
import { cn } from "@/lib/utils";
import { type Adding, AddingContext } from "./adding";

// The app's own sheets, which come with the pages they belong to.
const AddSheets = lazyPart(() => import("./add-sheets").then((m) => ({ default: m.AddSheets })));

const CHOICES: { id: "expense" | "card" | "note"; label: string; hint: string; icon: LucideIcon; hue: string }[] = [
  { id: "expense", label: "Expense", hint: "What you just spent", icon: Wallet, hue: "var(--chart-5)" },
  { id: "card", label: "Card", hint: "Something to do", icon: SquareKanban, hue: "var(--primary)" },
  { id: "note", label: "Note", hint: "Something to remember", icon: NotebookPen, hue: "var(--muted-foreground)" },
];

// A circle standing over the bar's top edge (coregateway#240).
const SMALL = 60;
const EASE = [0.22, 1, 0.36, 1] as const;

// QuickAdd is the + in the middle of the phone's bar (coregateway#238): it
// opens, in place, into what can be added from any page. An expense and a
// card go on in the sheets the app already has; a note is written here.
export function QuickAdd({ onOpen }: { onOpen: () => void }) {
  const [step, setStep] = useState<"menu" | "note" | null>(null);
  const [adding, setAdding] = useState<Adding>(null);
  const [text, setText] = useState(""); // kept if the panel is closed by accident
  const [size, setSize] = useState({ w: 366, h: 200 });
  const inner = useRef<HTMLDivElement>(null);
  const y = useMotionValue(0);
  const open = step !== null;
  const close = () => setStep(null);

  useBackCloses(open, close);
  useBackCloses(step === "note", () => setStep("menu"));
  useSwipeDown("screen", open, {
    move: (d) => y.set(d),
    end: (closes) => {
      if (closes) close();
      void animate(y, 0, { type: "spring", bounce: 0, duration: 0.35 });
    },
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setStep(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  // The panel takes the size of what is in it.
  useLayoutEffect(() => {
    const el = inner.current;
    if (!open || !el) return;
    const measure = () => setSize({ w: Math.min(420, window.innerWidth - 24), h: el.offsetHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [open]);

  const pick = (id: (typeof CHOICES)[number]["id"]) => {
    if (id === "note") return setStep("note");
    close();
    setAdding(id);
  };

  return (
    <div className="md:hidden">
      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-50 bg-black/50"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={close}
          />
        )}
      </AnimatePresence>
      <motion.div
        data-add-panel
        className={cn("fixed bottom-[calc(1.125rem+env(safe-area-inset-bottom))] left-1/2 z-50 overflow-hidden", open ? "shadow-lg shadow-black/30 ring-1 ring-inset ring-border" : "ring-4 ring-background")}
        style={{ x: "-50%", y }}
        initial={false}
        animate={{
          width: open ? size.w : SMALL,
          height: open ? size.h : SMALL,
          borderRadius: open ? 16 : SMALL / 2,
          backgroundColor: open ? "var(--popover)" : "var(--primary)",
        }}
        transition={open ? { type: "spring", duration: 0.45, bounce: 0.14 } : { duration: 0.28, ease: EASE }}
      >
        <button
          type="button"
          aria-label="Add"
          aria-expanded={open}
          tabIndex={open ? -1 : 0}
          onClick={() => {
            onOpen();
            navigator.vibrate?.(6);
            setStep("menu");
          }}
          className={cn(
            "absolute inset-0 grid place-items-center text-primary-foreground outline-none transition-[opacity,rotate] duration-200 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-foreground",
            open && "pointer-events-none rotate-45 opacity-0",
          )}
        >
          <Plus className="size-7" aria-hidden />
        </button>
        <AnimatePresence>
          {open && (
            <motion.div
              role="dialog"
              aria-label="Add"
              className="absolute bottom-0 left-1/2"
              style={{ width: size.w, x: "-50%" }}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, transition: { duration: 0.12 } }}
              transition={{ duration: 0.22, ease: EASE }}
            >
              <div ref={inner}>
                {step === "note" ? (
                  <NoteForm text={text} onText={setText} onBack={() => setStep("menu")} onSaved={close} />
                ) : (
                  <ul className="py-2">
                    {CHOICES.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => pick(c.id)}
                          className="flex min-h-16 w-full items-center gap-4 px-5 text-left outline-none transition-colors focus-visible:bg-muted active:bg-muted"
                        >
                          <c.icon className="size-5 shrink-0" style={{ color: c.hue }} aria-hidden />
                          <span>
                            <span className="block font-medium">{c.label}</span>
                            <span className="block text-sm text-muted-foreground">{c.hint}</span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>
      {adding && (
        <Suspense fallback={null}>
          <SheetsCloseOnBack.Provider value>
            <AddingContext.Provider value={{ adding, done: () => setAdding(null) }}>
              <AddSheets />
            </AddingContext.Provider>
          </SheetsCloseOnBack.Provider>
        </Suspense>
      )}
    </div>
  );
}

function NoteForm({ text, onText, onBack, onSaved }: { text: string; onText: (t: string) => void; onBack: () => void; onSaved: () => void }) {
  const { user } = useAuth();
  const outbox = useOutbox();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const save = async () => {
    const body = text.trim();
    if (!body || saving) return;
    setSaving(true);
    setError("");
    try {
      // The Feed's own way: the Outbox queue, or straight to coreban for a
      // demo guest, who has none.
      if (outbox.enabled && user) {
        await outbox.enqueue(noteItem({ account: user.id, id: newId(), text: body, now: new Date(), seq: nextSeq(), queued: new Set() }));
      } else {
        await postNote({ text: body });
      }
      void queryClient.invalidateQueries({ queryKey: feedKey });
      onText("");
      showToast("Added to your Feed", "success");
      onSaved();
    } catch {
      setError("Couldn't add this note. Try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      className="p-3 pt-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex items-center gap-1">
        <button type="button" aria-label="Back" onClick={onBack} className="-ml-1 grid size-11 place-items-center rounded-lg text-muted-foreground active:bg-muted">
          <ArrowLeft className="size-5" aria-hidden />
        </button>
        <h2 className="font-semibold">Note</h2>
      </div>
      <textarea
        autoFocus
        aria-label="Your note"
        value={text}
        rows={4}
        onChange={(e) => onText(e.target.value)}
        placeholder="What's on your mind?"
        className="block w-full resize-none bg-transparent px-2 py-2 text-base outline-none placeholder:text-muted-foreground"
      />
      {error && (
        <p role="alert" className="px-2 pb-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <button type="submit" disabled={!text.trim() || saving} className="h-12 w-full rounded-xl bg-primary font-semibold text-primary-foreground transition-[opacity,scale] active:scale-[0.98] disabled:opacity-40">
        Add note
      </button>
    </form>
  );
}
