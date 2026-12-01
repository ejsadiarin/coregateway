import { WifiOff } from "lucide-react";
import { useOnline } from "@/hooks/use-online";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// OfflineMark is the header's pill while there is no connection: what the
// page shows is its last-seen data, saved on this device. The pill only
// says Offline; a tap tells the rest, so the header stays quiet.
export function OfflineMark() {
  const online = useOnline();
  if (online) return null;
  return (
    <span role="status" className="flex shrink-0">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label="Offline: last-seen data on this device"
            className="group -my-2 flex min-h-11 items-center rounded-full px-1 outline-none"
          >
            <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-foreground/[0.08] bg-popover px-2.5 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <WifiOff className="h-3.5 w-3.5" aria-hidden />
              Offline
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 p-3">
          <DropdownMenuLabel className="p-0 text-sm font-semibold">You're offline</DropdownMenuLabel>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            You're seeing what was last saved on this device. What you write waits here and sends once you're back
            online.
          </p>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
