import { cn } from "@/lib/utils";

// In halves, so the status window can part from its middle (app.css).
const HALVES = [
  { at: "top-0 [--from-middle:100%]", corners: ["left-0 top-0 border-l-2 border-t-2", "right-0 top-0 border-r-2 border-t-2"] },
  {
    at: "bottom-0 [--from-middle:-100%]",
    corners: ["bottom-0 left-0 border-b-2 border-l-2", "bottom-0 right-0 border-b-2 border-r-2"],
  },
];

// HudCorners are the status window's corner brackets (DESIGN §1): a
// signature, for the entrance portal, service details and the message
// pop-up only. The parent is positioned.
export function HudCorners({ className }: { className?: string }) {
  return (
    <span aria-hidden className="pointer-events-none absolute -inset-px">
      {HALVES.map(({ at, corners }) => (
        <span key={at} className={cn("status-window-half absolute inset-x-0 h-1/2", at)}>
          {corners.map((corner) => (
            <span key={corner} className={cn("absolute size-4 border-primary", corner, className)} />
          ))}
        </span>
      ))}
    </span>
  );
}
