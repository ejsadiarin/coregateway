import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

// The board's keyboard and pointer shortcuts, opened with ? or the keyboard
// button in the board's header.
const groups: { title: string; rows: [keys: string[], what: string][] }[] = [
  {
    title: "Board",
    rows: [
      [["C"], "New card"],
      [["/"], "Filter cards"],
      [["Esc"], "Clear the filter, while it has focus"],
      [["?"], "These shortcuts"],
    ],
  },
  {
    title: "Cards",
    rows: [
      [["Alt", "↑"], "Move the focused card up"],
      [["Alt", "↓"], "Move the focused card down"],
      [["Alt", "←"], "Move it to the previous column"],
      [["Alt", "→"], "Move it to the next column"],
      [["Drag"], "Move a card; on touch, press and hold first"],
      [["Space"], "Peek at the focused card; on touch, double tap"],
      [["x"], "Pick the focused card; Shift+click picks too"],
      [["Esc"], "Clear the picked cards"],
    ],
  },
  {
    title: "Card and New card",
    rows: [
      [["Alt", "S"], "Status, or the column in New card"],
      [["Alt", "D"], "Date"],
      [["Alt", "R"], "Reminder"],
      [["Alt", "L"], "Labels"],
      [["Alt", "P"], "Parent"],
      [["Alt", "B"], "What it waits for, and what waits for it"],
      [["Alt", "T"], "Template, in New card"],
      [["Alt", "W"], "Week, on a weekly board"],
    ],
  },
  {
    title: "Calendar",
    rows: [
      [["T"], "Today"],
      [["J"], "Next month or week"],
      [["K"], "Previous month or week"],
      [["M"], "Month"],
      [["W"], "Week"],
    ],
  },
  {
    title: "Editing",
    rows: [
      [["⌘", "Enter"], "Close the card (it saves as you go), or create it in the composer"],
      [["Enter"], "Create from the composer's title"],
      [["Esc"], "Close; what you wrote is kept"],
    ],
  },
];

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            Single keys work while no field has focus; in an open card, its Alt letters then work without Alt. Ctrl stands in for ⌘ off a Mac.
          </DialogDescription>
        </DialogHeader>
        {groups.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h3 className="mb-1 font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{g.title}</h3>
            <dl className="divide-y divide-border rounded-lg border border-border">
              {g.rows.map(([keys, what]) => (
                <div key={what} className="flex items-center justify-between gap-3 px-3 py-2">
                  <dt className="text-[13px]">{what}</dt>
                  <dd className="flex shrink-0 gap-1">
                    {keys.map((k) => (
                      <kbd
                        key={k}
                        className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-border bg-muted/60 px-1.5 font-mono text-[10px] text-muted-foreground"
                      >
                        {k}
                      </kbd>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </DialogContent>
    </Dialog>
  );
}
