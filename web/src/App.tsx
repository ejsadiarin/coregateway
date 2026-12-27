import { lazy, Suspense } from "react";
import { MotionConfig } from "motion/react";
import { Routes, Route, Navigate } from "react-router-dom";
import { LastSeenProvider } from "@/contexts/last-seen-provider";
import { OutboxProvider } from "@/contexts/outbox-context";
import { OnlineOnly } from "@/components/layout/needs-connection";
import { EntrancePortal } from "@/components/entrance/entrance-portal";
import { DashboardLayout } from "@/pages/dashboard/layout";
import DashboardPage from "@/pages/dashboard/page";
import { lazyPage } from "@/lib/lazy-page";
import { DrawEditorSkeleton } from "@/pages/dashboard/draw/skeleton";

// Home opens with the app; every other page is its own file, fetched once
// Home is up (lib/lazy-page), so the first load stays small. A literal path
// comes before one with a parameter it would also match.
const LoginPage = lazyPage("/login", () => import("@/pages/login"));
const RegisterPage = lazyPage("/register", () => import("@/pages/register"));
const StatusPage = lazyPage("/dashboard/status", () => import("@/pages/dashboard/status/page"));
const MessagesPage = lazyPage("/dashboard/status/messages", () => import("@/pages/dashboard/status/messages"));
const RemindsYouPage = lazyPage("/dashboard/reminds-you", () => import("@/pages/dashboard/reminds-you"));
const ServicesPage = lazyPage("/dashboard/services", () => import("@/pages/dashboard/services"));
const BudgetPage = lazyPage("/dashboard/budget", () => import("@/pages/dashboard/budget/page"));
const ExpensesPage = lazyPage("/dashboard/budget/expenses", () => import("@/pages/dashboard/budget/expenses"));
const IncomesPage = lazyPage("/dashboard/budget/incomes", () => import("@/pages/dashboard/budget/incomes"));
const SettingsPage = lazyPage("/dashboard/settings", () => import("@/pages/dashboard/settings"));
const UsersPage = lazyPage("/dashboard/admin/users", () => import("@/pages/dashboard/admin/users"));
const BackupsPage = lazyPage("/dashboard/admin/backups", () => import("@/pages/dashboard/admin/backups"));
const ApiKeysPage = lazyPage("/dashboard/admin/keys", () => import("@/pages/dashboard/admin/keys"));
const KanbanBoardsPage = lazyPage("/dashboard/kanban", () => import("@/pages/dashboard/kanban/boards"));
const KanbanRemindersPage = lazyPage("/dashboard/kanban/reminders", () => import("@/pages/dashboard/kanban/reminders"));
const KanbanThisWeekPage = lazyPage("/dashboard/kanban/this-week", () => import("@/pages/dashboard/kanban/this-week"));
const KanbanCalendarPage = lazyPage("/dashboard/kanban/calendar", () => import("@/pages/dashboard/kanban/calendar"));
const KanbanBoardPage = lazyPage("/dashboard/kanban/:boardId", () => import("@/pages/dashboard/kanban/board"));
const FeedPage = lazyPage("/dashboard/feed", () => import("@/pages/dashboard/feed/page"));
const NotePage = lazyPage("/dashboard/feed/pages/:noteId", () => import("@/pages/dashboard/feed/note-page"));
const PagesPage = lazyPage("/dashboard/feed/pages", () => import("@/pages/dashboard/feed/pages"));
const JournalEntryPage = lazyPage("/dashboard/feed/journal/:name", () => import("@/pages/dashboard/feed/journal-entry"));
const ExchangePage = lazyPage("/dashboard/exchange", () => import("@/pages/dashboard/exchange"));
const SharePage = lazyPage("/share", () => import("@/pages/share/page"));

// Excalidraw stays out of the dashboard bundle: this chunk loads only on
// /dashboard/draw/:boardId.
const DrawPage = lazy(() => import("@/pages/dashboard/draw/page"));
// The boards list carries no canvas code, so it splits into its own tiny chunk.
const BoardsPage = lazy(() => import("@/pages/dashboard/draw/boards"));

// The boards list is not the editor, so it gets a list-shaped fallback.
function BoardsSkeleton() {
  return (
    <div role="status" aria-label="Loading boards" className="mx-auto max-w-3xl p-6">
      <div className="h-7 w-32 animate-pulse rounded bg-muted" />
      <div className="mt-5 h-10 w-full animate-pulse rounded-lg bg-muted/40" />
      <div className="mt-6 space-y-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-12 animate-pulse rounded-lg bg-muted/30" />
        ))}
      </div>
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <Routes>
      <Route path="/" element={<EntrancePortal />} />
      <Route path="/login" element={<Suspense><LoginPage /></Suspense>} />
      <Route path="/register" element={<Suspense><RegisterPage /></Suspense>} />
      <Route path="/share" element={<Suspense><SharePage /></Suspense>} />

      <Route
        path="/dashboard"
        element={
          <LastSeenProvider>
            <OutboxProvider>
              <DashboardLayout />
            </OutboxProvider>
          </LastSeenProvider>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="feed" element={<FeedPage />} />
        <Route path="feed/pages" element={<PagesPage />} />
        <Route path="feed/pages/:noteId" element={<NotePage />} />
        <Route path="feed/journal/:name" element={<JournalEntryPage />} />
        <Route path="services" element={<ServicesPage />} />
        <Route path="exchange" element={<ExchangePage />} />
        <Route path="status" element={<StatusPage />} />
        <Route path="status/messages" element={<MessagesPage />} />
        <Route path="budget" element={<BudgetPage />} />
        <Route path="budget/expenses" element={<ExpensesPage />} />
        <Route path="budget/incomes" element={<IncomesPage />} />
        <Route path="budget/settings" element={<Navigate to="/dashboard/settings#budget" replace />} />
        <Route path="budget/summary" element={<Navigate to="/dashboard/budget" replace />} />
        <Route path="budget/health" element={<Navigate to="/dashboard/budget" replace />} />
        <Route path="budget/subscriptions" element={<Navigate to="/dashboard/budget" replace />} />
        <Route
          path="admin/users"
          element={
            <OnlineOnly what="Users">
              <UsersPage />
            </OnlineOnly>
          }
        />
        <Route
          path="admin/backups"
          element={
            <OnlineOnly what="Backups">
              <BackupsPage />
            </OnlineOnly>
          }
        />
        <Route
          path="admin/keys"
          element={
            <OnlineOnly what="API keys">
              <ApiKeysPage />
            </OnlineOnly>
          }
        />
        <Route path="kanban" element={<KanbanBoardsPage />} />
        <Route path="kanban/settings" element={<Navigate to="/dashboard/settings#reminders" replace />} />
        <Route path="reminds-you" element={<RemindsYouPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="kanban/reminders" element={<KanbanRemindersPage />} />
        <Route path="kanban/this-week" element={<KanbanThisWeekPage />} />
        <Route path="kanban/calendar" element={<KanbanCalendarPage />} />
        <Route path="kanban/:boardId" element={<KanbanBoardPage />} />
        <Route
          path="draw"
          element={
            <Suspense fallback={<BoardsSkeleton />}>
              <BoardsPage />
            </Suspense>
          }
        />
        <Route
          path="draw/:boardId"
          element={
            <Suspense fallback={<DrawEditorSkeleton />}>
              <DrawPage />
            </Suspense>
          }
        />
      </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </MotionConfig>
  );
}
