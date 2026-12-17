import { cn } from "@/lib/utils";

const CORNERS = [
  "left-0 top-0 border-l-2 border-t-2",
  "right-0 top-0 border-r-2 border-t-2",
  "bottom-0 left-0 border-b-2 border-l-2",
  "bottom-0 right-0 border-b-2 border-r-2",
];

// HudCorners are the status window's corner brackets (DESIGN §1): a
// signature, for the entrance portal, service details and the message
// pop-up only. The parent is positioned.
export function HudCorners({ className }: { className?: string }) {
  return (
    <span aria-hidden className="pointer-events-none absolute -inset-px">
      {CORNERS.map((at) => (
        <span key={at} className={cn("absolute size-4 border-primary", at, className)} />
      ))}
    </span>
  );
}
