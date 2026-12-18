import { useAuth } from "@/contexts/auth-context";
import { LatestNotesCard } from "@/components/home/latest-notes-card";
import { BoardOrCalendar } from "@/components/home/board-or-calendar";
import { QuickCaptureCard } from "@/components/home/quick-capture-card";
import { BudgetGlanceCard } from "@/components/home/budget-glance-card";
import { ComingUp } from "@/components/home/coming-up";
import { DailyQuote } from "@/components/home/daily-quote";
import { HomeSky } from "@/components/home/home-sky";
import { QuestList } from "@/components/quests/quest-list";
import { ServiceHealthLine } from "@/components/home/service-health-line";

export default function DashboardPage() {
  const { isAdmin, isGuest } = useAuth();

  return (
    <>
      <HomeSky demo={isGuest} />
      <div className="space-y-4 px-4 py-6 md:px-6">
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
