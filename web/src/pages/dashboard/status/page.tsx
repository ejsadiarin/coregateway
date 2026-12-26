import { type ReactNode, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Compass } from "@/components/status/compass";
import { Constellation } from "@/components/status/constellation";
import { History } from "@/components/status/history";
import { Weekdays } from "@/components/status/weekdays";
import { MessageList } from "@/components/messages/message-list";
import { Button } from "@/components/ui/button";
import { Odometer } from "@/components/ui/odometer";
import { useMessages } from "@/hooks/use-messages";
import { useQuests, useQuestSummary } from "@/hooks/use-quests";
import { daysShown, percent, totalOf } from "@/lib/quest-history";
import { streakText } from "@/lib/quests";
import { cn } from "@/lib/utils";

// StatusPage is how the owner is doing (coregateway#213, #256): their last 30
// days as a constellation, and under it today, each quest's days, the areas
// of life, the weekdays, and what Core last said.
export default function StatusPage() {
  const { summary, isLoading, failed, retry } = useQuestSummary();
  const { quests } = useQuests();
  const { messages, read } = useMessages();
  // The day being read, in the sky and in the history alike.
  const [picked, setPicked] = useState<string | null>(null);
  const days = useMemo(() => daysShown(summary?.days ?? []), [summary?.days]);

  if (isLoading) return <div className="sky h-88 animate-pulse bg-muted md:h-108" role="status" aria-label="Loading your status" />;
  if (failed || !summary) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
        <h1 className="text-2xl font-semibold tracking-tighter">Status</h1>
        <p className="mt-3 text-muted-foreground">Couldn't load your status.</p>
        <Button variant="outline" className="mt-3 min-h-11" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  }

  const some = days.some((d) => d.scheduled > 0);
  const full = days.filter((d) => d.scheduled > 0 && d.cleared >= d.scheduled).length;
  const today = days.at(-1);
  const left = today ? today.scheduled - today.cleared : 0;
  const total = totalOf(days);
  const going = (quests ?? []).filter((q) => !q.archived_at);
  const longest = [...summary.streaks].sort((a, b) => b.days - a.days).find((s) => s.days > 0);
  return (
    <>
      <Constellation days={days} picked={picked} onPick={setPicked}>
        <h1 className="text-3xl font-semibold leading-none tracking-tighter md:text-4xl">Status</h1>
        <p className="mt-2 max-w-[22ch] text-sm opacity-80 md:max-w-none">{some ? "A star for each day, higher the more you cleared." : "Your first quest puts the first star here."}</p>
      </Constellation>

      {some ? (
        <div className="mx-auto max-w-7xl px-4 pb-10 md:px-6">
          <dl className="grid grid-cols-2 border-b border-border md:grid-cols-4 md:divide-x md:divide-border">
            <Figure
              name="Today"
              note={
                left > 0 ? (
                  <Link to="/dashboard" className="-my-3 inline-flex min-h-11 items-center gap-1 font-medium text-primary hover:underline">
                    {left} left <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                ) : today?.scheduled ? (
                  "All cleared"
                ) : (
                  "Nothing due"
                )
              }
            >
              <Odometer value={today?.cleared ?? 0} format={String} />
              <Unit>/{today?.scheduled ?? 0}</Unit>
            </Figure>
            <Figure name="Last 30 days" note={`${total.cleared} of ${total.scheduled} cleared`}>
              <Odometer value={percent(total)} format={String} />
              <Unit>%</Unit>
            </Figure>
            <Figure name="Full days" note="Every quest cleared">
              <Odometer value={full} format={String} />
            </Figure>
            <Figure name="Longest streak" note={longest?.title ?? "Clear one two days running"}>
              {longest ? streakText(longest.days).split(" ")[0] : 0}
              <Unit> {longest?.days === 1 ? "day" : "days"}</Unit>
            </Figure>
          </dl>

          <div className="mt-4 grid gap-4 md:mt-6 md:grid-cols-2 lg:grid-cols-12 lg:gap-5">
            {going.length > 0 && (
              <Panel title="Each quest" aside={<span className="text-xs text-muted-foreground">Streak</span>} className="md:col-span-2 lg:col-span-8">
                <History quests={going} streaks={summary.streaks} dates={days.map((d) => d.date)} picked={picked ?? today?.date ?? ""} onPick={setPicked} />
              </Panel>
            )}
            <Panel title="Balance" className={going.length > 0 ? "lg:col-span-4" : "lg:col-span-6"}>
              <div className="grid flex-1 place-items-center">
                <Compass areas={summary.areas} />
              </div>
            </Panel>
            <Panel title="By weekday" className={messages.length > 0 ? "lg:order-last lg:col-span-4" : "lg:col-span-6"}>
              <Weekdays days={days} />
            </Panel>
            {messages.length > 0 && <Messages messages={messages} onRead={(id) => void read([id])} className="md:col-span-2 lg:col-span-8" />}
          </div>
        </div>
      ) : (
        <div className="mx-auto max-w-6xl px-4 py-8 md:px-6">
          <p className="max-w-[48ch] text-muted-foreground">Quests live on Home. Add a few there, and each day you clear them shows up here.</p>
          <Button asChild className="mt-4 min-h-11">
            <Link to="/dashboard">Choose your quests</Link>
          </Button>
          {messages.length > 0 && <Messages messages={messages} onRead={(id) => void read([id])} className="mt-8" />}
        </div>
      )}
    </>
  );
}

function Figure({ name, note, children }: { name: string; note: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col py-4 md:px-6 md:py-5 md:first:pl-0">
      <dt className="text-sm text-muted-foreground">{name}</dt>
      <dd className="mt-1 h-8 text-3xl font-semibold leading-none md:h-9 tracking-tighter tabular-nums md:text-4xl">{children}</dd>
      <dd className="mt-2 truncate text-[13px] text-muted-foreground">{note}</dd>
    </div>
  );
}

const Unit = ({ children }: { children: ReactNode }) => <span className="text-lg font-medium tracking-tight text-muted-foreground">{children}</span>;

function Messages({ messages, onRead, className }: { messages: ReturnType<typeof useMessages>["messages"]; onRead: (id: string) => void; className?: string }) {
  return (
    <Panel
      title="Messages"
      className={className}
      aside={
        <Link to="/dashboard/status/messages" className="-my-3 inline-flex min-h-11 items-center text-sm font-medium text-primary hover:underline">
          All messages
        </Link>
      }
    >
      <MessageList messages={messages.slice(0, 3)} onRead={(m) => onRead(m.id)} />
    </Panel>
  );
}

function Panel({ title, aside, className, children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={cn("flex min-w-0 flex-col rounded-2xl border border-border p-4 md:p-5", className)} aria-label={title}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
