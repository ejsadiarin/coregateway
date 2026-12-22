import {
  LayoutDashboard,
  Sparkles,
  MessageSquareText,
  PenTool,
  SquareKanban,
  Wallet,
  Receipt,
  TrendingUp,
  SlidersHorizontal,
  Server,
  FileText,
  Users,
  DatabaseBackup,
  KeyRound,
  ArrowLeftRight,
  Bell,
  type LucideIcon,
  CalendarDays,
  CalendarRange,
} from "lucide-react";

export type NavSection = "overview" | "finance" | "system" | "admin" | "account";

export interface NavItem {
  label: string;
  icon: LucideIcon;
  path: string;
  section: NavSection;
  adminOnly?: boolean;
  disabled?: boolean;
  // parent is the path of the item this one nests under in the sidebar.
  // A child keeps its own section and must come after its parent.
  parent?: string;
}

export const sectionLabels: Record<NavSection, string> = {
  overview: "OVERVIEW",
  finance: "FINANCE",
  system: "SYSTEM",
  admin: "ADMIN",
  account: "ACCOUNT",
};

// Which nav item should light up for a given pathname: the longest item path
// that is either an exact match or a path-segment prefix of the location.
// So /dashboard/draw/:boardId highlights "Draw" without also lighting up
// "Dashboard". Returns null when nothing owns the route.
export function matchNavPath(pathname: string, paths: string[]): string | null {
  let best: string | null = null;
  for (const path of paths) {
    if (pathname === path || pathname.startsWith(`${path}/`)) {
      if (best === null || path.length > best.length) best = path;
    }
  }
  return best;
}

export const navItems: NavItem[] = [
  {
    label: "Dashboard",
    icon: LayoutDashboard,
    path: "/dashboard",
    section: "overview",
  },
  {
    label: "Status",
    icon: Sparkles,
    path: "/dashboard/status",
    section: "overview",
    parent: "/dashboard",
  },
  {
    label: "Feed",
    icon: MessageSquareText,
    path: "/dashboard/feed",
    section: "overview",
  },
  {
    label: "Pages",
    icon: FileText,
    path: "/dashboard/feed/pages",
    section: "overview",
    parent: "/dashboard/feed",
  },
  {
    label: "Draw",
    icon: PenTool,
    path: "/dashboard/draw",
    section: "overview",
  },
  {
    label: "Kanban",
    icon: SquareKanban,
    path: "/dashboard/kanban",
    section: "overview",
  },
  {
    label: "This week",
    icon: CalendarDays,
    path: "/dashboard/kanban/this-week",
    section: "overview",
    parent: "/dashboard/kanban",
  },
  {
    label: "Calendar",
    icon: CalendarRange,
    path: "/dashboard/kanban/calendar",
    section: "overview",
    parent: "/dashboard/kanban",
  },
  {
    label: "Reminders",
    icon: Bell,
    path: "/dashboard/kanban/reminders",
    section: "overview",
    parent: "/dashboard/kanban",
  },
  {
    label: "Money",
    icon: Wallet,
    path: "/dashboard/budget",
    section: "finance",
  },
  {
    label: "Expenses",
    icon: Receipt,
    path: "/dashboard/budget/expenses",
    section: "finance",
    parent: "/dashboard/budget",
  },
  {
    label: "Incomes",
    icon: TrendingUp,
    path: "/dashboard/budget/incomes",
    section: "finance",
    parent: "/dashboard/budget",
  },
  {
    label: "Exchange",
    icon: ArrowLeftRight,
    path: "/dashboard/exchange",
    section: "finance",
    parent: "/dashboard/budget",
  },
  {
    label: "Services",
    icon: Server,
    path: "/dashboard/services",
    section: "system",
  },
  {
    label: "Users",
    icon: Users,
    path: "/dashboard/admin/users",
    section: "admin",
    adminOnly: true,
  },
  {
    label: "Backups",
    icon: DatabaseBackup,
    path: "/dashboard/admin/backups",
    section: "admin",
    adminOnly: true,
  },
  {
    label: "API keys",
    icon: KeyRound,
    path: "/dashboard/admin/keys",
    section: "admin",
    adminOnly: true,
  },
  // Settings closes the list, right after the admin pages, under the account it
  // belongs to; the account menus (sidebar foot, header, More) open it too.
  {
    label: "Settings",
    icon: SlidersHorizontal,
    path: "/dashboard/settings",
    section: "account",
  },
];
