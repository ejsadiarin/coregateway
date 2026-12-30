import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { motion, AnimatePresence } from "motion/react";
import { LogOut, MoreHorizontal, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuth } from "@/contexts/auth-context";
import { useSignOut } from "@/contexts/outbox-context";
import { useBackCloses } from "@/hooks/use-back-closes";
import { TABS_BEFORE_ADD, bottomTabOf, overflowGroups, overflowItems, pageOf, primaryItems, subPagesOf, type BottomNavItem } from "./bottom-nav-items";
import { PullToClose } from "./pull-to-close";
import { QuickAdd } from "./quick-add";
import { useQueryClient } from "@tanstack/react-query";

// The active tab's tick, which glides to the next tab (one bottom nav is
// ever mounted, so a fixed layoutId is enough).
function NavTick() {
  return (
    <div className="absolute inset-x-0 top-0 flex justify-center">
      <motion.div layoutId="bottom-nav-tick" className="h-[2px] w-6 rounded-full bg-primary" transition={{ type: "spring", bounce: 0.2, duration: 0.4 }} />
    </div>
  );
}

function NavButton({
  label,
  icon: Icon,
  isActive,
  ticked = isActive,
  onPress,
  ...rest
}: {
  label: string;
  icon: LucideIcon;
  isActive: boolean;
  ticked?: boolean;
  onPress: (e: React.MouseEvent<HTMLButtonElement>) => void;
} & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      onClick={onPress}
      data-bar-item
      aria-current={isActive && ticked ? "page" : undefined}
      className={cn(
        "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-2",
        "transition-colors duration-200 active:scale-95",
        isActive ? "text-primary" : "text-muted-foreground active:text-foreground",
      )}
      {...rest}
    >
      {ticked && <NavTick />}
      <Icon className="h-5 w-5 shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
      <span className={cn("max-w-full truncate text-[10px] tracking-wide", isActive && "font-medium")}>{label}</span>
    </button>
  );
}

// MoreSheet is every page that is not a tab, grouped as in the sidebar,
// rising out of the bar. Tap outside, press Escape or Back, or swipe down
// anywhere to close (its list scrolls first).
function MoreSheet({
  isOpen,
  onClose,
  isAdmin,
  activePath,
  onNavigate,
  onLogout,
}: {
  isOpen: boolean;
  onClose: () => void;
  isAdmin: boolean;
  activePath: string | null;
  onNavigate: (path: string) => void;
  onLogout: () => void;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            key="more-scrim"
            className="fixed inset-0 z-40 bg-black/50 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          <PullToClose key="more" onClose={onClose} className="fixed inset-x-2 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 md:hidden">
            <motion.div
              role="dialog"
              aria-label="More pages"
              className="flex max-h-[80dvh] flex-col rounded-2xl border border-sidebar-border bg-sidebar shadow-2xl shadow-black/40 backdrop-blur-xl"
              initial={{ opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 460, damping: 36 }}
            >
              <div aria-hidden className="flex h-6 shrink-0 items-center justify-center">
                <div className="h-1 w-8 rounded-full bg-muted-foreground/25" />
              </div>

              <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-3 pb-3">
                {overflowGroups(isAdmin).map((group, gi) => (
                  <section key={group.section}>
                    <h2 className="px-1 pb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">{group.label}</h2>
                    <div className="grid grid-cols-4 gap-1.5">
                      {group.items.map((item, i) => {
                        const isActive = item.path === activePath;
                        return (
                          <motion.button
                            key={item.path}
                            type="button"
                            aria-current={isActive ? "page" : undefined}
                            onClick={() => onNavigate(item.path)}
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            transition={{ delay: 0.03 + (gi * 3 + i) * 0.02, duration: 0.2 }}
                            className={cn(
                              "flex h-[4.25rem] flex-col items-center justify-center gap-1.5 rounded-xl border px-1 text-[11px] transition-[color,background-color,border-color,scale] active:scale-95",
                              isActive
                                ? "border-primary/40 bg-primary/10 text-primary"
                                : "border-transparent bg-sidebar-accent/50 text-sidebar-foreground active:bg-sidebar-accent",
                            )}
                          >
                            <item.icon className="h-5 w-5 shrink-0" />
                            <span className="max-w-full truncate">{item.label}</span>
                          </motion.button>
                        );
                      })}
                    </div>
                  </section>
                ))}

                <button
                  type="button"
                  onClick={onLogout}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm text-destructive transition-colors active:bg-destructive/10"
                >
                  <LogOut className="h-4 w-4 shrink-0" />
                  Log out
                </button>
              </div>
            </motion.div>
          </PullToClose>
        </>
      )}
    </AnimatePresence>
  );
}

