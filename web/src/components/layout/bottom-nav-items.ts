import { matchNavPath, navItems, sectionLabels, type NavItem, type NavSection } from "./sidebar-nav-items";

// The phone's nav, built from the sidebar's list so the two never drift:
// the main services are tabs on the bar, and
// every other page sits under More.
export type BottomNavItem = NavItem;

// The tabs, in bar order, with the shorter names a tab has room for. Kanban
// and Feed, opened most, are on the right, under the owner's thumb
// (coregateway#240).
const TABS: { path: string; label?: string }[] = [
  { path: "/dashboard", label: "Home" },
  { path: "/dashboard/draw" },
  { path: "/dashboard/budget" },
  { path: "/dashboard/kanban" },
  { path: "/dashboard/feed" },
];

// The + sits in the middle of the bar, after this many tabs: with More at
// the end there are as many on each side.
export const TABS_BEFORE_ADD = 3;

export const primaryItems: BottomNavItem[] = TABS.map(({ path, label }) => {
  const item = navItems.find((i) => i.path === path)!;
  return label ? { ...item, label } : item;
});

const tabPaths = primaryItems.map((i) => i.path);

// Every page that is not a tab and not still to come.
export const overflowItems: BottomNavItem[] = navItems.filter((i) => !i.disabled && !tabPaths.includes(i.path));

// overflowGroups is More's list for this user, grouped by sidebar section.
export function overflowGroups(isAdmin: boolean): { section: NavSection; label: string; items: BottomNavItem[] }[] {
  const items = overflowItems.filter((i) => !i.adminOnly || isAdmin);
  const sections = [...new Set(items.map((i) => i.section))];
  return sections.map((section) => ({
    section,
    label: sectionLabels[section],
    items: items.filter((i) => i.section === section),
  }));
}

// pageOf is the nav item that owns a page (its path), or null. It matches
// against every nav path, so /dashboard/kanban is Kanban, not Home.
export function pageOf(pathname: string): string | null {
  return matchNavPath(pathname, navItems.map((i) => i.path));
}

// bottomTabOf is the tab a page sits under: its own, or its sidebar
// parent's (Expenses is under Money, Reminders under Kanban). Null for a
// page under More alone, like Services, or under nothing.
export function bottomTabOf(pathname: string): string | null {
  let path = pageOf(pathname);
  while (path !== null) {
    if (tabPaths.includes(path)) return path;
    path = navItems.find((i) => i.path === path)?.parent ?? null;
  }
  return null;
}

// subPagesOf is a tab's tray: the tab's own page, then the pages nested
// under it in the sidebar (Feed, Pages). Empty for a tab with none, like
// Draw, which then has no tray.
export function subPagesOf(tab: string): BottomNavItem[] {
  const children = navItems.filter((i) => i.parent === tab && !i.disabled);
  if (children.length === 0) return [];
  return [navItems.find((i) => i.path === tab)!, ...children];
}
