import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { KanbanRequestError, fetchAlertSettings, saveAlertSettings, sendTestAlert } from "@/lib/kanban";
import { coreAddress, quietText } from "@/lib/alerts";
import { cn } from "@/lib/utils";
import type { AlertLevel, AlertSettings as Alerts } from "@/types/kanban";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SwitchRow } from "./kanban-settings";

const alertsKey = ["kanban", "alerts"];

const levels: { id: AlertLevel; label: string; hint: string }[] = [
  { id: "normal", label: "Normal", hint: "An ordinary notification." },
  { id: "high", label: "High", hint: "Vibrates, and shows over what's on your screen." },
  { id: "emergency", label: "Emergency", hint: "Your phone's longest vibration, so you know it's Core without looking." },
];

// AlertSettings is how hard reminders get attention: their level, quiet
// hours, and a test to feel it. Each change saves as it is made.
export function AlertSettings({ hasTarget }: { hasTarget: boolean }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: alertsKey, queryFn: fetchAlertSettings });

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
      // The first save also tells coreban where a tap should open CORE.
      if (!now.core_url && coreAddress(window.location.origin)) await save.mutateAsync(now);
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
  const level = levels.find((l) => l.id === alerts.reminders) ?? levels[2];
  const change = (next: Partial<Alerts>) => {
    test.reset();
    save.mutate({ ...alerts, ...next });
  };
  const testError =
    test.error instanceof KanbanRequestError && test.error.detail ? test.error.detail : "Couldn't send the test.";

  return (
    <div className="grid gap-6">
      <fieldset className="grid gap-2">
        <legend className="mb-2 text-sm font-medium">How reminders alert you</legend>
        <div className="grid max-w-md grid-cols-3 overflow-hidden rounded-lg border border-border">
          {levels.map((l) => (
            <label
              key={l.id}
              className={cn(
                "flex min-h-11 cursor-pointer items-center justify-center border-l border-border px-2 text-sm first:border-l-0 hover:bg-muted/60",
                "has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-ring",
                l.id === alerts.reminders ? "bg-muted font-semibold text-foreground" : "text-muted-foreground",
              )}
            >
              <input
                type="radio"
                name="alert-level"
                value={l.id}
                checked={l.id === alerts.reminders}
                onChange={() => change({ reminders: l.id })}
                className="sr-only"
              />
              {l.label}
            </label>
          ))}
        </div>
        <p className="text-sm text-muted-foreground">{level.hint}</p>
        <div className="mt-1 flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={!hasTarget || test.isPending || save.isPending}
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
      </fieldset>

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
          <QuietWindow
            key={`${alerts.quiet_hours.start}-${alerts.quiet_hours.end}`}
            quiet={alerts.quiet_hours}
            onChange={(start, end) => change({ quiet_hours: { on: true, start, end } })}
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

// QuietWindow edits when quiet hours start and end. A time is saved on
// leaving its field, not while it is half typed.
function QuietWindow({
  quiet,
  onChange,
}: {
  quiet: Alerts["quiet_hours"];
  onChange: (start: string, end: string) => void;
}) {
  const [start, setStart] = useState(quiet.start);
  const [end, setEnd] = useState(quiet.end);
  const same = start === end;
  const commit = () => {
    if (!start || !end || same || (start === quiet.start && end === quiet.end)) return;
    onChange(start, end);
  };
  return (
    <div>
      <div className="flex gap-4">
        <div className="grid gap-2">
          <Label htmlFor="quiet-start">From</Label>
          <Input id="quiet-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} onBlur={commit} className="min-h-11 w-32 font-mono" />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="quiet-end">To</Label>
          <Input id="quiet-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} onBlur={commit} className="min-h-11 w-32 font-mono" />
        </div>
      </div>
      {same && <p className="mt-2 text-sm text-destructive">Quiet hours must start and end at different times.</p>}
    </div>
  );
}