// SubTray is the tab you're in, tapped again: its own page and the pages
// under it, rising in a column out of the tab. Tap outside, press Escape,
// Back, swipe down, tap the tab again or leave the page to close it.
const TRAY_W = 168;

function SubTray({
  tray,
  activePath,
  onClose,
  onNavigate,
}: {
  tray: { tab: string; cx: number } | null;
  activePath: string | null;
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  useEffect(() => {
    if (!tray) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tray, onClose]);

  const items: BottomNavItem[] = tray ? subPagesOf(tray.tab) : [];
  const left = tray ? Math.min(Math.max(tray.cx - TRAY_W / 2, 8), window.innerWidth - TRAY_W - 8) : 0;
  // where the tab sits within the tray, so the tray grows out of it
  const originX = tray ? `${Math.min(Math.max(tray.cx - left, 0), TRAY_W)}px` : "50%";

  return (
    <AnimatePresence>
      {tray && items.length > 0 && (
        <>
          <motion.div
            key="tray-scrim"
            className="fixed inset-0 z-40 bg-black/30 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <PullToClose
            key={`tray-${tray.tab}`}
            onClose={onClose}
            className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-50 md:hidden"
            style={{ left, width: TRAY_W }}
          >
            <motion.div
              role="menu"
              aria-label={`${items[0].label} pages`}
              className="flex flex-col-reverse gap-1.5"
              style={{ transformOrigin: `${originX} 100%` }}
              initial={{ opacity: 0, scale: 0.6, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.6, y: 16, transition: { duration: 0.16 } }}
              transition={{ type: "spring", stiffness: 520, damping: 34 }}
            >
              {items.map((item, i) => {
                const isActive = item.path === activePath;
                return (
                  <motion.button
                    key={item.path}
                    type="button"
                    role="menuitem"
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => onNavigate(item.path)}
                    initial={{ opacity: 0, y: 14 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ type: "spring", stiffness: 520, damping: 30, delay: 0.03 + i * 0.04 }}
                    className={cn(
                      "flex h-11 items-center gap-2.5 rounded-xl border px-3 text-sm shadow-lg shadow-black/30 transition-[color,background-color,border-color,scale] active:scale-95",
                      isActive
                        ? "border-primary/40 bg-sidebar text-primary"
                        : "border-sidebar-border bg-sidebar text-sidebar-foreground active:bg-sidebar-accent",
                    )}
                  >
                    <item.icon className="h-4 w-4 shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
                    <span className="truncate">{item.label}</span>
                  </motion.button>
                );
              })}
            </motion.div>
          </PullToClose>
        </>
      )}
    </AnimatePresence>
  );
}

