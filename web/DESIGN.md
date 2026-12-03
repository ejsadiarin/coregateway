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

Signature moments, at most one per view: HUD corner brackets (entrance portal and service-detail modal only), the floating terminal card (mono query line, big tabular number, micro spark, progress hairline), and the tracking pill (`● TRACKING X: click empty or Esc to release`).

## 2. Colour

### Tokens and roles

Components use theme tokens only (`bg-background`, `text-muted-foreground`, `border-border`, `bg-primary`, `var(--chart-N)`, `color-mix(in srgb, var(--token) N%, transparent)`). Hardcoded hexes and Tailwind palette colours (`amber-500`, `cyan-*`) are banned outside `src/lib/theme.ts`, so every surface follows the theme switch.

Ember, the default theme:

| Role | Token | Ember value | Use |
| --- | --- | --- | --- |
| Canvas | `--background` | `#141110` espresso | App background. Never pure black. |
| Raised surface | `--popover` | `#1C1917` | Popovers, menus, cards on a column, side panels. |
| Card veil | `--card` | `rgba(28,25,23,.65)` | Card fill; pair with the inner top highlight, never an outer glow. |
| Ink | `--foreground` | `#EAE3D8` bone | Primary text. |
| Secondary ink | `--muted-foreground` | `#A8A29E` warm ash | Metadata, timestamps, counts, placeholders. |
| Wash | `--muted` | `#292524` | Hover and selected rows, column beds, kbd hints. |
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

1. **Header bar** (`py-2`): an identity mark (icon or initial square), the page title, its state chips; then view switches, secondary actions as ghost icon+label buttons, and at most one primary CTA, on the right.
2. **Toolbar** (`py-1.5`), optional: filter input, filter menus, result count, Clear, and the Outbox count pushed right.
3. **Context bars**, optional: a cycle strip (week switcher, progress, time left), a goal row, a flag strip.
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

- **Buttons:** flat, `rounded-lg` (8px), with an active state of `scale-[0.98]` and `-translate-y-px`. Primary means signal fill, and there is one per view. Secondary is ghost or outline on the hairline. Toolbar buttons are ghost, `text-xs`, muted until hovered. Labels are one or two words; an icon-only button carries an `aria-label`, and its icon is `aria-hidden`.
- **Inputs:** a form field has its label above (`gap-2`) and its error below; the focus ring is the signal colour. **Inline fields**, meaning a search or filter box, a composer's title and description, or a one-line add row, may instead use a visually hidden label with an icon and a placeholder: the hidden label is still required, and the placeholder never carries information the user needs once they've typed.
- **Surfaces:** cards are `rounded-xl` (12px) or `rounded-lg` (8px) inside a column, with the hairline border and the inner top highlight `shadow-[inset_0_1px_0_rgba(255,255,255,0.04-0.06)]`. No outer neon. `backdrop-blur` is allowed on fixed chrome only (the app header and sidebar), never on anything that scrolls; sticky headers inside a scroller use an opaque `color-mix` of muted into background.
- **Chips and pills:** `h-5`, `rounded-full` for categories (labels, cadence), `rounded-md` for facts (due, carried over, notes); `text-[10px]-[11px]`, hairline border, an icon or a coloured dot. A chip tinted by status uses its token at about 40% for the border, with the token as the text colour.
- **Status pills (system health):** `rounded-full` mono uppercase with a dot and a pulse (`● ONLINE`), with one pulse loop per view cluster.
- **Overlays.** Pick by what the user is doing:
  - **Dialog** (centred) for a short decision or a small form.
  - **Composer** (a dialog pinned near the top, borderless fields, chips for properties, a footer with a "Create more" switch) for creating an item.
  - **Side panel** (right sheet, `sm:max-w-3xl`) for an item's detail: content on the left, a properties column on the right, sticky footer actions.
  - **Sheet** (right, `sm:max-w-lg`) for a secondary list beside the work, such as a Backlog.
- **Menus:** Radix dropdowns with `min-h-11 gap-2 md:min-h-8` items, an icon per item (every item, so labels line up), destructive items last after a separator. Checkbox items for multi-select filters stay open on select.
- **Destructive confirms:** use `HoldToConfirm` (hold to delete). Where the delete sits beside the item it removes, as in a detail panel, holding is the confirmation, with no second dialog; style it quiet (ghost, muted) until hovered or held. Where the delete starts from a small icon in a list, a dialog says what's lost and its action is the hold.
- **Loaders:** a skeleton when the shape of what's coming is known (rows, cards, columns), sized to the real thing. A small spinner inside the control for an action in flight. Never a large centred spinner standing in for content; the one exception is the full-page `Initializing...` boot state.
- **Empty states:** composed of an icon, a one-line why, and one CTA. Inside a column or group, a quiet dashed "No cards" slot that doubles as the drop target.
- **Figures:** money and counts that change while you watch use `Odometer`. Static summaries (`3 of 8 done`) are plain tabular text.
- **Progress:** a ring (`ProgressRing`) beside a summary, or a hairline bar split into done (`--chart-2`) and in progress (`--chart-4`) over the hairline. Always say the words too: "3 of 8 done · 38%".
- **Keyboard hints:** `<Kbd>`: mono, `h-5`, hairline, muted, hidden below `md` and `aria-hidden`, so a button's name stays its words.
- **Nav:** the sidebar is 240/64 with a hairline right border. The active item gets a signal left tick and a tinted wash, not a glow. The header is sticky, `bg-background/60 backdrop-blur-md`, with a mono breadcrumb and the current page in uppercase ink.

