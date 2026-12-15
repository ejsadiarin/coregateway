import { useState } from "react";
import { useLocation, useMatch } from "react-router-dom";
import { SidebarProvider } from "./sidebar-context";
import { Sidebar } from "./sidebar";
import { MobileNav } from "./mobile-nav";
import { useMobileNavMode } from "./mobile-nav-mode";
import { ContentHeader } from "./content-header";
import { PageTitleProvider } from "./page-title";
import { cn } from "@/lib/utils";
import { tabEnterFrom } from "@/lib/motion";
import { bottomTabOf, primaryItems } from "./bottom-nav-items";
import { useDrawFocus } from "@/lib/draw-focus";
import { CommandPalette } from "./command-palette";

const tabs = primaryItems.map((i) => i.path);

function ShellInner({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  // The Draw editor gets the whole phone screen: its own compact top bar
  // replaces the dashboard header and bottom nav. Tablets and desktops keep
  // the normal shell.
  const isDrawEditor = useMatch("/dashboard/draw/:boardId") !== null;
  // Focus mode hides the desktop chrome around the editor (#115).
  const focus = useDrawFocus() && isDrawEditor;
  // Only the docked bar takes room at the bottom; the orb floats.
  const hasBottomBar = useMobileNavMode() === "bar";

  // Which side the new page comes in from: a move between bottom-nav tabs
  // slides in from the side of the tab picked (phones only, in app.css);
  // anything else fades in with a slight rise.
  const [route, setRoute] = useState<{ path: string; from: "left" | "right" | null }>({ path: pathname, from: null });
  if (route.path !== pathname) {
    setRoute({ path: pathname, from: tabEnterFrom(tabs, bottomTabOf(route.path), bottomTabOf(pathname)) });
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      {/* desktop sidebar */}
      {!focus && <Sidebar />}

      {/* main content area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        <div className={cn(isDrawEditor && "hidden md:block", focus && "md:hidden")}>
          <ContentHeader />
        </div>
        {/* Ctrl+K / ⌘K from anywhere (coregateway#169). */}
        <CommandPalette />

        {/* Keyed so each route starts at the top. The entrance is a CSS
            animation the compositor runs on its own: the new page's mount
            blocks the main thread for a few frames, which a JS-driven
            slide stuttered through. */}
        <main
          key={pathname}
          className={cn(
            "route-enter flex-1 overflow-y-auto",
            // The Draw editor reads its canvas's offset as it mounts, which
            // a moving page would skew: it only fades.
            isDrawEditor ? "route-fade" : route.from && `route-from-${route.from}`,
            isDrawEditor
              ? "min-h-0 max-md:overflow-hidden max-md:pb-0"
              : hasBottomBar
                ? "pb-[calc(4rem+env(safe-area-inset-bottom))] md:pb-0"
                : // The orb floats over a phone's page: a page that ends in a
                  // list it could cover (the Feed's) leaves --orb-room under it.
                  "pb-[env(safe-area-inset-bottom)] [--orb-room:4.5rem] md:pb-0 md:[--orb-room:0px]",
          )}
        >
          {children}
        </main>

      </div>

      {/* phone nav (orb or bottom bar), not under the full-screen editor */}
      {!isDrawEditor && <MobileNav />}
    </div>
  );
}

export function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <SidebarProvider>
      <PageTitleProvider>
        <ShellInner>{children}</ShellInner>
      </PageTitleProvider>
    </SidebarProvider>
  );
}
