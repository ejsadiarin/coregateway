import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Constellation } from "@/components/status/constellation";
import { MessageList } from "@/components/messages/message-list";
import { Button } from "@/components/ui/button";
import { FillBar } from "@/components/ui/fill-bar";
import { Odometer } from "@/components/ui/odometer";
import { useMessages } from "@/hooks/use-messages";
import { useQuestSummary } from "@/hooks/use-quests";
import { starsOf } from "@/lib/constellation";
import { areaLabel, streakText } from "@/lib/quests";

// StatusPage is how the owner is doing (coregateway#213): their last 30 days
// as a constellation, each area of life, streaks, and what Core last said.
export default function StatusPage() {
  const { summary, isLoading, failed, retry } = useQuestSummary();
  const { messages, read } = useMessages();

  if (isLoading) return <div className="sky h-80 animate-pulse bg-muted md:h-96" role="status" aria-label="Loading your status" />;
  if (failed || !summary) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-6 md:px-6">
        <h1 className="text-2xl font-semibold tracking-tighter">Status</h1>
        <p className="mt-3 text-muted-foreground">Couldn't load your status.</p>
        <Button variant="outline" className="mt-3 min-h-11" onClick={retry}>
          Retry
        </Button>
      </div>
    );
  }

  const stars = starsOf(summary.days);
  const full = stars.filter((s) => s.share >= 1).length;
  const fullDays = `${full} full ${full === 1 ? "day" : "days"} in the last 30`;
  const today = summary.days.at(-1);
  const streaks = summary.streaks.filter((s) => s.days > 0);
  return (
    <>
      <Constellation days={summary.days}>
        <h1 className="text-3xl font-semibold leading-none tracking-tighter md:text-4xl">Status</h1>
        <p className="mt-2 text-sm opacity-80">
          {stars.length === 0
            ? "Your first quest puts the first star here."
            : today && today.scheduled > 0
              ? `${today.cleared} of ${today.scheduled} cleared today. ${fullDays}.`
              : `${fullDays}.`}
        </p>
      </Constellation>

      <div className="mx-auto max-w-4xl divide-y divide-border px-4 md:px-6">
        {summary.areas.length > 0 && (
          <Section title="Last 30 days">
            <ul className="grid gap-5 pt-1 sm:grid-cols-2 sm:gap-x-12">
              {summary.areas.map((a) => {
                const share = a.scheduled ? a.cleared / a.scheduled : 0;
                return (
                  <li key={a.area}>
                    <p className="flex items-baseline justify-between gap-3">
                      <span className="font-medium">{areaLabel(a.area)}</span>
                      <span className="font-mono text-2xl font-semibold tabular-nums tracking-tight">
                        <Odometer value={Math.round(share * 100)} format={String} />
                        <span className="text-sm text-muted-foreground">%</span>
                      </span>
                    </p>
                    <div className="mt-2 h-1 overflow-hidden rounded-full bg-muted">
                      <FillBar share={share} className={share >= 1 ? "bg-[var(--chart-2)]" : "bg-primary"} />
                    </div>
                    <p className="mt-1.5 text-[13px] text-muted-foreground">
                      {a.cleared} of {a.scheduled} cleared
                    </p>
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        {stars.length === 0 && (
          <div className="py-8">
            <p className="max-w-[48ch] text-muted-foreground">Quests live on Home. Add a few there, and each day you clear them shows up here.</p>
            <Button asChild className="mt-4 min-h-11">
              <Link to="/dashboard">Choose your quests</Link>
            </Button>
          </div>
        )}

        {streaks.length > 0 && (
          <Section title="Streaks">
            <ul className="divide-y divide-border">
              {streaks.map((s) => (
                <li key={s.id} className="flex min-h-12 items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate">{s.title}</span>
                  <span className="shrink-0 font-mono text-sm tabular-nums text-muted-foreground">{streakText(s.days)}</span>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {messages.length > 0 && (
          <Section
            title="Messages"
            aside={
              <Link to="/dashboard/status/messages" className="-mr-2 inline-flex min-h-11 items-center px-2 text-sm font-medium text-primary">
                All messages
              </Link>
            }
          >
            <MessageList messages={messages.slice(0, 3)} onOpen={(m) => void read([m.id])} />
          </Section>
        )}
      </div>
    </>
  );
}

function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="py-6" aria-label={title}>
      <div className="flex min-h-11 items-center justify-between gap-3">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}
