import * as PopoverPrimitive from "@radix-ui/react-popover";
import type { ComponentProps } from "react";

import { cn } from "@/lib/utils";

// Popover: a small raised surface anchored to its trigger, for a quick edit
// (a date, a goal) that doesn't warrant a dialog. It grows from the trigger.
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export const PopoverAnchor = PopoverPrimitive.Anchor;
export const PopoverClose = PopoverPrimitive.Close;

// portal false keeps it inside its trigger's dialog or sheet (focus stays
// in there, and so do the dialog's own queries). container puts it straight
// under that element: a dialog's own box, clear of the part that scrolls.
export function PopoverContent({
  className,
  align = "start",
  sideOffset = 6,
  portal = true,
  container,
  ...props
}: ComponentProps<typeof PopoverPrimitive.Content> & { portal?: boolean; container?: HTMLElement | null }) {
  const content = (
      <PopoverPrimitive.Content
        align={align}
        sideOffset={sideOffset}
        collisionPadding={8}
        className={cn(
          "z-50 w-72 origin-[var(--radix-popover-content-transform-origin)] rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-xl outline-none",
          "data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-[0.97] data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-[0.97] duration-150 ease-out data-[state=closed]:duration-100 data-[state=closed]:ease-in data-[state=closed]:pointer-events-none!",
          className,
        )}
        {...props}
      />
  );
  return portal ? <PopoverPrimitive.Portal container={container}>{content}</PopoverPrimitive.Portal> : content;
}