// MobileBottomNav is the phone's navigation: the main services as tabs, +
// in the middle to add something, every other page under More.
export function MobileBottomNav() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isAdmin } = useAuth();
  const signOut = useSignOut();
  const [isOverflowOpen, setOverflowOpen] = useState(false);
  const closeOverflow = useCallback(() => setOverflowOpen(false), []);
  // The open sub-page tray: its tab, and the tab's centre on screen.
  const [tray, setTray] = useState<{ tab: string; cx: number } | null>(null);
  const closeTray = useCallback(() => setTray(null), []);
  // The page shown (Expenses), and the tab it sits under (Budget). A page
  // under no tab, like Services, lights More instead.
  const page = pageOf(pathname);
  const tab = bottomTabOf(pathname);
  const isOverflowActive = page !== null && tab === null && overflowItems.some((i) => i.path === page);

  // Leaving the page closes More, however it was left.
  const [seenPath, setSeenPath] = useState(pathname);
  if (seenPath !== pathname) {
    setSeenPath(pathname);
    if (isOverflowOpen) setOverflowOpen(false);
    if (tray) setTray(null);
  }

  useBackCloses(isOverflowOpen, closeOverflow);
  useBackCloses(tray !== null, closeTray);

  // Home is under every tab: moving between the others takes the place of
  // the page left, so Back from any of them goes Home. An open tray or More
  // has an entry of its own, which the page picked takes instead.
  const handleNavigate = (path: string) => {
    // Where the browser is, not the last render: two quick taps beat it.
    const at = window.location.pathname;
    if (path !== at) navigate(path, { replace: at !== "/dashboard" || isOverflowOpen || tray !== null });
    setOverflowOpen(false);
    setTray(null);
  };

  // A tab you're not in goes there. The tab you're in, if it has pages
  // under it, opens (or closes) its tray instead.
  const handleTab = (path: string, e: React.MouseEvent<HTMLButtonElement>) => {
    if (path !== tab || subPagesOf(path).length === 0) return handleNavigate(path);
    setOverflowOpen(false);
    if (tray) return setTray(null);
    const r = e.currentTarget.getBoundingClientRect();
    setTray({ tab: path, cx: r.left + r.width / 2 });
    navigator.vibrate?.(6);
  };

  const handleLogout = async () => {
    setOverflowOpen(false);
    // Items still waiting to send: the owner may choose to stay.
    if (!(await signOut())) return;
    queryClient.clear();
    navigate("/login");
  };

  const tabs = primaryItems.map((item) => (
    <NavButton
      key={item.path}
      label={item.label}
      icon={item.icon}
      isActive={item.path === tab}
      ticked={item.path === tab && !isOverflowOpen}
      aria-expanded={subPagesOf(item.path).length > 0 && item.path === tab ? tray?.tab === item.path : undefined}
      onPress={(e) => handleTab(item.path, e)}
    />
  ));

  return (
    <>
      <SubTray tray={tray} activePath={page} onClose={closeTray} onNavigate={handleNavigate} />

      <MoreSheet
        isOpen={isOverflowOpen}
        onClose={closeOverflow}
        isAdmin={isAdmin}
        activePath={page}
        onNavigate={handleNavigate}
        onLogout={handleLogout}
      />

      {/* the docked bottom bar */}
      <motion.nav
        data-bottom-bar
        className={cn(
          "fixed bottom-0 left-0 right-0 z-50 md:hidden",
          "border-t border-sidebar-border/80",
          // --sidebar lets a little through; what scrolls under must not.
          "bg-background bg-[linear-gradient(var(--sidebar),var(--sidebar))]",
        )}
        initial={{ y: 60 }}
        animate={{ y: 0 }}
        transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
      >
        {/* subtle top glow line */}
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent opacity-50" />

        <div className="flex h-16 items-stretch px-1">
          {tabs.slice(0, TABS_BEFORE_ADD)}
          {/* where + sits */}
          <span className="w-17 shrink-0" />
          {tabs.slice(TABS_BEFORE_ADD)}
          <NavButton
            label="More"
            icon={MoreHorizontal}
            isActive={isOverflowOpen || isOverflowActive}
            ticked={isOverflowActive && !isOverflowOpen}
            aria-expanded={isOverflowOpen}
            aria-haspopup="dialog"
            onPress={() => {
              setTray(null);
              setOverflowOpen((prev) => !prev);
            }}
          />
        </div>

        {/* safe area padding for devices with home indicator */}
        <div className="pb-[env(safe-area-inset-bottom)]" />
      </motion.nav>

      <QuickAdd
        onOpen={() => {
          setOverflowOpen(false);
          setTray(null);
        }}
      />
    </>
  );
}
