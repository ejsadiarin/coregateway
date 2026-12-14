
import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from "react";

// Wide screens get the full sidebar; tablets and narrow laptop windows get
// the icon rail, so the work keeps the width. Toggling overrides that until
// the window crosses the breakpoint again.
const WIDE = "(min-width: 1280px)";
const isWide = () => typeof window === "undefined" || window.matchMedia(WIDE).matches;

interface SidebarContextType {
  isCollapsed: boolean;
  toggle: () => void;
  setCollapsed: (collapsed: boolean) => void;
}

const SidebarContext = createContext<SidebarContextType | undefined>(undefined);

export function SidebarProvider({ children }: { children: ReactNode }) {
  const [isCollapsed, setIsCollapsed] = useState(() => !isWide());
  useEffect(() => {
    const mq = window.matchMedia(WIDE);
    const onChange = () => setIsCollapsed(!mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const toggle = useCallback(() => setIsCollapsed((prev) => !prev), []);
  const setCollapsed = useCallback((collapsed: boolean) => setIsCollapsed(collapsed), []);

  return (
    <SidebarContext.Provider
      value={{ isCollapsed, toggle, setCollapsed }}
    >
      {children}
    </SidebarContext.Provider>
  );
}

export function useSidebar() {
  const context = useContext(SidebarContext);
  if (context === undefined) {
    throw new Error("useSidebar must be used within a SidebarProvider");
  }
  return context;
}
