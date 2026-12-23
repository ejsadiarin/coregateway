import { useAuth } from "@/contexts/auth-context";
import { NudgeBanner } from "@/components/budget/nudge-banner";
import { PhoneTiles } from "@/components/home/phone-tiles";
import { LatestNotesCard } from "@/components/home/latest-notes-card";
import { BoardOrCalendar } from "@/components/home/board-or-calendar";
import { QuickCaptureCard } from "@/components/home/quick-capture-card";
import { BudgetGlanceCard } from "@/components/home/budget-glance-card";
import { ComingUp } from "@/components/home/coming-up";
import { DailyQuote } from "@/components/home/daily-quote";
import { HomeSky } from "@/components/home/home-sky";
import { QuestList } from "@/components/quests/quest-list";
import { ServiceHealthLine } from "@/components/home/service-health-line";
import { useIsPhone } from "@/hooks/use-is-phone";
import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { QUESTS } from "@/lib/messages";
import { SheetsCloseOnBack } from "@/components/budget/ledger/use-sheet-close";

// useScrollToQuests brings Daily quests into view when Home is opened from a
// quest message, each time, Home open already or not (coregateway#221); the
// state is then cleared, so a reload or Back doesn't scroll again.
function useScrollToQuests() {
  const location = useLocation();
  const navigate = useNavigate();
  const wanted = (location.state as { scrollTo?: string } | null)?.scrollTo === QUESTS;
  useEffect(() => {
    if (!wanted) return;
    const frame = requestAnimationFrame(() => {
      const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(QUESTS)?.scrollIntoView({ block: "start", behavior: still ? "auto" : "smooth" });
      navigate({ pathname: location.pathname, search: location.search, hash: location.hash }, { replace: true, state: null });
    });
    return () => cancelAnimationFrame(frame);
  }, [location.key, wanted, navigate, location.pathname, location.search, location.hash]);
}

export default function DashboardPage() {
  const { isAdmin, isGuest } = useAuth();
  const phone = useIsPhone();
  useScrollToQuests();

  // A phone has tiles (coregateway#238); a wider screen the cards.
  if (phone) {
    return (
      <SheetsCloseOnBack.Provider value>
        <HomeSky demo={isGuest} />
        <PhoneTiles />
      </SheetsCloseOnBack.Provider>
    );
  }

  return (
    <>
      <HomeSky demo={isGuest} />
      <div className="space-y-4 px-4 py-6 md:px-6">
        <NudgeBanner />
        <div className="grid grid-cols-[minmax(0,1fr)] gap-x-12 gap-y-8 pb-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <QuestList />
          <div className="min-w-0 space-y-8">
            <ComingUp />
            <DailyQuote />
          </div>
        </div>
        <BudgetGlanceCard />
        <QuickCaptureCard />
        <BoardOrCalendar />
        <LatestNotesCard />

        {isAdmin && <ServiceHealthLine className="pt-1" />}
      </div>
    </>
  );
}
