import { Brain, Dumbbell, Hammer, Mic, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { QuestArea } from "@/types/quest";

const ICONS: Record<QuestArea, LucideIcon> = { body: Dumbbell, voice: Mic, mind: Brain, craft: Hammer };

// AreaIcon is a quest's area of life as a small tile.
export function AreaIcon({ area, className }: { area: QuestArea; className?: string }) {
  const Icon = ICONS[area];
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary", className)} aria-hidden>
      <Icon className="size-4" />
    </span>
  );
}
