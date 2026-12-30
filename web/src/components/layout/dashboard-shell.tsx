import { useState } from "react";
import { useLocation, useMatch } from "react-router-dom";
import { motion } from "motion/react";
import { SidebarProvider } from "./sidebar-context";
import { Sidebar } from "./sidebar";
import { MobileBottomNav } from "./mobile-bottom-nav";
import { ContentHeader } from "./content-header";
import { PageTitleProvider } from "./page-title";
import { useTellNudges } from "@/hooks/use-outlook";
import { cn } from "@/lib/utils";
import { tabEnterFrom } from "@/lib/motion";
import { bottomTabOf, primaryItems } from "./bottom-nav-items";
import { MODE_ROW_ID } from "@/lib/vim-settings";
import { useDrawFocus } from "@/lib/draw-focus";
import { CommandPalette } from "./command-palette";
import { MessagePopUp } from "@/components/messages/message-pop-up";
import { PageErrorBoundary, PartErrorBoundary } from "./page-error-boundary";

// TellNudges passes money nudges on to the phone, whatever page is open
// (coregateway#242). It shows nothing itself.
function TellNudges() {
  useTellNudges();
  return null;
}

const tabs = primaryItems.map((i) => i.path);

function ShellInner({ children }: { children: React.ReactNode }) {
  const { pathname } = useLocation();
  // The Draw editor gets the whole phone screen: its own compact top bar
  // replaces the dashboard header and bottom nav. Tablets and desktops keep
  // the normal shell.
  const isDrawEditor = useMatch("/dashboard/draw/:boardId") !== null;
  // Focus mode hides the desktop chrome around the editor (#115).
  const focus = useDrawFocus() && isDrawEditor;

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
      {!focus && (
        <PartErrorBoundary name="The sidebar">
          <Sidebar />
        </PartErrorBoundary>
      )}

      {/* main content area */}
      <div className="flex flex-1 flex-col min-w-0 overflow-hidden">
        <div className={cn(isDrawEditor && "hidden md:block", focus && "md:hidden")}>
          <PartErrorBoundary name="The header">
            <ContentHeader />
          </PartErrorBoundary>
        </div>
        {/* Ctrl+K / ⌘K from anywhere (coregateway#169). */}
        <PartErrorBoundary name="The command palette">
          <CommandPalette />
        </PartErrorBoundary>
        {/* A message that has just come, over any page (coregateway#212). */}
        <PartErrorBoundary name="The message pop-up">
          <MessagePopUp />
        </PartErrorBoundary>
        <PartErrorBoundary name="Money nudges">
          <TellNudges />
        </PartErrorBoundary>

        {/* Keyed so each route starts at the top. The entrance is a CSS
            animation the compositor runs on its own: the new page's mount
            blocks the main thread for a few frames, which a JS-driven
            slide stuttered through. */}
        {/* layoutScroll: the shared pills and underlines in a page are
            measured without its scroll, or they fly in from wherever the
            page was scrolled to. */}
        <motion.main
          key={pathname}
          layoutScroll
          className={cn(
            "route-enter flex-1 overflow-y-auto",
            // The Draw editor reads its canvas's offset as it mounts, which
            // a moving page would skew: it only fades.
            isDrawEditor ? "route-fade" : route.from && `route-from-${route.from}`,
            isDrawEditor
              ? "min-h-0 max-md:overflow-hidden max-md:pb-0"
              : // The bar, and the + standing over its edge (coregateway#240).
                "pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:pb-0",
          )}
        >
          <PageErrorBoundary>{children}</PageErrorBoundary>
        </motion.main>

        {/* Vim's mode line, in a row of its own under the page; above the
            docked bar and the home indicator on a phone. */}
        <div
          id={MODE_ROW_ID}
          className={cn(
            "shrink-0 bg-background [--mode-row-x:1rem] md:[--mode-row-x:2rem] lg:[--mode-row-x:4rem]",
            "not-empty:pb-[calc(4.75rem+env(safe-area-inset-bottom))] md:not-empty:pb-0",
          )}
        />
      </div>

      {/* the phone's bottom bar, not under the full-screen editor */}
      {!isDrawEditor && (
        <PartErrorBoundary name="The bottom bar">
          <MobileBottomNav />
        </PartErrorBoundary>
      )}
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
