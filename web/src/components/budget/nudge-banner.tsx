import { useState, type ReactNode } from "react";
import { HandCoins, Hourglass, Luggage, TrendingUp, TriangleAlert, Wallet, X, type LucideIcon } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Link } from "react-router-dom";
import { useDismiss, useOutlook } from "@/hooks/use-outlook";
import type { Nudge, NudgeKind } from "@/lib/outlook";
import { cn } from "@/lib/utils";

const LOOKS: Record<NudgeKind, { icon: LucideIcon; to: string; action: string }> = {
  negative: { icon: TriangleAlert, to: "plan", action: "See your plan" },
  low: { icon: Hourglass, to: "ahead", action: "See what's ahead" },
  trip_over: { icon: Luggage, to: "trips", action: "See the trip" },
  trip_near: { icon: Luggage, to: "trips", action: "See the trip" },
  fast: { icon: TrendingUp, to: "habits", action: "See your habits" },
  salary: { icon: Wallet, to: "plan", action: "Share it out" },
  owed: { icon: HandCoins, to: "owed", action: "Remind them" },
};

// NudgeBanner is what corefinance thinks the owner should know or do about
// their money (coregateway#242): the most pressing one, the rest a tap
// away. Dismissing one lasts, on every device, until the next occasion.
export function NudgeBanner({ className }: { className?: string }) {
  const { data } = useOutlook();
  const dismiss = useDismiss();
  const [all, setAll] = useState(false);
  const nudges = data?.nudges ?? [];
  if (nudges.length === 0) return null;
  const more = nudges.length - 1;
  return (
    <section aria-label="Money nudges" className={className}>
      <ul className="space-y-2">
        <AnimatePresence initial={false}>
          {(all ? nudges : nudges.slice(0, 1)).map((n, i) => (
            <Row key={n.key} nudge={n} onDismiss={() => dismiss(n.key)}>
              {more > 0 && i === 0 && (
                <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="-mb-2 min-h-11 px-2 text-sm font-medium text-muted-foreground">
                  {all ? "Show less" : `${more} more`}
                </button>
              )}
            </Row>
          ))}
        </AnimatePresence>
      </ul>
    </section>
  );
}

function Row({ nudge: n, onDismiss, children }: { nudge: Nudge; onDismiss: () => void; children?: ReactNode }) {
  const { icon: Icon, to, action } = LOOKS[n.kind];
  return (
    <motion.li layout="position" exit={{ opacity: 0, x: -24, transition: { duration: 0.15 } }} className={cn("flex rounded-xl border bg-card", n.urgent ? "border-destructive/50" : "border-border")}>
      <Icon className={cn("mt-3.5 ml-3.5 size-4 shrink-0", n.urgent ? "text-destructive" : "text-primary")} aria-hidden />
      <div className="min-w-0 flex-1 py-3 pl-3">
        <p className="font-medium leading-snug">{n.title}</p>
        <p className="mt-0.5 text-sm text-muted-foreground">{n.body}</p>
        <Link to={`/dashboard/budget?view=plan&at=${to}`} className="-mb-2 mr-4 inline-flex min-h-11 items-center text-sm font-medium text-primary">
          {action}
        </Link>
        {children}
      </div>
      <button type="button" aria-label={`Dismiss: ${n.title}`} onClick={onDismiss} className="grid size-11 shrink-0 place-items-center rounded-xl text-muted-foreground active:bg-muted">
        <X className="size-4" aria-hidden />
      </button>
    </motion.li>
  );
}
