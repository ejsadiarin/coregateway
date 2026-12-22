import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "motion/react";
import { ChevronDown } from "lucide-react";
import { QuestList } from "@/components/quests/quest-list";
import { useBackCloses } from "@/hooks/use-back-closes";
import { useSwipeDown } from "@/hooks/use-swipe-down";

const RADIUS = 12;

// QuestsPanel is every quest, opened out of Home's tile over the page
// (coregateway#238). It is already where it ends up; a clip the shape of the
// tile opens over it, so nothing inside stretches, and the finger drives the
// same number. Swipe down anywhere, Back, Escape or the arrow puts it back.
export function QuestsPanel({ from, onClose }: { from: () => DOMRect | null; onClose: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();
  const p = useMotionValue(0);
  const [tile, setTile] = useState(from);
  const [closing, setClosing] = useState(false);

  const top = tile?.top ?? window.innerHeight;
  const clip = useTransform(p, (v) => {
    if (v >= 0.999) return "none";
    const q = Math.max(0, 1 - v);
    const r = tile ?? new DOMRect(0, window.innerHeight, window.innerWidth, 0);
    const side = (n: number) => `${Math.max(0, n * q).toFixed(1)}px`;
    return `inset(${side(r.top)} ${side(window.innerWidth - r.right)} ${side(window.innerHeight - r.bottom)} ${side(r.left)} round ${(RADIUS * Math.min(1, q * 4)).toFixed(1)}px)`;
  });
  const y = useTransform(p, (v) => Math.max(0, 1 - v) * top);
  const opacity = useTransform(p, [0, 0.15, 0.5], [0, 0.4, 1]);

  const close = (speed = 0) => {
    if (closing) return;
    setClosing(true);
    setTile(from()); // Home may have moved under it
    void animate(p, 0, reduce ? { duration: 0 } : { type: "spring", duration: 0.4, bounce: 0, velocity: -Math.min(6, Math.max(0, speed / 400)) }).then(onClose);
  };

  useEffect(() => {
    const opening = animate(p, 1, reduce ? { duration: 0 } : { type: "spring", duration: 0.5, bounce: 0.06 });
    box.current?.focus({ preventScroll: true });
    return () => opening.stop();
  }, [p, reduce]);
  useBackCloses(!closing, () => close());
  useSwipeDown(box, !closing, {
    move: (d) => p.set(Math.max(0.5, 1 - d / Math.max(320, top))),
    end: (closes, speed) => (closes ? close(speed) : void animate(p, 1, { type: "spring", bounce: 0, duration: 0.35 })),
  });

  return createPortal(
    <motion.div
      ref={box}
      role="dialog"
      aria-label="All quests"
      tabIndex={-1}
      onKeyDown={(e) => {
        // A quest's own sheet closes itself first.
        if (e.key === "Escape" && box.current?.contains(e.target as Node)) close();
      }}
      className="fixed inset-0 z-[35] bg-background outline-none md:hidden"
      style={{ clipPath: clip }}
    >
      <motion.div
        style={{ y, opacity }}
        className="h-full overflow-y-auto overscroll-contain px-4 pt-[env(safe-area-inset-top)] pb-[calc(5rem+env(safe-area-inset-bottom))]"
      >
        <div className="grid h-11 grid-cols-[2.75rem_1fr_2.75rem] items-center">
          <span className="col-start-2 mx-auto h-1 w-8 rounded-full bg-muted-foreground/40" aria-hidden />
          <button type="button" aria-label="Back to Home" onClick={() => close()} className="grid size-11 place-items-center rounded-lg text-muted-foreground active:bg-muted">
            <ChevronDown className="size-5" aria-hidden />
          </button>
        </div>
        <QuestList />
      </motion.div>
    </motion.div>,
    document.body,
  );
}
