(convert to pure react web - react 18 or tanstack)

## Share to the Feed (Android)

The manifest registers the app as a **share target**: once installed, it
appears in Android's share sheet. Sharing a link or text from any app
(Chrome, YouTube, …) posts it to coreban's Feed as one plain note.
Sharing images or videos (Gallery, Photos, a screenshot) opens the Feed
with them in the chat box, as if picked there, and any shared text as
their caption, waiting for **Send**. Signed out, either goes through
login first.

Android sends the share as a multipart `POST /share`. The service worker
(`public/sw.js`) takes it: it keeps the files on the phone (the
`core-shared-files` cache) and opens `/share?title=…&text=…&url=…`, with
`files=<id>` when files are waiting. The files then go through the same
checks as the picker: WebP compression, HEIC refused, 25 MB per video (100 MB
for an admin), at most 10.

Android only offers share targets for an app **installed over HTTPS**
(the homelab domain), and the service worker only runs there too.
Installed from the plain-HTTP tailnet IP, the app never shows up in the
share sheet. To check it on a phone:

1. Open the dashboard at its HTTPS address in Chrome, then menu → *Add to
   home screen* → *Install*. If it was installed before this change,
   open it once so the new service worker and manifest load (remove and
   reinstall it if CORE still doesn't offer images).
2. In Chrome, open any page → *Share* → **CORE**. The Feed opens with the
   page's title and link as its newest note.
3. In Gallery (or Photos), select one or more photos or a video →
   *Share* → **CORE**. The Feed opens with them in the chat box, each
   uploading; add a caption and tap **Send**.

The browser suite covers everything after the share sheet
(`e2e/feed-share.spec.ts` for text, `e2e/feed-share-files.spec.ts` for
files, run with the e2e host treated as a secure origin so the service
worker runs); only the share sheet listing the app needs the phone.

## Phone navigation

A phone navigates with the bottom bar: Home, Draw, Money, Kanban and Feed
are its tabs (tap the tab you're in for the pages under it), and every other
page is under **More**. Kanban and Feed sit on the right, under a right thumb
(coregateway#240); Calendar is in Kanban's pages and under More. Money is what was called Budget; its
addresses are still `/dashboard/budget`, and the command palette finds it by
either name. The floating nav orb is gone (coregateway#222).

**+**, the circle standing over the middle of the bar (coregateway#238), adds something from any
page. **Money** opens Money's own sheet, on an expense, with a switch to an
income, and **Card** the New card composer (your default board, or pick
another). **Note** opens the Feed with its chat box focused and the keyboard up
(coregateway#252, `src/lib/compose-note.ts`); Back returns to the page you were
on.

**Back** closes the last thing opened (a sheet, the tray, More, **+**, all the
quests) and then, from any tab, goes to Home. **A swipe down** anywhere closes
the tray, More, **+** and all the quests; a list there that is scrolled scrolls
back first. For the code: `useBackCloses` gives whatever is open its own
history entry, `SheetsCloseOnBack` does so for every `BottomSheet` inside it,
and `useSwipeDown` follows the finger.

## Home on a phone

Under the sky, Home is what there is to do, then tiles (coregateway#238, #253,
`src/components/home/phone-tiles.tsx`):

- **Nudges** about money, when there are any: each can be acted on or dismissed.
- **Daily quests**, the full width, ticked right there. A tap on a quest opens
  it; a tap on the heading opens all of them, to write and edit; the sparkles
  icon beside it goes to **Status**.
- **One thin row**: what is left of today's budget (or how far over it is), the
  same figure a wider screen shows, in whole pesos rounded down; it goes by your
  usual week, not by the day's income (see Money's Plan). Beside it, the next
  event, reminder or due card and when it is. With nothing left today it is the
  first thing on the days after (calendars are read 30 days ahead).
- *Core reminds you*: a line a day, or another when you tap refresh, one of your own or a built-in one
  (`src/lib/techniques.ts`): how to write an update, ask, push back or tell a
  story at work, and a few habits, most with words to try. **+** and **All**
  open its page (below).
- **Due today**: the cards due, how the default board stands, and from Friday
  the cards that will slip when a weekly board's week ends.
- **Last note**: the last plain note or page. Notes standing for an expense,
  income, card or reminder are passed over, here and in a wider screen's
  Latest notes.
- **Calendar**: the month or week, as on the Calendar page; tap a day for what
  is on it. Then, for an admin, the services.

Each tile grows into its page where the browser has view transitions
(`src/lib/grow-page.ts`). From 768px up Home keeps its cards, with the budget as
one thin row under the quests (`src/components/home/budget-line.tsx`).

## Core reminds you

`/dashboard/reminds-you` (`src/pages/dashboard/reminds-you.tsx`), opened from
Home or Settings → Home: today's line with a refresh
button for another, a field to add your own (Enter adds; a
pasted list adds one a line), and every line there is, by topic. Tap one of
yours to change it; the bin removes it, with Undo. A switch leaves out the
built-in ones, which leaves only yours (four to start with). A line stays for the day
unless you refresh it, and doesn't come back until most of the others have been shown on
that device (`src/lib/quotes.ts`). Changing the list never changes today's line, unless that is the
one you remove. Your lines stay on that device. From 1024px today's line and the
field stay on the left while the list scrolls.

## Money on a phone

Below 768px, Money (coregateway#241, `src/components/budget/phone-money.tsx`)
is one figure and what is behind it; a wider screen lays the same out as tiles
that share their rows (coregateway#244).

Both of Money's views start with **a row of what you can do**, an icon and a
verb each: add an expense or income and open either list here; set balances,
add a trip, split a salary and get paid back in Plan. Under it a tile is one
figure and at most one short line, and only a tile that can be tapped has a
glyph in its corner (`src/components/budget/money-tiles.tsx`).

- **Day, Week, Month**, then the figure for it: what is **left** of today's or
  this week's budget, or how far **over** it is; what this month will likely
  cost; and for any other period, what it cost. *Where this comes from* says
  how the budget was worked out.
- **Seven bars** of spending. A tap on one shows that day, week or month; the
  arrows go on, a year back at most for the chart. None of this is a step for
  Back, which goes Home.
- **The entries**, expenses and incomes together, by day, with the ones still
  waiting to send. Money out is a soft red (`text-expense`) and money in is
  green; the category is a chip in its own colour, the same one as everywhere
  else. A tap opens one to edit, skip or delete. An expense without a category
  asks *What was it for?* and takes one in place.
- **Four tiles**: on hand, bills due, money in and money out.
- **Categories and calendar**: where it went, coming up, the spending calendar,
  what is planned and how long the money lasts. It is read only when opened,
  and stays open or shut on that device.

### One figure, everywhere

The same question has one answer on every screen (coregateway#269, #270, #282):

- **Today and this week**: what is left goes by your usual week, on Home, a
  phone and a wide screen. A month, and any other period, is money in less
  spending and bills.
- **A shared bill** counts as what it cost you: the bill less the shares paid
  back (`costPHP` in `src/lib/ledger.ts`). Money paid back is not income.
- **Where it went** stops at today, as Money out does, and has a row for
  spending without a category.
- **Lasts N days** leaves savings and investments out.
- **The Feed's "This month"** is Money's month.
- **Pending** means dated after today, whatever was stored when it was saved.

## Expenses and Incomes

`/dashboard/budget/expenses` and `/incomes` (coregateway#263,
`src/components/budget/ledger/`) have two views over one row of search,
filters and sort. What they match is in `src/lib/ledger-filter.ts`.

- **Timeline**: every entry by month and day, the date beside its entries and
  each month's total in its heading, which folds it. More loads as you scroll.
  *Upcoming* and *New from your rules* are one line each until opened. On a
  desktop, this month by category is beside it; a tap filters.
- **Recurring** (`?view=recurring`): subscriptions, bills and regular incomes,
  with what the active ones come to a month and a year in pesos. Paused and
  ended ones are below.
- **Search** (`/`) reads the name, notes, category, tags, rule, amount and
  currency; every word has to match.
- **Filters**: price range, recurring or one-off, dates, categories and tags
  (Recurring has price and categories). Prices are compared in pesos,
  whatever the currency. Each one on is a chip that a tap removes, beside how
  many entries match and their total.
- **Sort**: newest, oldest, highest or lowest price; Recurring by next due,
  price or name.
- **Deleting** doesn't ask first. The entry leaves every list and a toast offers
  Undo for 6 seconds; only then is the delete sent (`src/lib/held-deletes.ts`),
  so an undo brings back the same record, its rate included. Leaving the app
  sends it at once. Skipping a date has Undo too.
- **Pesos under other currencies**: a saved entry shows the peso amount fixed
  when it was saved. `≈` marks one at the latest rate, which can still move: a
  rule, an entry not sent yet, or the amount being typed in the sheet.
- **Actual pesos**: on an entry in another currency, the sheet takes the pesos
  you really paid or got, or the rate (`src/lib/own-rate.ts`, coregateway#304);
  the other follows. The entry then says "your rate", and keeps it through a new
  date or amount. A new currency, or **Use CORE's rate**, ends it. Rules have
  none: set it on the entry a rule made.

## Exchange rates

The latest rates are corefinance's live ones (`GET /api/budget/rates`), the
same a save today uses; the 30 days behind them are the ECB's, read from
frankfurter.dev (`src/lib/exchange.ts`). corefinance fetches live rates every
hour and an open page asks it every 15 minutes. **Refresh** on the Exchange page
has corefinance fetch them now. Without a connection the last saved rates
stand, and without the live source the ECB's do.

## Money's Plan

**Plan**, beside Spending, looks ahead (coregateway#242,
`src/components/budget/money-plan.tsx`). corefinance works everything out from
your history; its README, "Outlook", says how.

- **Balances**: what is left to spend, and your savings and investments. Tap
  either to type in what it holds; both are part of the money on hand and are
  taken off what you can spend. The bar is how far the savings are toward
  covering a typical month, then three, then six.
- **A salary** brings a card with how to share it out. Move the money in your
  bank app, then **I moved it** adds it to the balances.
- **This month**: what it will likely cost, as a range from how such stretches
  went before, the next 7 days, bills, and what is left at its end.
- **Salary split**: tap it to set your own. The recommended one saves first,
  and invests more once the savings cover a month.
- **Trips** have dates and a budget. Expenses on those days count toward the
  trip and not against your usual week; untick what wasn't for it, or add
  something paid on another day.
- **Owed to you**: unpaid shares by person. **Remind** opens the phone's share
  sheet with the message written. **×** hides them until they owe something new.
- **Your habits**: spending by weekday, and what is above or below its usual.

**Nudges** show as a banner on Home and Money: spending fast, a trip near or
over its budget, money running low, a salary to share out, people who owe you.
Each is also one message and one phone notification. They are worked out when
Core is open or something is saved, not in the background: the web passes them
to coreban (`useTellNudges`), which keeps each once.

## Keyboard

**Command palette.** Ctrl+K (⌘K on a Mac) opens it from anywhere; on a
phone, use the search button in the header. It goes to any screen,
Settings section, page (by title) or Kanban or Draw board (by name), and
runs a few actions such as New page. **Kanban → Default board** opens the
default Kanban board directly; it is listed once a board is the default
(or is the only one). Whatever is typed can also be searched in the Feed.

**Attach a file with `/`.** In a page or a journal entry, type `/` at the start
of a line or after a space and pick **Attach a file** (Enter, or a tap). The
file goes where the cursor is, and the cursor to the line under it
(coregateway#261, `src/lib/slash-attach.ts`). Pasting, dropping and the ⋯ menu
work too. An admin may attach up to 100 MB each in the Feed, pages and the
journal; anyone else 25 MB, in the Feed (coregateway#258). Pages take
attachments from an admin only.

**Writing in a page.** The title has its own box, and the content is written
under it, in either order (coregateway#260, `src/lib/page-text.ts`); Enter goes
from the title to the content. A page is still kept as one text whose first
line is the title, "Untitled page" while it has none. In pages and journal
entries, a tap anywhere under the text goes on writing at its end, on a new
line if it ends in an image or video (coregateway#259).

**Properties of pages and journal entries** (coregateway#299). Both open with one
quiet line under the title: the date, whether it is saved, and the tags. The icon
at its far right shows and hides the box that edits them: the date, the tags, or
all properties as text (`properties.tsx`, `src/hooks/use-properties.ts`). A
journal entry's are its file's front matter. A page's are kept beside its text,
never in it (`front`, coreban#78; `src/lib/page-front.ts`), so a page saved from
a link takes them with its text unchanged. A page with no date of its own shows
when it was posted; a new date moves it in Pages and the Feed and can't be in the
future. The Pages list shows a page's tags, and finds pages by them (`#travel`).
An edit goes through the Outbox queue like the rest; an archived page's are only
shown.

**Saving a link** (coregateway#287). In Pages, **Save a link** (also in the
command palette) makes a page of an X post or thread, a YouTube video's
description, or an article, with a copy of its images and of an X post's
videos (coregateway#289). Reddit gives Core only a
post's title, so for a Reddit link the dialog also takes the post's text,
pasted; so it does for any site Core can't read. It needs a connection, and
isn't there for demo accounts. The dialog is
`src/pages/dashboard/feed/save-link-dialog.tsx`; what is read from where, and the
limits, are in [coreban's README](../services/coreban/README.md#saving-links).

**Putting a page away** (coregateway#290). A page's ⋯ menu has **Turn into a
note** (while it is short enough to be one), **Archive** and **Delete page**. In
the Pages list, a phone swipes a page left to delete it or holds it for its menu;
with a mouse the menu is on a ⋯ button that shows on hover, and on right-click.
Deleting is for good, the page's files with it, so it asks first and offers the
archive instead; archiving has Undo (`page-removal.tsx`).

**Pages in the Feed** (coregateway#291). The Feed shows a page as a card, however
long it is: its first image or video as the cover, where a saved link came from,
the title, three lines of text and the minutes it takes to read. A tap opens it.
The Pages list has a small cover too (`page-card.tsx`, `pageSummary` in
`src/lib/note-page.ts`).

**Vim keys in pages and journal entries.** Turn them on per device in
Settings → Pages, with mappings written as in a `.vimrc`
(`inoremap kj <Esc>` to start with). Visual mode (`v`) highlights the
selected characters and visual line mode (`V`) the selected lines. The
mode (NORMAL, INSERT, VISUAL LINE) shows in its own row at the bottom of
the window, under the page, which is also where `:` and `/` are typed.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Daily quests

Home lists the quests due today. Five are there from the start: Move,
Articulation practice, Reflect, Learn and Build, every day. They are saved with
your first tap or edit, and **Write your own** under the list adds more. With
every quest deleted the five come back; archive them to have none. (On a phone, **Write your own** and the list icon are under the tile's heading.) Tap the circle to clear one (or add a step to
a counted one), tap it again to undo, and tap the row to open it. The list icon
beside the heading holds every quest, their order, the archived ones and more
ideas to add. Ticks and edits work offline and go through the Outbox queue.

A quest can be made **in parts** (in its editor, *How you clear it → In
parts*, up to six): each part is a tick or a count of its own, such as a walk
plus 100 push-ups, V-crunches and squats by 10. Its row says what's left
(`Push-ups 40 · Squats 100`) and its circle opens the parts, since a tap there
couldn't say which part you did; it clears once every part does
(coregateway#223). A link in a quest's note becomes an **Open the guide**
button in its sheet, such as the NSDR quest's video, and the row shows the
note without the link (coregateway#224).

- **Articulation practice** opens a speaking game: nine of them, one picked by
  the date and never the same two days running, or any other under **Other
  games**. What you explain leans towards SRE and DevOps, with some general
  software; **Incident update** has you brief a non-technical lead on a live
  outage, and **Make the case** has you ask a manager for reliability work in
  terms of customers, money and risk. Finishing a round clears the quest.
  **Describe anything** gives you an object, a concept (business and
  storytelling), a business, or your own work, and you talk until the clock
  stops, with a nudge for each part. It climbs a step on each day you speak a
  round to the end: 1 minute on an object, 2 on a concept, 3 on a business, 5
  on your work. Until then it is the day's game; after that it takes turns
  with the others. You can pick another length or kind before any round, and
  give yourself two minutes to look a business up first; a made-up one
  comes with a line on what it does instead. How far you've
  climbed is kept on each device.
  At the end, an optional **How did it go?** note is kept in your Feed, headed
  `#articulation · <game> · <subject>` (and sent through the Outbox, so it
  works offline); left empty, nothing is kept. Before a round the game shows
  your last note, and the notebook button lists them all, newest first, to
  see whether you're getting better or stuck (coregateway#225). Nothing else
  you say or type is kept.
- **Reflect** opens a quiet timer (5, 10 or 15 minutes) with something to look
  back on: the day, the week on Sundays, the month on its last day. A line you
  write at the end goes to your Feed; nothing is read from or written to the
  journal.

On a desktop the quests' pop-ups lay out across (coregateway#229): a quest
in parts shows its parts as cards, two across; a speaking game has what to
talk about (and the part under way) on the left and the parts, clock and
buttons on the right, its end has the result on the left and the note on the
right, and **Other games** and your notes are two columns; the editor has
name, note, area, days and what it opens on the left, and how it clears on
the right. A quest that is one tick or one count stays a compact pop-up.

The games' words and prompts are in `src/lib/speaking.ts`, and Describe
anything's in `src/lib/describe.ts`. How quests are
stored and counted: [coreban's README](../services/coreban/README.md#features).

On a desktop **Your quests** (the list icon) lies across too: each quest with
its area and its week, today marked, and the ideas as cards beside them
(coregateway#255).

**Status** (the sparkles icon in the quests' heading, the sidebar or More on a phone) shows how
the last 30 days went (coregateway#256), or since the first quest while that is
less (two weeks at the fewest):

- The sky has a star per day, higher the more was cleared; tap one, or use the
  arrow keys, to read it. The rest of the sky is a drawing: tonight's moon, two
  constellations of the season (`src/lib/star-figures.ts`), the Milky Way and a
  stargazer.
- Under it: today (with a link to what is left), the share cleared, full days
  and the longest streak.
- **Each quest** is a row of days, each filled as far as the quest got, a dot
  where it wasn't due, and its streak. The day picked in the sky is outlined
  here, and a tap on a day picks it. A past day goes by the quest's weekdays as
  they are now.
- **Balance** is the four areas as a four-pointed star, **By weekday** the share
  cleared on each day of the week, then the latest messages.

## Home's sky

Home opens with the sky as it is now: the hour, the weather, and a scene dealt
anew each time Home is opened, with what belongs there at that hour moving in
it. Five lights in the scene come on as the day's
quests are cleared. The greeting goes by fixed rules, not AI. All of it is in
`src/lib/sky.ts`.

The day has six parts: late (until 05:00), morning, midday (10:00 to 14:00:
a high sun with rays), afternoon, dusk
(17:00) and night (19:00). The sun and moon cross the sky by the minute,
left to right, and each part's colours turn into the next over the hour
around its start.

With a city chosen, a line under the sky gives its sunrise and sunset, with
their icons, the sun's place on a small arc between them, and what comes
next ("Sunset in 2h 14m", the golden hour after sunrise and before sunset).
At night the line turns into the night itself (coregateway#226): from the
last sunset on the left to the next sunrise on the right, dipping under the
horizon, with the moon, as it looks from your city, as far along it as the night
has gone, and the caption naming the phase ("Sunrise in 6h 16m · Waxing
gibbous"). As Home opens the part travelled draws in and the sun or moon
glides to its place (at once with reduced motion).

The line under the greeting says the weather, then how likely rain is in what is
left of today and when most ("Rain likeliest around 4 PM, 70%"; coregateway#286),
or that it is unlikely (under 20%). It is the highest hourly chance in the
forecast until midnight in your timezone (`rainToday` in `src/lib/weather.ts`).

There are 36 scenes of three kinds (`src/lib/sky.ts`). Each opening gets one of
another kind than the last, and none comes back within twenty openings on the same
device (`src/lib/sky-visit.ts`, `localStorage` `core:home-sky`). Scenes are only
ever added: a new one doesn't replace an old one.

**The wilds** (coregateway#285) are thirteen landscapes, each with its own colours
and little in it:

| Land | The scene | The five lights |
| --- | --- | --- |
| `hills` | soft hills, two far turbines | houses |
| `sea` | open water, a lighthouse | outriggers |
| `terraces` | rice terraces up a hillside | nipa huts |
| `city` | a skyline over a river | towers |
| `peaks` | snowy mountains and their lake | cabins |
| `volcano` | one smoking cone, glowing at night | houses under palms |
| `desert` | dunes | tents |
| `forest` | pines in mist | treehouses |
| `karst` | limestone islands in a green sea | huts over the water |
| `clouds` | above the clouds | hot-air balloons |
| `islets` | islands floating in the air | houses |
| `aurora` | snow, with northern lights on a clear night | igloos |
| `fields` | lavender in rows | farms |

**The villages** are nine busier ones: five homes on a rise, a road with jeepneys,
tricycles, buses and bicycles, an animal, and two things in the air at once.

| Village | The scene | What goes by |
| --- | --- | --- |
| `railway` | hills with windmills | a train, electric or steam |
| `harbour` | islands and a lighthouse | an outrigger, a sailboat, a ferry or a whale |
| `paddies` | rice terraces and palms | a train; a carabao with its egret |
| `rooftops` | roofs with tanks, aerials and washing | a train; a cat |
| `downtown` | towers and a radio mast | a train |
| `alps` | snowy peaks | a cable car; a deer |
| `mayon` | a smoking volcano | a train |
| `bay` | a long bridge and a Ferris wheel | a ferry or a sailboat |
| `caravan` | mesas or pyramids | camels or a steam train |

**The stories** are fourteen pictures of one man, meant to be you: short black hair,
light skin, the same face each time. Seven are rooms, with the hour,
the weather, the sun or moon and one of the wilds outside a window as wide as the
sky; seven are outdoors. The five lights are made for each.

| Story | Who | The five lights |
| --- | --- | --- |
| `study` | someone with headphones, writing by a lamp, a cat at the window; late at night, asleep on the desk | bulbs on a cord |
| `coder` | someone typing code on two screens, seen from behind | coloured lamps |
| `carriage` | a passenger in a window seat, the country going by | the train's lamps |
| `sill` | a cat watching the window | candles |
| `reader` | a reader in an armchair by the fire | paper stars |
| `cafe` | a barista pouring milk | lamps over the counter |
| `greenhouse` | a robot watering a flower; late at night, asleep | flowers that open |
| `stargazer` | someone at a telescope; by day, asleep in the grass | a constellation that joins up |
| `campfire` | two friends, a guitar and a marshmallow | camp lanterns |
| `ledge` | two friends on a roof over the city | bulbs on a cord |
| `ramen` | a ramen stall, its cook and two guests | red lanterns |
| `orbit` | an astronaut fishing for stars, in space at any hour | small planets |
| `pier` | someone fishing off a pier | lamp posts |
| `rider` | someone on a bicycle, the country going by | kites on strings |

The seed picks his clothes, his pets, how his friends look, and what is outside. He is
larger in the rooms, which are close-ups, than outdoors (`stageOf`). To change how he
looks, see `SKIN`, `HAIR` and `WEAR` in `src/lib/sky-colors.ts` and `personOf` in
`story-cast.tsx`. In the rain, most of those outdoors have an umbrella.

**Changing the sky:** add to it, don't replace. Every kind stays in the mix, so each
open can be a fresh one, and no drawing is dropped without asking: the villages and
their trains were once removed (coregateway#285) and had to come back. Keep the rain.

In six of ten wilds and stories one thing is in the air (a plane, a kite, balloons,
a blimp or a paraglider by day; lanterns, a satellite, a comet and, rarely, a
flying saucer by night).
The visit's seed settles that and the shapes (`sceneOf` in `src/lib/sky.ts`).
`?sky=city` on Home's address asks for a land, and `?sky=city-7` for one exact
scene; the scene shown is in `data-land` and `data-seed`.

On a phone or a tablet the lights stand across the width, above the greeting;
from 760px of sky they start past it. At Christmas each home has a parol. The moon is
drawn as it looks from your city ([the moon](#the-moon-as-it-looks)). In `src/components/home/`:

| Kind | Where things stand | The drawings | The five lights |
| --- | --- | --- | --- |
| wilds | `sky-land.ts` | `sky-lands.tsx` | `sky-houses.tsx` |
| villages | `village-land.ts` | `sky-village.tsx`, `sky-places.tsx`, `sky-traffic.tsx` | `sky-houses.tsx` |
| stories | `story-land.ts` | `story-rooms.tsx`, `story-outings.tsx`; people and animals in `story-cast.tsx` | `story-lights.tsx` |

`sky-stage.ts` answers for all three, `sky-scene.tsx` puts a scene together, and what
flies is in `sky-aloft.tsx`. Colours are in `src/lib/sky-colors.ts`: `tonesOf` for a
wild, `inkOf` for a story. To add a scene, name it in its list in `src/lib/sky.ts`
(`WILDS`, `VILLAGES`, `ROOMS` or `OUTINGS`), and the type checker asks for the rest.

From 760px the day line runs from edge to edge under the sky, with the sun or moon
right below the one in the sky, the hours marked along it, and the forecast
temperature on the named hours still to come.

The times are worked out on the device from the city's position
(`src/lib/sun.ts`, within a minute or two), so they need no request and work
offline; the drawn sun rises and sets at them too.
An open page reads the time every half minute and when the phone wakes, so
it moves on without a reload.

Tap the line under the sky for **Today's sky** (coregateway#254), or tap the
sun or moon itself: it flies from the sky into its place there
(`orb-flight.tsx`), and on a phone its card then comes right under the weather.
It is drawn to be read at a glance:

- **Now**: the temperature over a small drawn sky, what it feels
  like, the humidity and the wind (`sky-now.tsx`).
- **Next 12 hours**: the temperature as a curve that never goes past a forecast
  value (`src/lib/curve.ts`), over the chance of rain in each hour. Slide along
  it, or use the arrow keys, to read an hour (`hour-curve.tsx`).
- **The sun**: its path from midnight to midnight and where it is on it, the
  golden hours in bold, sunrise and sunset, the length of the daylight, and first
  and last light (civil twilight, the sun 6° down).
- **The moon** as it looks from your city, how much of it is lit, a line saying where it
  is and how it looks (below), its next rise and set, and the
  next full and new moons, worked out on the device too (`src/lib/moon.ts`,
  Meeus's low-precision series, within an hour of the almanac for the phases).
  Both are in `sky-bodies.tsx`.

It takes the colours of the theme you picked. A phone shows it in one column, a
tablet with now and the moon side by side, and a desktop in two columns that grow
with the window. The city at the top changes it. The refresh button beside
**Next 12 hours** reads the weather again at once (it says when it last did); a failed refresh
keeps what is shown and says so. With no city chosen there is no such
line, and the date under the greeting opens the city search. With none, or when the weather can't be read, the sky shows the hour
alone. The browser asks
[Open-Meteo](https://open-meteo.com/) (no key, CC BY 4.0) directly, at
most every 15 minutes, sending only the city's position rounded to 0.1 degrees
and the search you type. Add the province to find a small town ("San Juan La
Union"). It is a forecast model's estimate for the area, not a reading, so a
local shower can be missed; a trace of rain too light to notice is left out. The city is in
Settings → Home and stays on that device.

Under the quests, on a wider screen, **Coming up** lists what is left of today: calendar events,
reminders and due cards. Reminders of one name, and a due card of that name,
share a row: the next time first, the others under it. From Friday it also warns of cards that will slip when
a weekly board's week ends.

### The moon as it looks

The moon is drawn as you would see it from your city (coregateway#301), worked out
on the device by `moonLookAt` in `src/lib/moon.ts`:

- **Which side is lit**: it turns through the night, so a waning moon that rises lit
  from below is lit from the left by morning.
- **Its colour**: deep red-orange on the horizon, through amber, to pale from 28° up.
  By day a low moon stays pale. The colours are `moonColour` in `src/lib/sky-colors.ts`.
- **In words**, on the moon's card: "Low and red in the east, lit from below. It turns
  pale as it climbs, by about 3:00 AM."

Home's sky, the day line and Today's sky draw the same moon. Home's sky and the day line
show one all night, so while the real one is down it is pale and faces as it will when it
next rises; the card says it is below the horizon. With no city chosen it has only its
phase.

Haze, smoke and dust redden it too, at any height (coregateway#302): `hazeOf` in
`src/lib/weather.ts` adds to its red from Open-Meteo's air quality forecast (the CAMS
model: how much light the air stops, and PM2.5), read once an hour for the city, to 0.1
degrees. It is an estimate for the area, so it can miss local smoke such as fireworks.
When it can't be read, the moon is as in clear air.

### Eclipses

While an eclipse of the sun or moon is on (coregateway#302), a small note at the top of
Home's sky says so:

- **Seen from your city**: "Solar eclipse here now: 13% covered, until 11:03 AM". Home's
  sun has the moon's bite out of it where it really is, a ring, or a corona in a darkened
  sky; the moon has the earth's shadow on it, copper once it is wholly in. Today's sky
  draws the same.
- **Seen elsewhere**: "Solar eclipse now, total over Luxor", naming the city that sees it
  best at that minute, from about 130 in `src/lib/eclipse-cities.ts`.

The foot of Today's sky has the next eclipse of the sun and of the moon, and whether your
city sees them. Penumbral eclipses of the moon are left out, as the eye can hardly tell.
It is all worked out on the device (`src/lib/eclipse.ts`) with
[astronomy-engine](https://github.com/cosinekitty/astronomy) (MIT), which loads after Home
has shown. To see one, set the device's clock: 2 August 2027, 10:05 UTC is total over Luxor.

### Meteor showers

On a yearly shower's best night, from noon until dawn, the same small note says when to look
(coregateway#303): "Quadrantid meteors tonight, best about 5:30 AM", or, when your city can
hardly see it, that the moon hides most or that it is best from the north or south. Today's
sky adds how many to expect: "up to 15 an hour". While the
shower is up in a dark, clear sky, shooting stars cross Home's. The foot of Today's sky has
the next shower worth seeing from your city. An eclipse's note comes first.

The nine showers are the International Meteor Organization's
([2027 calendar](https://www.imo.net/files/meteor-shower/cal2027.pdf)), in
`src/lib/meteors.ts`. They return at the same place in the earth's orbit, so it holds for
other years too, with no request. The number is an estimate for a dark place under a clear
sky, from how high the shower stands, the moonlight and how near its peak is; city lights
hide most of them. One-off outbursts aren't counted.

### Tapping the sky

The sky answers a tap (coregateway#248). Only the sun and moon open something:

- **The sun or moon** goes to Today's sky (above). With no city chosen there is
  nothing to show there, so the sun flares and the moon rocks and glitters.
- **One of the five lights** goes on or off, until you leave Home or clear a
  quest: they count quests again then.
- **A cloud** poofs and drifts back later. The kite and the plane loop, a balloon
  rises, the volcano coughs sparks, the turbines spin, and the saucer is gone
  before you can point at it. The train and cars toot steam or hop, the Ferris
  wheel spins, the whale blows, the egret flies off, and cats and dogs hop.
- **Open sky** gives a shooting star by night (every fifth tap a shower),
  lanterns at dusk, and birds, dandelion seeds or a hot-air balloon by day.
  Rain splashes, a storm throws a bolt (one at a time, never a strobe), snow
  gives more snow, and fog a swirl of mist.
- **The ground** gives leaves by day and fireflies by night, and the sea a
  fish.

What is drawn there carries `data-touch`, which `sky-play.tsx` looks for under
the finger; the rest is drawn on one canvas by `sky-effects.ts`, which asks
for no frames while nothing moves. With reduced motion only the five lights,
the cake and the sun or moon answer, and Today's sky opens without the flight.

### Holidays

On a holiday the sky dresses up (coregateway#246, #248), and an open-sky tap
gives something of the day:

| When | By itself | On a tap |
| --- | --- | --- |
| Christmas, 1 to 30 December | light snow a finger or the mouse stirs, a string of small dim lights (tap them too), snow on the roofs | more snow, now and then a sleigh |
| New Year, 31 December and 1 January | a firework now and then, a volley as Home opens on 1 January | a firework there, in four kinds; every fifth or so spells the new year |
| Valentine's, 10 to 14 February | hearts float up | hearts burst, or draw one big heart |
| Halloween, 25 to 31 October | bats, and pumpkins in the village | more bats, or a ghost |
| Your birthday | bunting, confetti, balloons to pop, a cake | confetti, balloons or a firework; the cake's candles blow out |

Christmas Eve, Christmas, New Year's Eve, New Year's Day, 14 February, 31
October and the birthday have their own greeting. A cleared day's greeting
comes before it, except on the birthday. **Holiday effects** in Settings →
Home switches it all off on that device. The birthday is picked under it: a
day and a month, kept in that device's `localStorage` only (`home:birthday`),
so set it on each device. To add a holiday, add its dates, effect and
greetings to `src/lib/holiday.ts`, and draw a new effect in
`src/components/home/sky-effects.ts`.

## Kanban boards

Reworked in coregateway#292. A board has four views, picked in its header, or on
a phone in **Display** (the button by the filter); the choice is kept on the
device. Display also has how the list is grouped, and Show subtasks.

- **Board**: a column per status or more.
- **List** (a phone's default), grouped by **Status** or by **Date**: Overdue,
  Today, Tomorrow, each day of the coming week, then the months after, No date
  and Done earlier. A day's **+** makes a card due that day, a group's name folds
  it, and by Date a subtask with a date of its own is always on its day
  (`list-view.tsx`, `src/lib/date-groups.ts`). On a wide screen the date and
  labels are under the title; on a phone the date is at the right edge.
- **Graph**: cards in rows by date, with an arrow from each card to the ones that
  wait for it. A red arrow means a card is due before the one it waits for, a
  dashed one that the wait is over. Pointing at a card lights up its whole chain;
  with a mouse, drag a card's dot onto another to make that one wait. It shows
  linked cards only, until **Cards with no link too** (`graph-view.tsx`; the
  layout is `graph-layout.ts`).
- **Calendar**: a month is whole weeks, the neighbouring months' days dimmed.
  Tapping one shows its day without leaving the month.

**An open card** (`card-editor.tsx`) has its properties as small buttons: under the
title on a phone, where one not set is only its icon, and in a column on the right
from 768px. Each opens one picker (`card-props.tsx`) that arrows and Enter work.
Move to board, Archive and Hold to delete are in its **⋯**. It is a pop-up, in
the middle of a phone's screen: ✕, Esc, a tap outside or a swipe down closes it, and it pops in and
fades out without taking touches, so the next card can be tapped at once (`card-sheet.tsx`). An open
card is its own history entry, so a phone's Back closes it; a closed one's entry is
kept and taken by the next card, not stepped back from, because Chrome on Android
can hold a step back for seconds while the screen is still (`board.tsx`, `spare`).

**Reminder** on a card with a date adds one in a tap, at the due time or 08:00 on
the day, with Undo (coregateway#295). With no date, or when that moment has passed
or is set already (a card gets it by default when first dated, below), it opens the
usual times and a date and time; **Repeat…** is there too. A reminder's own button
moves or removes it. A crossed-out bell means it won't be sent, for example because
no notification target is set.

**Dependencies** ([coreban](../services/coreban/README.md) keeps them): a card can
wait for others. An open one in its way shows as a red mark on the card. Nothing
stops a waiting card from moving, and cards that would wait for each other in a
circle aren't offered.

**New card** (`new-card.tsx`) keeps what you typed when it closes, by Esc or a tap
outside, until the page is reloaded or you sign out (`src/lib/card-draft.ts`);
**Clear draft** drops it. **Create more** keeps it open, with the same column,
labels and parent. A card that lands out of view says so, with **Open**.

**Keys**: `Alt` with `S` status, `D` date, `R` reminder, `L` labels, `P` parent,
`B` dependencies, `T` template or `W` week opens that picker in an open card or New
card; in an open card the letter alone does too, while no field has the focus. `?`
on a board lists the rest.

## Default reminders on cards

A card that gets its first date takes reminders by default, in New card and
in the card editor: **At due** when it has a time, **On the day at 08:00**
when it is a whole day, and for a range also **When it starts, at 08:00**.
08:00 is in your account's timezone. In New card its Reminder button
says which, and removes them; they follow the date while you change it, until you
add or remove one yourself. One already past is left out, and the editor adds
none to a card that has reminders already or whose date only moves.

## Card templates

A board's templates (its `⋯` menu → **Templates**) fill New card: a title
start, a description and labels, and (coregateway#230) the **column** the card
starts in and its **reminders**. A template has no dates. Its reminders are
offsets from whatever date the card gets: "1 hour before" for a card with a
time, "The day before at 09:00" for a card on a day, "When it starts" for a
range. Once the card has a date, the ones that fit it take the place of the
default reminders above, and follow the date in the same way. A template can
hold both kinds, so one Event template serves timed and all-day events. If
its column is deleted, the template goes back to **Any column**.

In **Labels** (the board's `⋯` menu), each label's pencil opens one editor for
its name and colour (Automatic, or a swatch) (coregateway#231).

In the Feed, **Edit text** scrolls the note's editor into view, and keeps it
there as the phone's keyboard comes up: the whole editor when it fits, else
its first lines at the top (coregateway#237).

## Messages

What Core tells you is kept for 90 days under the bell and on Status: the day's
quests arriving, quests still open in the evening, a day all cleared, and
reminders that fired. One less than ten minutes old also opens as a pop-up over
any page. It waits while you are typing or another window is open, and closing
it marks it read on every device. Tapping one on Status opens it again in the
same window, without leaving the page, and closing that reads it too. A
quest message's **Accept** or **See what's left** (and the message in the
bell) opens Home with Daily quests scrolled into view, Home open already or
not. Set how hard each kind alerts your phone, and
when quests arrive, in Settings → Reminders; see
[Alert levels](../services/coreban/README.md#alert-levels).

## When CORE doesn't answer

A page shows what this device last saved when it can't load. The header says so:
**Offline** when the device has no connection, **Can't reach CORE** when it has
one but the server or its database doesn't answer. Tap either for what it means.

`src/lib/reach.ts` watches every read of the API. A service whose reads get no
answer or a 5xx for 3 seconds shows the mark. The failed read is then asked
again every 15 seconds while the page is in view; once it is answered, the mark
goes and what failed is loaded again. Every page notices within about a minute,
because the bell reads that often. Not counted: writes (the Outbox queue shows
those), reads that depend on another site (link previews, exchange rates), and a
503 in JSON, which is how CORE says one feature is off.

## Loading

What a phone downloads to open Core is kept small:

- **Pages are files of their own** (`src/lib/lazy-page.tsx`, used in
  `src/App.tsx`). Home comes with the app; the page being opened is fetched
  beside the session check, and every other one quietly once the first is up,
  so moving around waits for nothing and each still opens offline. Add a page
  with `lazyPage(path, () => import(…))`, and a heavy part below the fold with
  `lazyPart`. The Markdown editor must not be imported by anything Home or the
  shell uses.
- **Libraries every page needs** are in one `vendor` file (`vite.config.ts`),
  so a deploy doesn't have the phone download them again.
- **Files are sent compressed:** the image holds a `.gz` beside each
  (`Dockerfile`), and nginx compresses the API's JSON as it passes.
- **Opening a card draws only the card.** A board's views (`BoardColumns`,
  `BoardList`, `BoardGraph`, `DueCalendar`) are memoised, so what `board.tsx`
  gives them must keep its identity until it changes: `useMemo` for data,
  `useStable` (`src/hooks/use-stable.ts`) for handlers. One new inline function
  or array there and every tap draws the whole board again. Date formatters are
  kept for the same reason (`src/lib/date-format.ts`).
- **Fonts come from Core** (`src/fonts.css`, `src/assets/fonts/`; both SIL Open
  Font License), not from Google.
- **On a poor connection** the service worker opens the copy on the device
  after 2.5 seconds without an answer; a new deploy then shows on the next open.
  If a deploy removed a page's file while Core was open, it reloads itself once.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
