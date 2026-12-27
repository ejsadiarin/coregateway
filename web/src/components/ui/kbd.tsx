import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

// Kbd shows a keyboard shortcut, hidden on touch-sized screens.
export function Kbd({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <kbd
      aria-hidden
      className={cn(
        "hidden h-5 min-w-5 items-center justify-center rounded border border-border bg-muted/60 px-1 font-mono text-[10px] leading-none text-muted-foreground md:inline-flex",
        className,
      )}
    >
      {children}
    </kbd>
  );
}
