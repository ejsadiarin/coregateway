// The sections of the one Settings page, in page order. Each service's own
// settings live in its section; Draw and Services have none to set.
export const SETTINGS_SECTIONS = [
  { id: "home", label: "Home" },
  { id: "kanban", label: "Kanban" },
  { id: "calendars", label: "Calendars" },
  { id: "reminders", label: "Reminders" },
  { id: "budget", label: "Budget" },
  { id: "data", label: "Data" },
  { id: "vault", label: "Vault", admin: true },
  { id: "pages", label: "Pages" },
  { id: "appearance", label: "Appearance" },
] as const;
