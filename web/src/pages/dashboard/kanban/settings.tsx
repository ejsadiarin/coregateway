import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { BellOff, BellRing, Smartphone } from "lucide-react";
import { fetchKanbanSettings, saveKanbanSettings, KanbanRequestError } from "@/lib/kanban";
import type { KanbanSettings } from "@/types/kanban";
import { useAuth } from "@/contexts/auth-context";
import { useUserTimezone, userTimezoneKey } from "@/hooks/use-user-timezone";
import { saveUserTimezone, type UserTimezone } from "@/lib/user-timezone";
import { zoneLabel } from "@/lib/kanban-schedule";
import { pushAvailability, registerDevice, rememberPush, thisDevice, turnOffPush, turnOnPush } from "@/lib/web-push";
import { AlertSettings } from "./alert-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const settingsKey = ["kanban", "settings"];

// coreban only accepts topics under this prefix on the homelab ntfy server.
const topicPrefix = "coreban-";

const deviceTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

// Every IANA zone this browser knows, with UTC (which some leave out) first.
// Browsers without Intl.supportedValuesOf offer UTC and this device's zone.
const intl = Intl as typeof Intl & { supportedValuesOf?: (key: "timeZone") => string[] };
const timezones = [
  "UTC",
  ...(intl.supportedValuesOf?.("timeZone") ?? [deviceTimezone]).filter((tz) => tz !== "UTC"),
];

// bareTopicName is the typed name without the prefix, which is shown fixed
// beside the field, so pasting a whole coreban-… topic still works.
const bareTopicName = (input: string) => {
  const typed = input.trim();
  return typed.startsWith(topicPrefix) ? typed.slice(topicPrefix.length) : typed;
};

// previewTopicName is what the help text shows after the prefix: the typed
// name only once coreban would accept it (its normalizeTopic rule: letters,
// digits, - and _, at most 64 characters with the prefix), so a pasted URL
// is never echoed back as a topic to subscribe to.
const previewTopicName = (input: string) => {
  const name = bareTopicName(input);
  return /^[A-Za-z0-9_-]+$/.test(name) && topicPrefix.length + name.length <= 64 ? name : "…";
};

// ReminderSettings is the Reminders section of the Settings page: where
// reminders are pushed (this device, an ntfy topic), and the timezone their
// times are read in.
export function ReminderSettings() {
  const settingsQuery = useQuery({ queryKey: settingsKey, queryFn: fetchKanbanSettings });
  const timezoneQuery = useUserTimezone();
  const loading = settingsQuery.isLoading || timezoneQuery.isLoading;
  const failed = settingsQuery.error || timezoneQuery.error;
  const retry = () => {
    if (settingsQuery.error) settingsQuery.refetch();
    if (timezoneQuery.error) timezoneQuery.refetch();
  };

  return (
    <div>
      {loading && (
        <div className="grid gap-4" aria-busy="true">
          <div className="h-11 animate-pulse rounded bg-muted" />
          <div className="h-11 animate-pulse rounded bg-muted" />
        </div>
      )}

      {failed && (
        <div>
          <p className="text-sm text-destructive">Couldn't load your settings.</p>
          <Button variant="outline" className="mt-2 min-h-11" onClick={retry}>
            Retry
          </Button>
        </div>
      )}

      {/* The form keeps its own state from the first load; saving updates
          the cached settings it reads its status line from. */}
      {settingsQuery.data && timezoneQuery.data && (
        <>
          <SettingsForm saved={settingsQuery.data} savedTimezone={timezoneQuery.data} />
          <div className="mt-8 border-t border-border pt-6">
            <AlertSettings hasTarget={Boolean(settingsQuery.data.ntfy_topic) || settingsQuery.data.push_devices > 0} />
          </div>
        </>
      )}
    </div>
  );
}

// fieldError rewrites a field-named message (coreban's for the topic, the
// gateway's for the timezone) for the form, where the coreban- prefix is
// fixed and the field is labelled "Notification target".
function fieldError(detail: string, field: "ntfy_topic" | "timezone"): string {
  if (!detail.startsWith(field)) return "";
  return field === "ntfy_topic"
    ? detail.replace(/^ntfy_topic/, "The notification target")
    : detail.replace(/^timezone/, "The timezone");
}

