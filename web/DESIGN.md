# Design System: CORE Gateway Dashboard

> The single source of truth for how `web/` looks and behaves. Read it before touching `src/app.css`, `src/components/`, or `src/pages/dashboard/`.
> **Read:** an operational cockpit for one homelab owner. Calm, dense, keyboard-friendly; architectural restraint with a live status-window edge. Built with Tailwind v4, Radix, and `motion/react`.
> **Dials:** variance 6 · motion 5 · density 8 (structured, functional motion, cockpit-dense).

## 1. Character

Restrained architecture studio meets live status window: a warm espresso canvas, hairline dividers, mono micro-labels, one signal colour. Calm at rest, alive on change. Dense like Cloudflare, crisp like a game HUD, quiet like Linear. Never beige surfaces, serif dashboards, or neon.

Principles, in order:

1. **Content first.** Chrome is thin: a header bar, a toolbar, then the work. Dividers before boxes; a fact that can live in a row doesn't get a card.
2. **One signal.** The brand colour marks what you can act on (primary action, focus, active nav, live dots). Everything else is neutral or a functional status.
3. **Status is a shape, then a colour.** Every state has an icon or glyph that reads without colour, so it survives every theme and colour blindness.
4. **Keyboard and touch are both first-class.** Single-key shortcuts and focus rings on desktop; 44px targets and press-and-hold on phones.
5. **Honest motion.** Motion confirms a change or shows where something went. It never decorates.

Signature moments, at most one per view: HUD corner brackets (`HudCorners`: the entrance portal, service details and the message pop-up only), a drawn sky (§7), the floating terminal card (mono query line, big tabular number, micro spark, progress hairline), and the tracking pill (`● TRACKING X: click empty or Esc to release`).

## 2. Colour

### Tokens and roles

Components use theme tokens only (`bg-background`, `text-muted-foreground`, `border-border`, `bg-primary`, `var(--chart-N)`, `color-mix(in srgb, var(--token) N%, transparent)`). Hardcoded hexes and Tailwind palette colours (`amber-500`, `cyan-*`) are banned outside `src/lib/theme.ts` (drawn skies: `src/lib/sky-colors.ts`), so every surface follows the theme switch.

Ember, the default theme:

| Role | Token | Ember value | Use |
| --- | --- | --- | --- |
| Canvas | `--background` | `#141110` espresso | App background. Never pure black. |
| Raised surface | `--popover` | `#1C1917` | Popovers, menus, cards on a column, side panels. |
| Card veil | `--card` | `rgba(28,25,23,.65)` | Card fill; pair with the inner top highlight, never an outer glow. |
| Ink | `--foreground` | `#EAE3D8` bone | Primary text. |
| Secondary ink | `--muted-foreground` | `#A8A29E` warm ash | Metadata, timestamps, counts, placeholders. |
| Wash | `--muted` | `#292524` | Hover and selected rows (menu items, ghost and outline buttons, selects), column beds, kbd hints. A highlighted row is never filled with `--accent`: its own text and muted text must stay readable on it. |
| Hairline | `--border` | `rgba(231,229,228,.10)` | 1px dividers and borders. Warm neutral, never accent-tinted. |
| Signal | `--primary` | `#E26D4D` terracotta | The one brand accent: primary CTA, focus ring, active nav, live dots. |
| Input wash | `--input` | `rgba(41,37,36,.60)` | Input fill. |

### Functional status

Statuses are functional, never brand. Map them through the chart tokens:

| Meaning | Token | Ember |
| --- | --- | --- |
| Online, success, done | `--chart-2` | emerald `#34D399` |
| Degraded, warning, in progress, carried over | `--chart-4` | amber `#F59E0B` |
| Offline, destructive, overdue | `--destructive` | red `#E5484D` |
| Maintenance, info | `--chart-3` | tan `#D4A373` |
| Unknown, idle, to do | `--muted-foreground` | stone |

