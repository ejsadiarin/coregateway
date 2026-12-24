import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { KanbanRequestError, fetchAlertSettings, saveAlertSettings, sendTestAlert, withAlertDefaults } from "@/lib/kanban";
import { addressOutdated, coreAddress, quietText } from "@/lib/alerts";
import { cn } from "@/lib/utils";
import type { AlertLevel, AlertSettings as Alerts } from "@/types/kanban";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SwitchRow } from "./kanban-settings";

const alertsKey = ["kanban", "alerts"];

const levels: { id: AlertLevel; label: string; hint: string }[] = [
  { id: "silent", label: "Silent", hint: "Nothing on your phone. You'll find it under the bell in Core." },
  { id: "normal", label: "Normal", hint: "An ordinary notification." },
  { id: "high", label: "High", hint: "Vibrates, and shows over what's on your screen." },
  { id: "emergency", label: "Emergency", hint: "Your phone's longest vibration, so you know it's Core without looking." },
];

// AlertSettings is how hard reminders and the daily quest messages get
// attention: each one's level, when quests arrive, quiet hours, and a test to
// feel it. Each change saves as it is made.
export function AlertSettings({ hasTarget }: { hasTarget: boolean }) {
  const queryClient = useQueryClient();
  // A copy kept on this device may be from an older Core: what it lacks
  // takes the defaults until the fresh load comes (coregateway#235).
  const query = useQuery({ queryKey: alertsKey, queryFn: fetchAlertSettings, select: withAlertDefaults });

  const save = useMutation({
    mutationFn: (next: Alerts) => saveAlertSettings({ ...next, core_url: coreAddress(window.location.origin) }),
    // Changes made in quick succession save in order, so the last one wins.
    scope: { id: "alert-settings" },
    onMutate: async (next) => {
      await queryClient.cancelQueries({ queryKey: alertsKey });
      queryClient.setQueryData(alertsKey, next);
    },
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: alertsKey }) <= 1) void queryClient.invalidateQueries({ queryKey: alertsKey });
    },
    mutationKey: alertsKey,
  });

  const test = useMutation({
    mutationFn: async (now: Alerts) => {
      // Each save also tells coreban where a tap should open CORE.
      if (addressOutdated(now.core_url, window.location.origin)) await save.mutateAsync(now);
      await sendTestAlert(now.reminders);
    },
  });

  if (query.isLoading) return <div className="h-11 animate-pulse rounded bg-muted" aria-busy="true" />;
  if (!query.data) {
    return (
      <div>
        <p className="text-sm text-destructive">Couldn't load your alert settings.</p>
        <Button variant="outline" className="mt-2 min-h-11" onClick={() => query.refetch()}>
          Retry
        </Button>
      </div>
    );
  }

  const alerts = query.data;
  const level = levels.find((l) => l.id === alerts.reminders) ?? levels[3];
  const change = (next: Partial<Alerts>) => {
    test.reset();
    save.mutate({ ...alerts, ...next });
  };
  const testError =
    test.error instanceof KanbanRequestError && test.error.detail ? test.error.detail : "Couldn't send the test.";

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <LevelPicker legend="Reminders" name="alert-level" value={alerts.reminders} onChange={(reminders) => change({ reminders })} />
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={!hasTarget || alerts.reminders === "silent" || test.isPending || save.isPending}
            onClick={() => test.mutate(alerts)}
          >
            <BellRing className="h-4 w-4" aria-hidden />
            Send a test
          </Button>
          {test.isSuccess && (
            <p className="text-sm text-muted-foreground" role="status">
              Sent at {level.label}.
            </p>
          )}
          {test.isError && (
            <p className="text-sm text-destructive" role="alert">
              {testError}
            </p>
          )}
          {!hasTarget && <p className="text-sm text-muted-foreground">Set a notification target first.</p>}
        </div>
      </div>

      <div className="grid gap-4">
        <LevelPicker
          legend="Daily quests"
          name="quest-level"
          value={alerts.quests.level}
          onChange={(level) => change({ quests: { ...alerts.quests, level } })}
        />
        <TimePair
          key={`${alerts.quests.morning}-${alerts.quests.evening}`}
          id="quest"
          labels={["Quests arrive", "What's still open"]}
          value={[alerts.quests.morning, alerts.quests.evening]}
          problem={([morning, evening]) => (morning >= evening ? "The evening one must come after the morning one." : null)}
          onChange={([morning, evening]) => change({ quests: { ...alerts.quests, morning, evening } })}
        />
      </div>

      <div className="grid gap-3">
        <SwitchRow
          id="quiet-hours"
          label="Quiet hours"
          on={alerts.quiet_hours.on}
          onToggle={() => change({ quiet_hours: { ...alerts.quiet_hours, on: !alerts.quiet_hours.on } })}
        >
          {quietText(alerts.quiet_hours)}
        </SwitchRow>
        {alerts.quiet_hours.on && (
          <TimePair
            key={`${alerts.quiet_hours.start}-${alerts.quiet_hours.end}`}
            id="quiet"
            labels={["From", "To"]}
            value={[alerts.quiet_hours.start, alerts.quiet_hours.end]}
            problem={([start, end]) => (start === end ? "Quiet hours must start and end at different times." : null)}
            onChange={([start, end]) => change({ quiet_hours: { on: true, start, end } })}
          />
        )}
      </div>

      {save.isError && (
        <p className="text-sm text-destructive" role="alert">
          Couldn't save your alert settings.
        </p>
      )}
    </div>
  );
}