// TimezoneSaveError is the gateway refusing the timezone after coreban
// saved the topic, told apart from coreban refusing the topic.
class TimezoneSaveError extends Error {}

function SettingsForm({ saved, savedTimezone }: { saved: KanbanSettings; savedTimezone: UserTimezone }) {
  const queryClient = useQueryClient();
  const { user, isGuest } = useAuth();
  const [topicName, setTopicName] = useState(saved.ntfy_topic?.slice(topicPrefix.length) ?? "");
  const [timezone, setTimezone] = useState(savedTimezone.timezone);
  const [savedNotice, setSavedNotice] = useState(false);

  // The topic is coreban's; the timezone is the gateway's (ADR-0005), saved
  // there after the topic, only when it changed. The shared demo guest
  // keeps UTC: the gateway refuses it a timezone.
  const saveMutation = useMutation({
    mutationFn: async (next: { ntfy_topic: string | null; timezone: string }) => {
      const settings = await saveKanbanSettings({ ntfy_topic: next.ntfy_topic });
      queryClient.setQueryData(settingsKey, settings);
      if (!isGuest && (next.timezone !== savedTimezone.timezone || !savedTimezone.saved)) {
        try {
          const tz = await saveUserTimezone(savedTimezone.user_id, next.timezone);
          queryClient.setQueryData(userTimezoneKey(user?.id), tz);
        } catch (err) {
          throw new TimezoneSaveError(err instanceof Error ? err.message : "");
        }
      }
    },
    onSuccess: () => setSavedNotice(true),
    onMutate: () => setSavedNotice(false),
  });

  const err = saveMutation.error;
  const topicError = err instanceof KanbanRequestError ? fieldError(err.detail, "ntfy_topic") : "";
  // The topic is already saved when the timezone fails, so say so.
  const timezoneError =
    err instanceof TimezoneSaveError
      ? `${fieldError(err.message, "timezone") || "Couldn't save the timezone."} Your notification target was saved.`
      : "";
  const otherError = err && !topicError && !timezoneError ? "Couldn't save your settings." : "";

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (saveMutation.isPending) return;
    const name = bareTopicName(topicName);
    saveMutation.mutate({ ntfy_topic: name ? topicPrefix + name : null, timezone });
  };

  const devices = saved.push_devices ?? 0;
  const deviceText = devices === 1 ? "1 device" : `${devices} devices`;

  return (
    <form onSubmit={handleSubmit} className="grid gap-6">
      {saved.ntfy_topic || devices > 0 ? (
        <p className="flex items-start gap-2 text-sm leading-relaxed text-muted-foreground">
          <BellRing className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <span>
            Reminders go to{" "}
            {saved.ntfy_topic && <span className="font-mono text-foreground">{saved.ntfy_topic}</span>}
            {saved.ntfy_topic && devices > 0 && " and "}
            {devices > 0 && <span className="text-foreground">{deviceText}</span>}.
          </span>
        </p>
      ) : (
        <p className="flex items-start gap-2 rounded-xl border border-border p-4 text-sm leading-relaxed">
          <BellOff className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <span>No notification target yet, so reminders won't be sent. Turn on this device or set an ntfy topic below.</span>
        </p>
      )}

      {!isGuest && <ThisDevice />}

      <div className="grid gap-2">
        <Label htmlFor="kanban-topic">Notification target</Label>
        <div className="flex min-h-11 items-stretch overflow-hidden rounded-md border border-input focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50">
          <span className="flex items-center border-r border-input bg-muted px-3 font-mono text-sm text-muted-foreground" aria-hidden>
            {topicPrefix}
          </span>
          <Input
            id="kanban-topic"
            value={topicName}
            onChange={(e) => setTopicName(e.target.value)}
            aria-describedby="kanban-topic-help"
            aria-invalid={topicError ? true : undefined}
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="min-h-11 rounded-none border-0 font-mono focus-visible:ring-0"
          />
        </div>
        <p id="kanban-topic-help" className="text-xs leading-relaxed text-muted-foreground">
          An ntfy topic name on the homelab's ntfy server, not a URL: letters, digits, - and _. Subscribe to{" "}
          <span className="font-mono">{topicPrefix}{previewTopicName(topicName)}</span> in the ntfy app. Leave empty to
          stop reminders.
        </p>
        {topicError && <p className="text-sm text-destructive">{topicError}</p>}
      </div>

      <div className="grid gap-2">
        <Label htmlFor="kanban-timezone">Timezone</Label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Select value={timezone} onValueChange={setTimezone} disabled={isGuest}>
            <SelectTrigger id="kanban-timezone" className="min-h-11 flex-1" aria-invalid={timezoneError ? true : undefined}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!timezones.includes(timezone) && <SelectItem value={timezone}>{timezone}</SelectItem>}
              {timezones.map((tz) => (
                <SelectItem key={tz} value={tz}>
                  {zoneLabel(tz)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {!isGuest && timezone !== deviceTimezone && (
            <Button type="button" variant="outline" className="min-h-11" onClick={() => setTimezone(deviceTimezone)}>
              Use device
            </Button>
          )}
        </div>
        <p className="text-xs leading-relaxed text-muted-foreground">
          "Daily at 07:00" means 07:00 here, and your budget dates its entries in it too. This device is on{" "}
          {zoneLabel(deviceTimezone)}.{isGuest && " The shared demo account stays on UTC."}
        </p>
        {timezoneError && <p className="text-sm text-destructive">{timezoneError}</p>}
      </div>

      <div className="flex items-center gap-3">
        <Button type="submit" className="min-h-11" disabled={saveMutation.isPending}>
          Save
        </Button>
        {savedNotice && <p className="text-sm text-muted-foreground" role="status">Saved.</p>}
        {otherError && <p className="text-sm text-destructive">{otherError}</p>}
      </div>
    </form>
  );
}

type DeviceState = "loading" | "on" | "off" | "install-first" | "blocked" | "unsupported";

// ThisDevice turns Web Push on or off for this browser, so reminders show
// here as CORE notifications (coreban#56). It renews the device with
// coreban whenever it finds it on, in case coreban forgot it.
function ThisDevice() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [state, setState] = useState<DeviceState>("loading");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      const availability = await pushAvailability();
      if (availability !== "ready") return availability;
      const sub = await thisDevice();
      if (sub && Notification.permission === "granted") {
        await registerDevice(sub).catch(() => {});
        return "on";
      }
      return "off";
    })()
      .then((next) => live && setState(next))
      .catch(() => live && setState("unsupported"));
    return () => {
      live = false;
    };
  }, []);

  const toggle = async () => {
    setBusy(true);
    setError("");
    try {
      if (state === "on") {
        await turnOffPush();
        setState("off");
      } else {
        await turnOnPush();
        rememberPush(user?.id ?? null);
        setState("on");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't change notifications on this device.");
      if (typeof Notification !== "undefined" && Notification.permission === "denied") setState("blocked");
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: settingsKey });
    }
  };

  const help: Record<DeviceState, string> = {
    loading: "",
    on: "Reminders show here as CORE notifications. Tapping one opens its card.",
    off: "Show reminders here as CORE notifications, beside any ntfy topic. Each device you use is turned on separately.",
    "install-first": "On an iPhone or iPad, add CORE to your Home Screen (Share, then Add to Home Screen), open it from there, and turn this on.",
    blocked: "Notifications are blocked for CORE. Allow them in this browser's site settings, then come back here.",
    unsupported: "This browser can't show notifications from CORE.",
  };

  return (
    <div className="grid gap-2">
      <Label>This device</Label>
      <div className="flex flex-wrap items-center gap-3">
        {(state === "on" || state === "off") && (
          <Button type="button" variant={state === "on" ? "outline" : "default"} className="min-h-11" onClick={toggle} disabled={busy}>
            <Smartphone className="h-4 w-4" aria-hidden />
            {state === "on" ? "Stop notifying this device" : "Notify this device"}
          </Button>
        )}
        {state === "loading" && <div className="h-11 w-48 animate-pulse rounded bg-muted" aria-busy="true" />}
      </div>
      {help[state] && <p className="text-xs leading-relaxed text-muted-foreground">{help[state]}</p>}
      {error && <p className="text-sm text-destructive">{error}</p>}
    </div>
  );
}
