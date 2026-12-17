import { useEffect, type ReactNode } from "react";
import { useLocation } from "react-router-dom";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { setWeekStart, useWeekStart } from "@/lib/week-start";
import { THEMES, useTheme } from "@/lib/theme";
import { revealTheme } from "@/lib/theme-reveal";
import { HomeSettings } from "@/components/home/home-settings";
import { ReminderSettings } from "@/pages/dashboard/kanban/settings";
import { KanbanSettings } from "@/pages/dashboard/kanban/kanban-settings";
import { CalendarFeedSettings } from "@/pages/dashboard/kanban/calendar-feeds-settings";
import { BudgetSettings } from "@/pages/dashboard/budget/settings";
import { DataSettings } from "@/pages/dashboard/data-settings";
import { VaultSettings } from "@/pages/dashboard/vault-settings";
import { JournalSettings } from "@/pages/dashboard/journal-settings";
import { PageSettings } from "@/pages/dashboard/page-settings";
import { useAuth } from "@/contexts/auth-context";
import { SETTINGS_SECTIONS } from "@/lib/settings-sections";
import { NeedsConnection } from "@/components/layout/needs-connection";
import { useOnline } from "@/hooks/use-online";


export default function SettingsPage() {
  const { hash } = useLocation();
  // Settings are read and saved on the server: offline only the device's
  // own appearance can change (ADR-0009 decision 7).
  const online = useOnline();
  // The vault is for admins only (coreban#60).
  const { isAdmin } = useAuth();
  const offline = (what: string) => <NeedsConnection what={what} className="flex flex-col items-start gap-3" />;

  // A link to a section (#budget, or an old settings URL redirected here)
  // lands on it once the page has laid out.
  useEffect(() => {
    const id = hash.slice(1);
    if (!id) return;
    const frame = requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    return () => cancelAnimationFrame(frame);
  }, [hash]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 md:px-6">
      <h1 className="text-2xl font-semibold leading-none tracking-tighter md:text-4xl">Settings</h1>
      <nav aria-label="Settings sections" className="mt-4 flex flex-wrap gap-2">
        {SETTINGS_SECTIONS.filter((s) => isAdmin || !("admin" in s)).map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            className={cn(
              "inline-flex min-h-9 items-center rounded-full border border-border px-3.5 text-sm hover:bg-foreground/5",
              hash === `#${s.id}` && "bg-foreground font-semibold text-background hover:bg-foreground",
            )}
          >
            {s.label}
          </a>
        ))}
      </nav>

      <Section id="home" title="Home" blurb="Whose weather Home's sky shows, and its line for the day. Kept on this device.">
        <HomeSettings />
      </Section>
      <Section id="kanban" title="Kanban" blurb="How Kanban opens on this device, and whether the default board shows your calendars.">
        <KanbanSettings />
      </Section>
      <Section
        id="calendars"
        title="Calendars"
        blurb="Google calendars, from any of your accounts, read into Kanban → Calendar by their secret iCal address. Read-only: nothing is changed in Google. Each is read again every 15 minutes."
      >
        {online ? <CalendarFeedSettings /> : offline("Calendars")}
      </Section>
      <Section id="reminders" title="Reminders" blurb="Where reminders and daily quests are pushed, how hard they alert you, and the timezone every service reads your times in.">
        {online ? <ReminderSettings /> : offline("Reminder settings")}
      </Section>
      <Section id="budget" title="Budget" blurb="The fixed category lists, and your tags.">
        {online ? <BudgetSettings /> : offline("Budget settings")}
      </Section>
      <Section id="data" title="Data" blurb="Export your data as one file, and import an export back. Imports keep every record's id, so nothing is doubled.">
        {online ? <DataSettings /> : offline("Export and import")}
      </Section>
      {isAdmin && (
        <Section
          id="vault"
          title="Vault"
          blurb="Your pages as plain Markdown files on the homelab's disk, which Syncthing carries to your other devices: open them in Obsidian or any editor. Only one admin account mirrors at a time."
        >
          {online ? <VaultSettings /> : offline("The vault")}
        </Section>
      )}
      {isAdmin && (
        <Section
          id="journal"
          title="Journal"
          blurb="Your Obsidian journal in Pages, read and written straight in its folder on the homelab. Only one admin account keeps it at a time."
        >
          {online ? <JournalSettings /> : offline("The journal")}
        </Section>
      )}
      <Section id="pages" title="Pages" blurb="How pages are edited on this device.">
        <PageSettings />
      </Section>
      <Section
        id="appearance"
        title="Appearance"
        blurb="The color scheme, and the day weeks start on, on this device."
      >
        <ThemePicker />
        <WeekStartPicker />
      </Section>
    </div>
  );
}

function Section({ id, title, blurb, children }: { id: string; title: string; blurb: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="mt-10 scroll-mt-20 border-t border-border pt-6">
      <h2 id={`${id}-title`} className="text-xl font-semibold tracking-tight">
        {title}
      </h2>
      <p className="mb-6 mt-1 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">{blurb}</p>
      {children}
    </section>
  );
}

// The day weeks start on (coregateway#172): calendars, Budget's weekly
// period and the reminder days follow it. A weekly board's weeks stay
// Monday to Sunday.
function WeekStartPicker() {
  const weekStart = useWeekStart();
  return (
    <div className="mt-8">
      <h3 id="week-start-title" className="text-sm font-medium">
        Week starts on
      </h3>
      <p className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
        For calendars, Budget&apos;s weekly totals and reminder days. Weekly boards keep their Monday-to-Sunday weeks.
      </p>
      <div role="radiogroup" aria-labelledby="week-start-title" className="mt-3 inline-flex rounded-xl border border-border p-1">
        {(
          [
            [0, "Sunday"],
            [1, "Monday"],
          ] as const
        ).map(([day, name]) => (
          <button
            key={day}
            type="button"
            role="radio"
            aria-checked={weekStart === day}
            onClick={() => setWeekStart(day)}
            className={cn(
              "min-h-11 min-w-24 rounded-lg px-4 text-sm transition-colors",
              weekStart === day ? "bg-foreground font-semibold text-background" : "hover:bg-foreground/5",
            )}
          >
            {name}
          </button>
        ))}
      </div>
    </div>
  );
}

function ThemePicker() {
  const [theme] = useTheme();
  return (
    <div role="radiogroup" aria-label="Color scheme" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {THEMES.map((t) => (
        <button
          key={t.id}
          type="button"
          role="radio"
          aria-checked={theme === t.id}
          // The new theme spreads out from the option picked.
          onClick={(e) => revealTheme(t.id, e.currentTarget)}
          className={cn(
            "flex min-h-14 items-center gap-3 rounded-xl border px-3.5 text-left transition-colors hover:bg-foreground/5",
            theme === t.id ? "border-foreground" : "border-border",
          )}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-border" style={{ background: t.swatches[0] }}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: t.swatches[1] }} />
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="text-sm font-medium">{t.label}</span>
            <span className="truncate text-xs text-muted-foreground">{t.blurb}</span>
          </span>
          {theme === t.id && <Check className="ml-auto h-4 w-4 shrink-0" aria-hidden />}
        </button>
      ))}
    </div>
  );
}