// LevelPicker sets how hard one kind of message alerts its owner.
function LevelPicker({ legend, name, value, onChange }: { legend: string; name: string; value: AlertLevel; onChange: (level: AlertLevel) => void }) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="grid max-w-md grid-cols-4 overflow-hidden rounded-lg border border-border">
        {levels.map((l) => (
          <label
            key={l.id}
            className={cn(
              "flex min-h-11 cursor-pointer items-center justify-center border-l border-border px-1 text-[13px] first:border-l-0 hover:bg-muted/60 sm:text-sm",
              "has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ring",
              l.id === value ? "bg-muted font-semibold text-foreground" : "text-muted-foreground",
            )}
          >
            <input type="radio" name={name} value={l.id} checked={l.id === value} onChange={() => onChange(l.id)} className="sr-only" />
            {l.label}
          </label>
        ))}
      </div>
      <p className="text-sm text-muted-foreground">{levels.find((l) => l.id === value)?.hint}</p>
    </fieldset>
  );
}

type Pair = [string, string];

// TimePair edits two times of day. They are saved on leaving a field, not
// while one is half typed.
function TimePair({
  id,
  labels,
  value,
  problem,
  onChange,
}: {
  id: string;
  labels: Pair;
  value: Pair;
  problem: (times: Pair) => string | null;
  onChange: (times: Pair) => void;
}) {
  const [times, setTimes] = useState<Pair>(value);
  const wrong = times[0] && times[1] ? problem(times) : null;
  const commit = () => {
    if (!times[0] || !times[1] || wrong || (times[0] === value[0] && times[1] === value[1])) return;
    onChange(times);
  };
  return (
    <div>
      <div className="flex gap-4">
        {([0, 1] as const).map((i) => (
          <div key={i} className="grid gap-2">
            <Label htmlFor={`${id}-${i}`}>{labels[i]}</Label>
            <Input
              id={`${id}-${i}`}
              type="time"
              value={times[i]}
              onChange={(e) => setTimes(i === 0 ? [e.target.value, times[1]] : [times[0], e.target.value])}
              onBlur={commit}
              className="min-h-11 w-32 font-mono"
            />
          </div>
        ))}
      </div>
      {wrong && <p className="mt-2 text-sm text-destructive">{wrong}</p>}
    </div>
  );
}
