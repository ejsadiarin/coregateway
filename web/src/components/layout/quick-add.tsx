import { Suspense, useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useMotionValue } from "motion/react";
import { NotebookPen, Plus, SquareKanban, Wallet, type LucideIcon } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { SheetsCloseOnBack } from "@/components/budget/ledger/use-sheet-close";
import { useBackCloses } from "@/hooks/use-back-closes";
import { useSwipeDown } from "@/hooks/use-swipe-down";
import { composeNote } from "@/lib/compose-note";
import { lazyPart } from "@/lib/lazy-page";
import { cn } from "@/lib/utils";
import { type Adding, AddingContext } from "./adding";

// The app's own sheets, which come with the pages they belong to.
const AddSheets = lazyPart(() => import("./add-sheets").then((m) => ({ default: m.AddSheets })));

const CHOICES: { id: "money" | "card" | "note"; label: string; hint: string; icon: LucideIcon; hue: string }[] = [
  { id: "money", label: "Money", hint: "What you spent or got", icon: Wallet, hue: "var(--chart-5)" },
  { id: "card", label: "Card", hint: "Something to do", icon: SquareKanban, hue: "var(--primary)" },
  { id: "note", label: "Note", hint: "Something to remember", icon: NotebookPen, hue: "var(--muted-foreground)" },
];

// A circle standing over the bar's top edge (coregateway#240).
const SMALL = 60;
const FEED = "/dashboard/feed";
const EASE = [0.22, 1, 0.36, 1] as const;

// QuickAdd is the + in the middle of the phone's bar (coregateway#238): it
// opens, in place, into what can be added from any page. Money and a card go
// on in the sheets the app already has; a note in the Feed's own chat box
// (coregateway#252).
export function QuickAdd({ onOpen }: { onOpen: () => void }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<Adding>(null);
  const [size, setSize] = useState({ w: 366, h: 200 });
  const inner = useRef<HTMLDivElement>(null);
  const y = useMotionValue(0);
  const close = () => setOpen(false);

  useBackCloses(open, close);
  useSwipeDown("screen", open, {
    move: (d) => y.set(d),
    end: (closes) => {
      if (closes) close();
      void animate(y, 0, { type: "spring", bounce: 0, duration: 0.35 });
    },
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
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
    if (id === "note") {
      composeNote();
      // The Feed takes the open panel's place in history, so Back leaves it
      // for the page + was opened on.
      if (window.location.pathname !== FEED) navigate(FEED, { replace: true });
      return close();
    }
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
            setOpen(true);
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