## 6. Work-tracker patterns (Kanban)

The Kanban views follow the conventions of a modern issue tracker, and new work-tracking surfaces should too.

- **Status icons:** To do is an open ring (muted), In progress a half-filled ring (`--chart-4`), Done a filled disc with a check (`--chart-2`). Columns, rows, pickers and crumbs all use the same icon (`StatusIcon`).
- **Columns:** a quiet bed (`bg-muted/25`, no border) about 300px wide. The header holds the status icon, name, count, `+`, and a `…` menu. The drop indicator is a 2px signal line.
- **Cards:** a raised surface with the title in `text-[13px] font-medium`, line-clamped at three lines, then one row of chips (due, carried over, notes, labels). The card's accessible name spells out what the chips show.
- **List view:** the default on phones; wider screens default to Board. A view the user picks is kept.
- **List view rows:** the same columns as sticky group headers, with dense rows of status icon, title, labels, fact chips and a short "updated" age. Rows drag between and within groups just as cards do on the board. Board and List are a per-device choice that every board view follows.
- **Filter:** words (all of them, in the title or description) and labels (any of them). The toolbar shows "N of M cards" and a Clear button; Escape in the filter box clears it all. Moves made while filtered land among all the cards, not just the visible ones.
- **Detail panel:** title and description (Write and Preview tabs) on the left. The properties column on the right holds Column, Week, Due, Labels, and the created and updated times. The column and labels apply at once; the rest waits for Save (⌘/Ctrl+Enter).
- **Composer:** title (Enter creates), an optional description, then chips for column, due day and labels. "Create more" keeps it open and confirms each card in a status line. If the card is made but its details fail, the composer says so instead of offering a Create that would duplicate it. The Feed opens the same composer with the board as its first chip: the default board, else the last one used there, else the first.
- **Default board:** a star. In a board's header it's a toggle pill; in the boards list the default carries a small "Default" badge, and the row's actions set or clear it.
- **Cycles (weekly boards):** a strip with the week switcher (the week's days, "Nov 30 – Dec 6", over its ISO week number, a thin year track and the year; stepping slides the new week in from its side), a "This week" pill on the current week (it pops in, never loops), a progress ring, time left ("4 days left", "Ended"), and Backlog and Review on the right; under it, the week's goal as one row. Past weeks are read-only and say so.
- **Shortcuts:** `C` new item, `/` filter, `?` the shortcut sheet, and Alt+arrows to move a focused card. Single keys never fire while a field, menu or dialog has focus. Every shortcut also has a visible control.

## 7. Motion

Use the `motion/react` engine, in isolated leaf components. No `window` scroll listeners: use `useScroll`, `IntersectionObserver` or `whileInView`.

- **Defaults:** `0.2-0.3s` easeOut for content fades. A spring (`stiffness 100, damping 20`) only for modals, drawers and popovers. Enter from `opacity 0, y 6`, never a heavy drop of `y 20` or more on dense lists.
- **Stagger:** `staggerDelay(i)` (`src/lib/motion.ts`): about 0.06s steps, capped at five items.
- **Drag:** the dragged card follows the pointer as a raised copy (tilted slightly on the board, flat as a row in the List view); the original fades to 40%. There is no drop animation, because the optimistic move already shows the card where it went.
- **Perpetual loops:** live dots and the beacon pulse only. Animate `transform` and `opacity` only, never width, height, top or left.
- **Sound:** WebAudio ticks on select, confirm and error. Off by default and opt-in in Settings; `prefers-reduced-motion` turns them off. Under 30ms, with no external assets.
- **Reduced motion:** honour `prefers-reduced-motion: reduce` everywhere: no cascade, fade or move.
- **Targets:** LCP under 2.5s, INP under 200ms, CLS under 0.1, transforms at 60fps.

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
- Contrast is at least AA in every theme, the light paper theme included.

## 10. Banned

- Emoji in the UI. Inter as the display face. Pure `#000` or `#FFF`.
- `glow-text` and `glow-box` neon outer shadows; gradient banner washes (`from-primary/10 via-accent/10 …`); purple-blue AI gradients; teal or cyan in the warm themes.
- Shimmer sweeps on card hover, scan lines and particle fields inside the dashboard, custom cursors.
- Centred app heroes, "Scroll to explore", three equal cards in a row, an eyebrow on every section.
- `h-screen`; animating width, height, top or left; `backdrop-blur` on anything that scrolls.
- More than one primary CTA in a view; duplicate CTA intents.
- Mixed radii: 8px for interactive elements, 12px for cards, full for pills and statuses.
- Hardcoded colours outside `theme.ts`.
- Fake precision (`99.99%`) unless it comes from the API; placeholder photos.
- AI copy clichés ("Seamless", "Unleash", "Next-gen"). Labels stay terminal-plain: `SYSTEM VITALS`, `AUTHENTICATION REQUIRED`.