Charts use `--chart-1` to `--chart-5` in order. Categorical marks that need a stable colour (a label's dot) hash their name onto those five, so a label keeps its colour everywhere and in every theme.

### Runtime themes

Five client-side themes share one token shape. The switcher lives in the header (palette icon), persists to `localStorage` (`core-theme`), and applies via `data-theme` on `<html>`: CSS does the work, with no re-render. The logic is in `src/lib/theme.ts`. Keep the theme CSS in one file (three small var blocks); split it only if a theme gains real assets.

- **ember** (default): the palette above.
- **abyss**: abyss blue `#0A0E1A`, cyan signal `#00E5CC`, indigo info `#6366F1`.
- **paper**: warm light `#FAFAF9` canvas, `#1C1917` ink, `#C2410C` CTAs. Check every new surface here: it is the only light theme.
- **mono**: off-black `#0E0E0E`, electric lime `#C8FF2E`.
- **valorant**: gunmetal `#0F1923`, tactical red `#FF4655`, off-white nominal states, sharp `--radius: 0.25rem`.

Canvas APIs (particles) read per-theme hexes from `themeMeta()`.

## 3. Typography

- **Sans:** `Space Grotesk`, self-hosted via `@fontsource`, `font-display: swap`. No Google `<link>` in production.
- **Mono:** `JetBrains Mono`, for micro-labels, breadcrumbs, metrics, timestamps, counts, keyboard hints and dates in chips. Every number is `tabular-nums`.
- **Scale:** dense UI text is `text-[13px]` (rows, cards, panel fields); body copy `text-sm`, `leading-relaxed`, `max-w-[65ch]`. Page titles in a header bar are `text-base md:text-lg font-semibold tracking-tight`. Display headings (`text-2xl md:text-4xl`, `tracking-tighter leading-none`) belong to overview pages and heroes, not to working surfaces. Hierarchy is driven by weight, not size.
- **Micro-labels:** mono, `text-[10px]`, uppercase, `tracking-[0.18em]`. Use them for property names, table headers and section eyebrows. At most one eyebrow per three sections; never label every block.
- **Banned:** Inter as the display face; serif anywhere in the app. The only serif is the entrance-portal marketing moment.

## 4. Layout

### Page anatomy

A working page stacks thin full-width bars, each separated by a 1px `border-b border-border`, with padding `px-4 md:px-6`:

1. **Header bar** (`py-1.5`, one row at every width): an identity mark (icon or initial square), the page title (`text-base md:text-lg`, never a display size), its state as small icons, not pills; then view switches, one `⋯` menu for the rarer tools and settings (labels, templates, archive, cadence, shortcuts), and at most one primary CTA, on the right. Labels on these controls show by the header's own width (`@container`), so a narrow header is icons only. No explainer sentence under the title: a tooltip or the empty state says it.
2. **Toolbar** (`py-1.5`), optional: filter input, filter menus, result count, Clear, and the Outbox count pushed right.
3. **Context bars**, optional and one row each: a cycle strip (week switcher, progress, time left), a goal row only when there is a goal, a flag strip. A bar with nothing to say isn't drawn.
4. **The work**: columns, a list, or a table, filling the remaining height.

The app shell already shows the breadcrumb (Dashboard › Kanban › Board), so pages don't repeat a back link or an oversized title.

### Grids and rhythm

- Grid first; no flex percentage math or `calc()` column hacks. Content pages max out at `max-w-[1400px] mx-auto`; working surfaces (boards, lists) run full width.
- Tables are rows on a shared grid template with a mono header row. Below `md`, a row collapses to name and actions with its facts on a second line, each part placed once by `grid-template-areas`, never rendered twice.
- Full height is `min-h-[100dvh]`, never `h-screen` (iOS Safari jumps).
- No three equal cards in a row. The service grid is 1, 2, then 3 columns, with the featured-online service first.
- Telemetry rails: a left micro-label and a right value (`track 05 / conflicts 00 / 57 fps`), for footers and detail meta.
- z-scale only: header 30, sidebar 40, modal and overlay 50, grain 60. No arbitrary `z-[999]`.

## 5. Components

- **Buttons:** flat, `rounded-lg` (8px), giving to 0.97 while pressed (`.press-self`). Primary means signal fill, and there is one per view. Secondary is ghost or outline on the hairline. Toolbar buttons are ghost, `text-xs`, muted until hovered. Labels are one or two words; an icon-only button carries an `aria-label`, and its icon is `aria-hidden`.
- **Inputs:** a form field has its label above (`gap-2`) and its error below; the focus ring is the signal colour. **Inline fields**, meaning a search or filter box, a composer's title and description, or a one-line add row, may instead use a visually hidden label with an icon and a placeholder: the hidden label is still required, and the placeholder never carries information the user needs once they've typed.
- **Surfaces:** cards are `rounded-xl` (12px) or `rounded-lg` (8px) inside a column, with the hairline border and the inner top highlight `shadow-[inset_0_1px_0_rgba(255,255,255,0.04-0.06)]`. No outer neon. `backdrop-blur` is allowed on fixed chrome only (the app header and sidebar), never on anything that scrolls; sticky headers inside a scroller use an opaque `color-mix` of muted into background.
- **Chips and pills:** quiet by default. A label on a Kanban card or row (board, List, This week, Peek) is an outlined pill in its own colour (60% border, 12% fill, `text-[11px]`), since labels are what you scan a board for; an alarm label (urgent, blocker, ASAP… or one set to red) is filled solid `--destructive` with white text, so it reads before anything else on the card. Elsewhere (the Feed, Calendar) a label stays a coloured dot and its name in muted `text-[11px]`; facts (due, carried over, notes) are unboxed mono `text-[11px]`, coloured only when they warn (overdue in `--destructive`). Dates read relative where near ("Today", "Tomorrow", "Fri", "Dec 22 – 24"). Boxed, tinted pills are for things you toggle (label pickers, filters), not for display.
- **Status pills (system health):** `rounded-full` mono uppercase with a dot and a pulse (`● ONLINE`), with one pulse loop per view cluster.
- **Overlays.** Pick by what the user is doing:
  - **Dialog** (centred) for a short decision or a small form.
  - **Composer** (a dialog pinned near the top, borderless fields, chips for properties, a footer with a "Create more" switch) for creating an item.
  - **Card sheet** for an item's detail: a bottom sheet on phones (drag down to close), a card in the middle on wider screens (no grab handle there); as tall as its content, up to most of the screen. It saves as it changes: no Save or Cancel.
  - **Sheets on a wider screen** (`BottomSheet`, coregateway#227): a dialog pinned near the top (`max(1.5rem, 9dvh)`), so it never jumps as its content grows, centred across, `rounded-2xl` with a deep shadow; it grows in from 97% as it fades. Nothing drags: a Close (×, "Close (Esc)") sits in the corner, and a phone's header Cancel steps aside (kept invisible so the title stays centred). With a mouse (`pointer: fine`) its controls come down to pointer sizes (40px buttons and fields, 36px icon buttons, 14px text) and a footer's one full-width action sits at the right; a touch tablet keeps touch sizes. One rule in `app.css`, so every sheet follows it.
  - **A sheet never scrolls itself** (coregateway#232, #233): its content scrolls in an inner area. vaul hangs a block twice the sheet's height below it (to fill the gap when it's dragged up), and a sheet that scrolls itself scrolls into that blank. A motion `drag="y"` sets `touch-action: pan-x` on the whole element, so a sheet that drags by motion starts its drag from its handle strip only (`useDragControls`, `dragListener={false}`).
  - **A page that breaks says so** (coregateway#234): the shell wraps each page in `PageErrorBoundary`, so a page that throws shows "This page stopped" with the error and Reload, under the header and above the bar, instead of a blank screen. Each part of the shell around the page (sidebar, header, bottom bar, command palette, message pop-up) has a quiet `PartErrorBoundary` (coregateway#236): one that throws logs it and drops out, and the page keeps working. One at the root catches the rest (the login, register and share pages).
  - **Quest sheets on a desktop** (lg up, coregateway#229): `wide="desktop"` with their own width. A quest in parts (760px) puts its parts in bordered cards, two across. A speaking game (880px) is two columns: on the left what to talk about, how to play, Last time and the part under way; on the right the parts bar, the clock, the advice and the buttons, so the stage and the controls never share a column. Its end has the result left and the note right; Other games and the notes are two columns, the current game's card outlined in the signal colour. The editor (880px) puts what the quest is left and how it clears (and Archive, Delete) right; a game or Reflect being added has nothing for the right, so it stays one narrow column. On a phone each column wrapper is `display: contents`, so the order and spacing are the phone's own.
  - **Your quests** (coregateway#255): 1080px from lg up, quests left as rows (area tile, name, the week as seven dots, arrows) and ideas right as outlined cards; 680px on a tablet with the ideas two across; one column on a phone, where the week is words only.
  - **Peek** for a glance: a light read-only preview (on phones the same bottom sheet as Budget's, which follows the finger as it's dragged down and never lets the pull refresh the page; a panel by the right edge on wider screens) opened by Space, with Open to go on to the full sheet.
  - **Popover** (`ui/popover`) for one small edit in place: a date, a week's goal.
  - **Sheet** (right, `sm:max-w-lg`) for a secondary list beside the work, such as a Backlog.
- **Menus:** Radix dropdowns with `min-h-11 gap-2 md:min-h-8` items, an icon per item (every item, so labels line up), destructive items last after a separator. Checkbox items for multi-select filters stay open on select.
- **Undo before asking:** deleting an expense or income happens at once, with Undo in its toast; nothing is sent until the toast has gone (`lib/held-deletes`). Use it where the item is one record.
- **Destructive confirms:** where a delete can't be held back like that, use `HoldToConfirm` (hold to delete). Where the delete sits beside the item it removes, as in a detail panel, holding is the confirmation, with no second dialog; style it quiet (ghost, muted) until hovered or held. Where the delete starts from a small icon in a list, a dialog says what's lost and its action is the hold.
- **Loaders:** a skeleton when the shape of what's coming is known (rows, cards, columns), sized to the real thing. A small spinner inside the control for an action in flight. Never a large centred spinner standing in for content; the one exception is the full-page `Initializing...` boot state.
- **Empty states:** composed of an icon, a one-line why, and one CTA. Inside a column or group, a quiet dashed "No cards" slot that doubles as the drop target.
- **Figures:** money and counts that change while you watch use `Odometer`. Static summaries (`3 of 8 done`) are plain tabular text.
- **Progress:** a ring (`ProgressRing`) beside a summary, or a hairline bar split into done (`--chart-2`) and in progress (`--chart-4`) over the hairline. Always say the words too: "3 of 8 done · 38%".
- **Keyboard hints:** `<Kbd>`: mono, `h-5`, hairline, muted, hidden below `md` and `aria-hidden`, so a button's name stays its words.
- **Swipe left on a list row** acts on it (`SwipeLeft`): a reply on a note, a delete on a page. A swipe that deletes only opens the confirmation. It is a shortcut: the same action is always in a menu, held for on a phone, and on a ⋯ button shown on hover and on right-click with a mouse.
- **Toasts:** a neutral raised card (`bg-popover`), the status in its icon's colour only, bottom right on wider screens and above the bottom nav on phones. An action that can be undone says so with an Undo button in its toast, rather than asking first.
- **Money on a phone** (`PhoneMoney`, coregateway#241): no cards above the fold. One figure at 60px, seven bars (`--primary` for the one shown, the rest muted), then hairline rows, each with its category as a `CategoryChip` and its amount in `--chart-2` (in) or `text-expense` (out: `--destructive` softened by the ink, so spending never looks like an error); an expense with no category asks in `--chart-4` and unfolds its choices in the row. Four tiles hold the figures behind it, and the charts wait under one fold.
- **Expenses and Incomes** (`ledger-page.tsx`, coregateway#263): made to be skimmed. Hairline rows, no cards and no chips: the category is its icon in its own colour, and one muted `text-[11px]` line says category, time and `#tags`. The day sits in a column on the left and stays while its entries scroll; the search row and the month's heading stick above it. Rules have a view of their own rather than a strip above the list. Another currency's pesos go under the amount (`InPesos`), with `≈` only while the rate can still move.
- **Sheets on a desktop go across** (`SheetColumns`, coregateway#263): Filters, an entry and a rule are 760–900px with two columns from lg up (what it is on the left, what you can do or its history on the right), so none scrolls for want of width. On a phone they are one column in the same order.
- **Small feedback**: a button gives to 0.97 while pressed (every `Button`, `.press` around a page, every `.bottom-sheet`); rows don't. A Kanban card, row or graph box tints while pressed, so a tap shows at once. A scrolling list fades at its end while there is more (`.fade-end`). Tabs' views come in from the side their tab is on. Titles wrap with `text-balance`.
- **Nudges** (`NudgeBanner`, coregateway#242): one hairline card, `--destructive` border only when money has gone wrong, the rest behind "N more", always dismissible. Never a pop-up. A forecast is always a range with its middle marked, never one bare number.
- **Money's tiles** (`money-tiles.tsx`, coregateway#244): both views open with `Actions`, one row of icon-over-verb buttons with the first in `--primary`. Then groups (an icon and a 16px heading) of tiles, two wide: icon and mono-capital label, one figure, at most one short sentence. A glyph in the top right corner (pencil, plus, chevron) means it can be tapped; no glyph, no tap. A dashed tile adds one.
- **Nav:** the sidebar is 240/64 with a hairline right border: an icon rail below 1280px, full above, unless the user toggles it. A phone has the bottom bar on every page but the full-screen Draw editor, and the page keeps room for it; there is no floating nav. The bar is Home, Draw, Money, **+**, Kanban, Feed and More (coregateway#240): **+** is a 60px circle in `--primary`, dead centre, standing 14px over the bar's top border with a ring of the page's colour, that grows in place into its panel (a page keeps 4.75rem clear at its foot for it); the tray and More keep their hairline boxes. Home's tiles on a phone are `rounded-xl border bg-card` with mono capitals for labels, quests to the rest 7:3; no pills, no filled blobs. What opens out of a tile (`QuestsPanel`, `growPage`) grows from the tile's own box, and a pull down drives the same motion back. Settings ends the list, after Backups, under ACCOUNT, and every account menu (the sidebar foot, the header's person icon) opens it too. The active item gets a signal left tick and a tinted wash, not a glow. The header is sticky, `bg-background/60 backdrop-blur-md`, with a mono breadcrumb and the current page in uppercase ink.

## 6. Work-tracker patterns (Kanban)

The Kanban views follow the conventions of a modern issue tracker, and new work-tracking surfaces should too.

- **Status icons:** To do is an open ring (muted), In progress a half-filled ring (`--chart-4`), Done a filled disc with a check (`--chart-2`). Columns, rows, pickers and crumbs all use the same icon (`StatusIcon`).
- **Columns:** a quiet bed (`bg-muted/25`, no border) about 300px wide. The header holds the status icon, name, count, `+`, and a `…` menu. The drop indicator is a 2px signal line.
- **Cards:** a raised surface with the title in `text-[13px] font-medium`, line-clamped at three lines, then one row of chips (due, carried over, notes, labels). The card's accessible name spells out what the chips show.
- **Views:** Board, List, Graph and Calendar. List is the default on phones; wider screens default to Board. A view the user picks is kept. From `md` up they are a segmented control in the header; a phone has them in the Display menu.
- **Display menu:** everything about how a view is shown, behind one icon by the filter: the view (phones), what the list is grouped by, Show subtasks, and in the Graph the cards with no link. New view options go here, not in the toolbar.
- **List view rows:** grouped by Status (the board's columns) or by Date (Overdue, Today, Tomorrow, each day of the coming week, the months after, No date, Done earlier), a per-device choice. A group's sticky header folds it and has a `+` that starts a card there. The status icon is its own button: a tap opens a menu of columns. Then the title, and what the row says about the card **right under it**: from `md` up the date first, then the labels as outlined pills, then the marks (blocked, subtasks, parent, carried over), never pushed to the far edge. On a phone a label is a dot and its name, and the date alone sits at the right edge. Under its own day a row says only its time. Grouped by Status, rows drag between and within groups just as cards do on the board.
- **Graph view:** cards as boxes in rows by date, earliest at the top; the dates stand in a column on the left from 720px, else each heads its row. Arrows run from a card to the ones waiting for it, each leaving and arriving at its own place on the card and with its own track beside the lanes, so none share a line; they pass behind the date headings. Muted by default, `--destructive` when a card is due before its open blocker, dashed once the blocker is done. Pointing at a card lights its chain in the signal colour and dims the rest.
- **Picking cards:** Shift+click or `x` picks a card (tinted with the signal colour); a floating bar then moves the picked cards to a column at once, and Esc clears it. Space peeks. A tap always opens the card at once: nothing waits to see whether a second tap follows.
- **Undo:** a move to another column and a bulk move each show a toast with Undo, which puts the cards back where they were.
- **Filter:** words (all of them, in the title or description) and labels (any of them). The toolbar shows "N of M cards" and a Clear button; Escape in the filter box clears it all. Moves made while filtered land among all the cards, not just the visible ones.
- **Reminder sheet** (Feed and Reminders page, new and edit): built like the Budget sheet. Cancel and the title with a bell (`--chart-4`) that rings as it opens and when saved; the message large; a live card in the reminder colour that reads it back as it will ring ("Tomorrow 9:00 AM · in 14 h", "Weekdays 7:00 AM"), each part rolling to its new value; Repeat as a segmented control; then taps, not fields, for when: In 1 hour, Tonight, Tomorrow, Next week or a date and time for a one-off; round day toggles (with Weekdays / Weekends) for weekly; a −/+ stepper for every N days; quick times for a repeat. Save names the moment and turns into a check before the sheet goes.
- **Focus outline on a row:** round the whole row, status included, never tight to its title. A card that gets the focus back after a tap shows none (`data-quiet`); any key brings it back.
- **Card window:** a plain pop-up (`card-sheet.tsx`; New card and a phone's calendar event use it too). On a phone it floats in the middle, 16px from the sides and at most 80% of the height, so there is always room around it to tap it away; ✕ and a swipe down (`use-swipe-down.ts`) do the same. From `sm` up it is pinned near the top. It isn't Radix's `modal`, which restyles the whole page twice per card to lock it: the dimmed layer covers the page, and takes a finger that slips as a tap. It pops in from 94% (260ms, a slight overshoot) and fades out in 150ms, `scale` and `opacity` only; pulled down, it leaves downwards. On its way out it takes no touches: people open one card after another, and a leaving window must never take or delay the next tap.
- **Detail sheet:** the title, then the description (rendered as the Feed and Peek render it, links and emails underlined; past about ten lines it folds behind Show more, the sheet scrolling rather than a box of its own. A tap writes in it with the live Markdown editor Pages use, which keeps it rendered as it's typed; ✓, Ctrl+Enter or leaving it saves, ✗ puts back what was there), then subtasks and dependencies. Its properties (column, week, date, reminders, labels, parent, dependencies) are one button each, an icon and a value: chips under the title on a phone, where one not set is only its dashed icon, and quiet rows in a column of their own on the right from `md` up. Every one opens the same kind of picker, anchored to it and worked by arrows and Enter. What is done rarely (move to a board, archive, delete) is behind one ⋯; there is no footer. Adding a reminder to a card with a date is one tap with Undo, never a form. A reminder that won't be sent has a crossed-out bell. Every change saves on its own: a field when you leave it, the date when its picker closes, the rest at once; the header says "Saving…" or "Saved". ⌘/Ctrl+Enter closes.
- **Composer:** title (Enter creates), an optional description, then the same property chips and pickers as an open card; a picker opened by its key gives the focus back to the title. "Create more" keeps it open and confirms each card in a status line. Closed without creating, what was typed comes back the next time, with Clear draft. A card made out of view gets a toast with Open. If the card is made but its details fail, the composer says so instead of offering a Create that would duplicate it. The Feed opens the same composer with the board as its first chip: the default board, else the last one used there, else the first.
- **Default board:** a star. In a board's header it's a toggle pill; in the boards list the default carries a small "Default" badge, and the row's actions set or clear it.
- **Cycles (weekly boards):** one row: the week switcher (the week's days, "Nov 30 – Dec 6", over one mono line "W49 · 3/15 · 4 days left"; stepping slides the new week in from its side), a small "This week" pill on the current week (it pops in, never loops), and Goal, Backlog and Review as icons on the right (labelled on wide screens). The week's progress is the strip's bottom edge, a hairline split into done and doing. The goal is set in a popover; once set it shows as one quiet row under the strip. A week is named the same way everywhere: "W51 · Dec 14 – 20", the ISO week number. Past weeks are read-only and say so.
- **Calendar:** the month shows each day's titles as bars, in whole weeks with the neighbouring months' days dimmed; tapping one of those shows its day and stays on the month. Today is a filled disc. One-off reminders show on their day in the reminder colour (`--chart-4`); repeating ones only in the chosen day's list, so a daily one doesn't fill every cell. On wide screens (`xl`) a tray on the right lists Overdue (bring one, or all, to today) and No date (drag one onto a day to date it). Keys: `t` today, `j`/`k` or arrows next and previous, `m` month, `w` week. A phone swipes between pages; its Week is a list of days.
- **Two kinds of frameless editor** (`MarkdownEditor`, coregateway#264): `variant="page"` for a page or journal entry has room under the text to tap and write on, and / to attach; `variant="plain"` is only as tall as its text, for a box that draws its own frame. The Feed's box is `plain`: one line at rest, two rows while writing, scrolling past 160px. A tap on any empty part of it writes.
- **Properties fold into one line** (coregateway#299): a page or journal entry opens with only a quiet mono line under its title (date · time · saved), its tags after it as plain muted `#Tag` words. One ghost icon button at the far right shows and hides the box that edits them; it is closed on every open. Never show the box by itself.
- **Feed bubbles:** a plain note is a plain bubble; a linked note has a 3px left edge and icon in its kind's colour: card `--primary`, reminder `--chart-4`, expense `--chart-5`, income `--chart-2`. The composer's quick actions are small chips in the same colours, and on a desktop `/card`, `/remind`, `/budget` and `/fx` do the same from the note box.
- **Shortcuts:** `C` new item, `/` filter, `?` the shortcut sheet, Alt+arrows to move a focused card, Space to peek, `x` to pick, Alt and a letter for a card's properties. Single keys never fire while a field, menu or dialog has focus. Every shortcut also has a visible control.

## 7. Motion

Use the `motion/react` engine, in isolated leaf components. No `window` scroll listeners: use `useScroll`, `IntersectionObserver` or `whileInView`.

- **Defaults:** `0.2-0.3s` easeOut for content fades. A spring (`stiffness 100, damping 20`) only for modals, drawers and popovers. Enter from `opacity 0, y 6`, never a heavy drop of `y 20` or more on dense lists.
- **In and out:** what opens eases out, what closes eases in and is quicker. Menus, selects and popovers 150ms in and 100ms out, growing from their trigger; tooltips 100 and 75; dialogs 200 and 150; side sheets 300 and 200. On its way out a layer takes no touches (`pointer-events: none`), so it never takes the next tap. Always name the easing: with only a duration, `motion` uses ease-in-out, which starts late. A `delay` in `transition` also holds up `whileTap` and `whileHover`, so what cascades in gets its press from CSS (`active:`).
- **Stagger:** `staggerDelay(i)` (`src/lib/motion.ts`): about 0.06s steps, capped at five items.
- **Drag:** the dragged card follows the pointer as a raised copy (tilted slightly on the board, flat as a row in the List view); the original fades to 40%. There is no drop animation, because the optimistic move already shows the card where it went.
- **Moves by key, menu or bulk bar:** the card glides to its new column (a shared layout), and the cards around it close up or make room by sliding. A pointer drop never glides.
- **Phone board:** columns snap one at a time as you swipe (`snap-x snap-mandatory`, `snap-always`), each about 85% of the width so the next column's edge stays in view.
- **Perpetual loops:** live dots and the beacon pulse only. Animate `transform` and `opacity` only, never width, height, top or left.
- **The message pop-up** (`components/messages/message-pop-up.tsx`): the status window. It opens as a line that parts (380ms: the panel stretches, the corner brackets ride its edges and the words fade in after, transform and opacity only) and leaves in 160ms, framed by the corner brackets, with a soft signal-coloured shadow. One at a time, one or two actions, and it waits while someone is typing or another window is open. A message tapped on Status opens in the same window over the page, with when it came, "Got it" and, if it has a card, "Open card"; a row never navigates by itself.
- **Sound:** WebAudio ticks on select, confirm and error. Off by default and opt-in in Settings; `prefers-reduced-motion` turns them off. Under 30ms, with no external assets.
- **Reduced motion:** honour `prefers-reduced-motion: reduce` everywhere: no cascade, fade or move.
- **Targets:** LCP under 2.5s, INP under 200ms, CLS under 0.1, transforms at 60fps.

### Drawn skies

Home has one, the sky as it is now (`components/home/sky-scene.tsx`), and Status has one, the last 30 days as a constellation. They are illustrations, not surfaces:

- Its light is its own, the same in all five themes: colours come from `src/lib/sky-colors.ts`, which nothing else may use. Words on it use `SKY_TEXT` and reach 4.5:1 on the sky behind them.
- It runs edge to edge under the header, with no border, radius or card.
- It is SVG moved by CSS (`.sky-*` in `app.css`), `transform` and `opacity` only. Loops may run here, out of step with each other, because a sky that holds still is a picture. They pause while it is off screen (`data-still`) or behind the Status window, go on behind a sheet, and none run with reduced motion.
- What it shows is data, and the page says the same in words: a star's height is the share of quests cleared, read by tap or arrow key; Home's lit windows are today's count, beside *Daily quests*.
- **The sky answers a tap** (coregateway#246, #248). Things drawn on it move by themselves (`data-touch`, `sky-play.tsx`), and open sky or ground gives something that belongs to the hour, the weather or the holiday (`sky-effects.ts`), on the one canvas a drawn sky may have. It is play: it says nothing, saves nothing and opens nothing, but for the sun and moon. Its effects are short, fade over the land where the words are, never flash more than once in 0.8 s, take their colours from `sky-colors.ts`, and ask for no frames at rest. Holidays are the one thing on Home's sky that isn't true of it, and they stay behind it (coregateway#251): what falls by itself is small, sparse and faint, and the lights along the top are dim. Only a tap is bright.

- Home's sky is put together from the minute (its colours and the sun's place follow the clock; the sun's one transition is the glide to where it should be after the phone wakes), the weather, and the scene this opening of Home was dealt: one of 36 scenes, of another kind than the last (`src/lib/sky.ts`, `sky-visit.ts`). It holds while Home stays open. The near land stays dark at every hour, because the greeting stands on it. A greeting fits two lines at 360px and never reaches the five lights. The weather line is text. With a city, the day line (`components/home/day-line.tsx`) continues the near land under the sky: by day sunrise on the left and sunset on the right (each with its lucide icon, rise in dawn, set in the star line's blue), the sun a glowing disc on the arc; by night the arc dips under a faint horizon from the last sunset to the next sunrise and the moon rides it in its phase (coregateway#226). The moon faces and reddens as it does from the city (`moonShown`, `moonColour`, coregateway#301), the same in every drawing of it on Home. An eclipse (coregateway#302) is drawn on the sun or moon as it is from the city (`eclipsed.tsx`), the sky darkening only near totality. Its note is one small pill at the top left of the sky, on the near land's colour, there only while it lasts, and taps go through it. A meteor shower (coregateway#303) has the same pill on its best night, and one to three slow shooting stars; never two pills. The part travelled is revealed by a clip, not a dash, since a dash breaks up on the stretched, non-scaling stroke. Below 760px of sky it keeps to `max-w-2xl`. From 760px (`WIDE`, `sky-land.ts`) it runs edge to edge in one 80px row: each end's icon, name and time at the edges, a dot for every hour with 12, 3, 6 and 9 named (and their forecast temperature while still to come), and the caption moving along under the sun or moon, the hours it would cover giving way. The sun and moon in the sky cross the same stretch (`RAIL`), so each stands right above its mark. The row has no hover fill: it is ground, not a control's surface, and the pointer says it opens. It says the same in words for screen readers. The day line is one button that opens Today's sky (with no city there is no day line, so the weather line is the button, and only then has its pin). In the sky only the sun and moon open anything, the same sheet: the one tapped flies to where the sheet draws it in 760ms, turning to the sheet's colour on the way, and its drawing there waits unseen until it lands (`orb-flight.tsx`); with reduced motion the sheet just opens. The day line stays the way in by keyboard. Today's sky is a bottom sheet (coregateway#254) that is drawn rather than listed. All of it is in the theme's own colours, never the sky colours, but for a low or hazy moon's red and amber and an eclipse, which are true of it: *Now* and the moon sit on small skies tinted with `--primary` (`.today-sky` in `app.css`; the moon and clouds are `--foreground`, or the paper itself in Warm Paper, where ink would turn a full moon into a new one). The temperature is a 2px `--primary` curve through the forecast values and never past them (`lib/curve.ts`), the chance of rain `--chart-3` bars on a floor of its own, never a second axis; one hour is read at a time, in a pill over its point, and only the high and the low are otherwise named. The sun and its golden hours, in bold, are `--primary` too, and the moon's next rise or set has its icon in it. The hours are also a list for screen readers. Each size has its own layout: a phone one column; a tablet (md) 720px, now beside the moon, over the hours and then the sun; a desktop (lg) up to 1160px, now over the moon in the narrow column and the hours over the sun in the wide one, as tall as the screen allows with the drawings growing into it (`useSize`); choosing a city keeps the narrow sheet. `BottomSheet`'s `wide="desktop"` widens a sheet from lg up without the full form's phone height.
- **Three kinds of scene, dealt at random**: the wilds, the villages and the stories. Variety is the point, so add scenes and don't take any out. A village is busy (a road, trains, boats, animals, two things in the air) in the plain light of the hour, its near land dark.
- **A story is about one man, and he is the owner** (`story-*.tsx`): short black hair, light skin, the same face in every scene, so it feels like being there. The rooms are close-ups; outdoors he is smaller. Friends, a cook, a cat, a dog or a robot may be there too, everyone about their own business, doing one small thing over and over (writing, typing, pouring, breathing, blinking), never looking for attention. Flat shapes in two tones each, no outlines, large heads, dots for eyes, plain clothes. Clothes and pets come from the seed. Rain and its light are a mood to keep, never something to tidy away. The hour, the weather, and the sun or moon must still be there: a room is a window as wide as the sky with the furniture in front, and its things stay under the sun's path. A lamp lights a room at night. The five lights belong to the scene. From 760px everything of note is right of the greeting; under that, above it.
- **Each wild is a picture of its own** (coregateway#285, `sky-land.ts`, `sky-lands.tsx`): its own composition and its own colours (`tonesOf`: far, mid, near and the air at the horizon, dimmed by the hour), so no two openings look alike. Keep it calm: three to five large shapes, one landmark, at most one thing passing, no traffic and no animals. Five lights count quests in every land, in a form that suits it (houses, boats, tents, balloons), so other lit windows stay small and dim. From 760px of sky they start past the greeting, and the dark ground under the words covers only the left; under that they stand above the greeting, and the ground darkens all across. The sun and moon stay in sight: far land keeps below them by day.
- **Status's sky is a star chart** (coregateway#256, `components/status/chart-sky.tsx`): behind the owner's constellation stand faint rings about the pole, the Milky Way, two real constellations of the season (dotted, named on a wide screen), tonight's moon, and a dark ridge with pines and one stargazer, which holds the caption. All of it is fainter than the owner's stars, bar the moon, and only the field twinkles.
- Things move as they do in life: birds flap and glide and never fly backwards, clouds cross and come round, a boat turns before it sails back, smoke rises only from lit houses. Give repeated things their own delay and beat, so they never move as one.
- Nothing flashes more than once in 15 seconds.
- One per page.

## 8. Mobile, PWA, offline

- **Install:** via `public/manifest.webmanifest` and `public/sw.js` (an offline shell, network-only `/api`, registered in production only). `theme-color` follows the theme in `applyTheme()`. The viewport uses `viewport-fit=cover`, and the bottom nav pads by `env(safe-area-inset-bottom)`.
- **Below 768px:** single column. The sidebar hides and the bottom nav takes over. Touch targets are 44px (`h-11`), stepping down to dense sizes at `md` (`h-11 md:h-8`). Toolbar buttons may go icon-only on phones, with an `aria-label`. Header bars wrap: the title gets its own row and the actions sit below it.
- **Wide content:** horizontally scrolling content (board columns) snaps per column on phones. Nothing else scrolls sideways.
- **Offline:** pages show their last-seen data from React Query's cache, kept in IndexedDB per account (`src/lib/last-seen.ts`). A mono `● OFFLINE · LAST-SEEN DATA ON THIS DEVICE` strip sits under the header, and whatever only works online shows `NeedsConnection`. Writes go through the Outbox (ADR-0009): they show at once, and a waiting count with Retry and Discard sits in the toolbar.
- **Performance:** entrance particles drop to 16 under 768px.

## 9. Accessibility

- Every control has a name. Icon-only buttons carry an `aria-label`, and their decorative icons are `aria-hidden`.
- Every state shown by colour also shows as a shape or as words (status icons, "overdue" in names, "N of M" with every progress ring).
- Focus is visible: a signal ring on `focus-visible`.
- Dialogs and panels have a title, which may be visually hidden, and a description.
- Drag and drop always has a keyboard path (Alt+arrows) with screen-reader announcements.
- Contrast is at least AA in every theme, the light paper theme included. Checked pairs: ink and muted ink on the canvas, and on the wash over the canvas, card and popover (4.5:1; the wash itself visibly apart from them); each button colour against its own ink (`primary`, `secondary`, `accent`, `destructive` with their `-foreground`, 4.5:1); `destructive`, `--chart-1..5` and the label hues on the canvas (3:1). On Paper, pastel palette text (`text-emerald-300` and kin, written for the dark canvases) reads at the same hue's 700 (app.css).

## 10. Banned

- Emoji in the UI. Inter as the display face. Pure `#000` or `#FFF`.
- `glow-text` and `glow-box` neon outer shadows; gradient banner washes (`from-primary/10 via-accent/10 …`); purple-blue AI gradients; teal or cyan in the warm themes.
- Shimmer sweeps on card hover, scan lines and particle fields inside the dashboard (a drawn sky's stars and what a tap or a holiday sets off in it are the one exception, §7), custom cursors.
- Centred app heroes, "Scroll to explore", three equal cards in a row, an eyebrow on every section.
- `h-screen`; animating width, height, top or left; `backdrop-blur` on anything that scrolls.
- More than one primary CTA in a view; duplicate CTA intents.
- Mixed radii: 8px for interactive elements, 12px for cards, full for pills and statuses.
- Hardcoded colours outside `theme.ts` and, for drawn skies, `sky-colors.ts`.
- Fake precision (`99.99%`) unless it comes from the API; placeholder photos.
- AI copy clichés ("Seamless", "Unleash", "Next-gen"). Labels stay terminal-plain: `SYSTEM VITALS`, `AUTHENTICATION REQUIRED`.
