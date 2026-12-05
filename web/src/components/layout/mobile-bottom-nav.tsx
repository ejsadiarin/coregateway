import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, animate, useMotionValue, type Variants } from 'motion/react';
import { LogOut, MoreHorizontal, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/auth-context';
import { useSignOut } from '@/contexts/outbox-context';
import {
  bottomTabOf,
  overflowGroups,
  overflowItems,
  pageOf,
  primaryItems,
  subPagesOf,
  type BottomNavItem
} from './bottom-nav-items';
import { useQueryClient } from '@tanstack/react-query';

// The active tab's tick, which glides to the next tab (one bottom nav is
// ever mounted, so a fixed layoutId is enough).
function NavTick() {
  return (
    <div className="absolute inset-x-0 top-0 flex justify-center">
      <motion.div
        layoutId="bottom-nav-tick"
        className="h-[2px] w-6 rounded-full bg-primary"
        transition={{ type: 'spring', bounce: 0.2, duration: 0.4 }}
      />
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
      aria-current={isActive && ticked ? 'page' : undefined}
      className={cn(
        'relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 py-2',
        'transition-colors duration-200 active:scale-95',
        isActive ? 'text-primary' : 'text-muted-foreground active:text-foreground'
      )}
      {...rest}
    >
      {ticked && <NavTick />}
      <Icon className="h-5 w-5 shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
      <span className={cn('max-w-full truncate text-[10px] tracking-wide', isActive && 'font-medium')}>{label}</span>
    </button>
  );
}

// MoreSheet is every page that is not a tab, grouped as in the sidebar,
// rising out of the bar. Tap outside, press Escape or pull it down to close.
function MoreSheet({
  isOpen,
  onClose,
  isAdmin,
  activePath,
  onNavigate,
  onLogout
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
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            className="fixed inset-0 z-40 bg-black/50 md:hidden"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />

          <motion.div
            role="dialog"
            aria-label="More pages"
            className={cn(
              'fixed inset-x-2 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 md:hidden',
              'max-h-[70dvh] overflow-y-auto overscroll-contain',
              'rounded-2xl border border-sidebar-border bg-sidebar shadow-2xl shadow-black/40'
            )}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 0.6 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 80 || info.velocity.y > 500) onClose();
            }}
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 460, damping: 36 }}
          >
            <div className="mx-auto mt-2 h-1 w-8 rounded-full bg-muted-foreground/25" />

            <div className="space-y-4 px-3 pb-3 pt-2">
              {overflowGroups(isAdmin).map((group, gi) => (
                <section key={group.section}>
                  <h2 className="px-1 pb-2 font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
                    {group.label}
                  </h2>
                  <div className="grid grid-cols-4 gap-1.5">
                    {group.items.map((item, i) => {
                      const isActive = item.path === activePath;
                      return (
                        <motion.button
                          key={item.path}
                          type="button"
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => onNavigate(item.path)}
                          initial={{ opacity: 0, y: 8 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.03 + (gi * 3 + i) * 0.02, duration: 0.2 }}
                          className={cn(
                            'flex h-[4.25rem] flex-col items-center justify-center gap-1.5 rounded-xl border px-1 text-[11px] transition-colors active:scale-95',
                            isActive
                              ? 'border-primary/40 bg-primary/10 text-primary'
                              : 'border-transparent bg-sidebar-accent/50 text-sidebar-foreground active:bg-sidebar-accent'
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
        </>
      )}
    </AnimatePresence>
  );
}

// SubTray is the tab you're in, tapped again: its own page and the pages
// under it, rising in a column out of the tab. Tap outside, press Escape,
// tap the tab again or leave the page to close it.
const TRAY_W = 168;

function SubTray({
  tray,
  activePath,
  onClose,
  onNavigate
}: {
  tray: { tab: string; cx: number } | null;
  activePath: string | null;
  onClose: () => void;
  onNavigate: (path: string) => void;
}) {
  useEffect(() => {
    if (!tray) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tray, onClose]);

  const items: BottomNavItem[] = tray ? subPagesOf(tray.tab) : [];
  const left = tray ? Math.min(Math.max(tray.cx - TRAY_W / 2, 8), window.innerWidth - TRAY_W - 8) : 0;
  // where the tab sits within the tray, so the tray grows out of it
  const originX = tray ? `${Math.min(Math.max(tray.cx - left, 0), TRAY_W)}px` : '50%';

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
          <motion.div
            key={`tray-${tray.tab}`}
            role="menu"
            aria-label={`${items[0].label} pages`}
            className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] z-50 flex flex-col-reverse gap-1.5 md:hidden"
            style={{ left, width: TRAY_W, transformOrigin: `${originX} 100%` }}
            initial={{ opacity: 0, scale: 0.6, y: 16 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.6, y: 16, transition: { duration: 0.16 } }}
            transition={{ type: 'spring', stiffness: 520, damping: 34 }}
          >
            {items.map((item, i) => {
              const isActive = item.path === activePath;
              return (
                <motion.button
                  key={item.path}
                  type="button"
                  role="menuitem"
                  aria-current={isActive ? 'page' : undefined}
                  onClick={() => onNavigate(item.path)}
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 30, delay: 0.03 + i * 0.04 }}
                  whileTap={{ scale: 0.95 }}
                  className={cn(
                    'flex h-11 items-center gap-2.5 rounded-xl border px-3 text-sm shadow-lg shadow-black/30 transition-colors',
                    isActive
                      ? 'border-primary/40 bg-sidebar text-primary'
                      : 'border-sidebar-border bg-sidebar text-sidebar-foreground active:bg-sidebar-accent'
                  )}
                >
                  <item.icon className="h-4 w-4 shrink-0" strokeWidth={isActive ? 2.25 : 1.75} />
                  <span className="truncate">{item.label}</span>
                </motion.button>
              );
            })}
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}

// How far a finger drags the bar up before it lifts off as the orb.
const LIFT_AT = 18;

// Lifting off, the bar shrinks into the finger's point. AnimatePresence
// hands that point in as `custom` (within the bar), with the radius that
// covers the whole bar from there.
const liftVariants: Variants = {
  lift: (at?: { x: number; y: number; full: number }) =>
    at
      ? {
          clipPath: [`circle(${at.full}px at ${at.x}px ${at.y}px)`, `circle(0px at ${at.x}px ${at.y}px)`],
          transition: { duration: 0.28, ease: [0.5, 0, 0.75, 0] as const }
        }
      : { y: 60, transition: { duration: 0.2 } }
};

// MobileBottomNav is the docked bar. Drag it up and it lifts off as the
// movable orb (onLift gets the finger's point, on screen and within the
// bar). Given morphFrom, the orb's centre as it docked, the bar opens out
// of that point and its tabs spill from it.
export function MobileBottomNav({
  morphFrom,
  onLift
}: {
  morphFrom?: { x: number; y: number } | null;
  onLift?: (screen: { x: number; y: number }, inBar: { x: number; y: number; full: number }) => void;
} = {}) {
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
  const navRef = useRef<HTMLElement>(null);
  const pull = useMotionValue(0);

  // Dock: the bar grows out of the orb's circle and the tabs spill out of
  // it, before the first paint so the orb never blinks.
  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav || !morphFrom) return;
    const r = nav.getBoundingClientRect();
    const cx = morphFrom.x - r.left;
    const cy = morphFrom.y - r.top;
    const full = Math.hypot(Math.max(cx, r.width - cx), Math.max(cy, r.height - cy));
    nav.style.clipPath = `circle(28px at ${cx}px ${cy}px)`;
    const grow = animate(
      nav,
      { clipPath: [`circle(28px at ${cx}px ${cy}px)`, `circle(${full}px at ${cx}px ${cy}px)`] },
      { type: 'spring', stiffness: 210, damping: 26 }
    );
    grow.then(() => (nav.style.clipPath = ''));
    nav.querySelectorAll<HTMLElement>('[data-bar-item]').forEach((el, i) => {
      const b = el.getBoundingClientRect();
      const dx = morphFrom.x - (b.left + b.width / 2);
      const dy = morphFrom.y - (b.top + b.height / 2);
      animate(
        el,
        { x: [dx, 0], y: [dy, 0], scale: [0.3, 1], opacity: [0, 1] },
        { type: 'spring', stiffness: 340, damping: 24, delay: 0.04 + Math.abs(dx) / 2400 + i * 0.01 }
      );
    });
    navigator.vibrate?.(10);
    return () => grow.stop();
    // only on the mount that docked
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lift: a drag up the bar stretches it a little, then hands the finger to
  // the orb. A tap, or a drag any other way, is left alone.
  const onPointerDown = (e: React.PointerEvent) => {
    if (!onLift || isOverflowOpen || tray) return;
    const sx = e.clientX;
    const sy = e.clientY;
    const move = (ev: PointerEvent) => {
      const up = sy - ev.clientY;
      const side = Math.abs(ev.clientX - sx);
      if (up < -8 || (side > 12 && side > up)) return done();
      pull.set(-Math.max(0, up) * 0.35);
      if (up > LIFT_AT && up > side) {
        done();
        const r = navRef.current!.getBoundingClientRect();
        const x = ev.clientX - r.left;
        const y = ev.clientY - r.top;
        onLift(
          { x: ev.clientX, y: ev.clientY },
          { x, y, full: Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y)) }
        );
      }
    };
    const done = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', done);
      window.removeEventListener('pointercancel', done);
      animate(pull, 0, { type: 'spring', stiffness: 500, damping: 30 });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', done);
    window.addEventListener('pointercancel', done);
  };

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

  const handleNavigate = (path: string) => {
    if (path !== pathname) navigate(path);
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
    navigate('/login');
  };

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
        ref={navRef}
        onPointerDown={onPointerDown}
        className={cn(
          'fixed bottom-0 left-0 right-0 z-50 md:hidden touch-none',
          'border-t border-sidebar-border/80',
          'bg-sidebar'
        )}
        style={{ translateY: pull }}
        initial={morphFrom ? false : { y: 60 }}
        animate={{ y: 0 }}
        exit="lift"
        variants={liftVariants}
        transition={{ duration: 0.3, ease: [0.25, 0.1, 0.25, 1] }}
      >
        {/* grab handle: drag up to lift the bar off as the orb */}
        {onLift && (
          <div className="absolute left-1/2 top-1 h-[3px] w-7 -translate-x-1/2 rounded-full bg-muted-foreground/25" />
        )}
        {/* subtle top glow line */}
        <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-transparent via-primary/30 to-transparent opacity-50" />

        <div className="flex h-14 items-stretch px-1">
          {primaryItems.map((item) => (
            <NavButton
              key={item.path}
              label={item.label}
              icon={item.icon}
              isActive={item.path === tab}
              ticked={item.path === tab && !isOverflowOpen}
              aria-expanded={
                subPagesOf(item.path).length > 0 && item.path === tab ? tray?.tab === item.path : undefined
              }
              onPress={(e) => handleTab(item.path, e)}
            />
          ))}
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
    </>
  );
}
