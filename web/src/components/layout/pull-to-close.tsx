import type { CSSProperties, ReactNode } from "react";
import { animate, motion, useMotionValue } from "motion/react";
import { useSwipeDown } from "@/hooks/use-swipe-down";

// PullToClose holds something open over the page: it follows a swipe down
// made anywhere on the screen, and closes or springs back when let go.
export function PullToClose({ onClose, className, style, children }: { onClose: () => void; className: string; style?: CSSProperties; children: ReactNode }) {
  const y = useMotionValue(0);
  useSwipeDown("screen", true, {
    move: (d) => y.set(d),
    end: (closes) => (closes ? onClose() : void animate(y, 0, { type: "spring", bounce: 0, duration: 0.35 })),
  });
  return (
    <motion.div className={className} style={{ ...style, y }}>
      {children}
    </motion.div>
  );
}
