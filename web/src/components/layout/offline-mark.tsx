import { CloudOff, WifiOff } from "lucide-react";
import { useOnline } from "@/hooks/use-online";
import { useCantReach } from "@/hooks/use-reach";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const OFFLINE = {
  icon: WifiOff,
  pill: "Offline",
  title: "You're offline",
  more: "You're seeing what was last saved on this device. What you write waits here and sends once you're back online.",
};
const CANT_REACH = {
  icon: CloudOff,
  pill: "Can't reach CORE",
  title: "CORE isn't answering",
  more: "You're online, but the server or its database isn't answering. You may be seeing what was last saved on this device. What you write waits here and sends once CORE is back.",
};

// OfflineMark is the header's pill while there is no connection, or while
// CORE doesn't answer: what the page shows is its last-seen data, saved on
// this device. The pill only says which; a tap tells the rest, so the header
// stays quiet.
export function OfflineMark() {
  const online = useOnline();
  const cantReach = useCantReach();
  if (online && !cantReach) return null;
  const { icon: Icon, pill, title, more } = online ? CANT_REACH : OFFLINE;
  return (
    <span role="status" className="flex shrink-0">
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`${pill}: last-seen data on this device`}
            className="group -my-2 flex min-h-11 items-center rounded-full px-1 outline-none"
          >
            <span className="inline-flex h-7 items-center whitespace-nowrap gap-1.5 rounded-full border border-foreground/[0.08] bg-popover px-2.5 text-xs font-medium text-muted-foreground transition-colors group-hover:text-foreground group-focus-visible:ring-2 group-focus-visible:ring-ring">
              <Icon className="h-3.5 w-3.5" aria-hidden />
              {pill}
            </span>
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 p-3">
          <DropdownMenuLabel className="p-0 text-sm font-semibold">{title}</DropdownMenuLabel>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {more}
          </p>
        </DropdownMenuContent>
      </DropdownMenu>
    </span>
  );
}
