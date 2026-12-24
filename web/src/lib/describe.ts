import { pickOfDay } from "@/lib/daily";
import { type Game, type Phase, anyOf, gameOf, GAMES } from "@/lib/speaking";

// Describe anything: talk about whatever is in front of you, saying the
// words as they come. It starts at one minute on an object and climbs, a day
// at a time, to five on the owner's own work.

export type Kind = "object" | "concept" | "business" | "work";

interface Part {
  name: string;
  hint: string;
  // Only in a long round, so five minutes never waits on one question.
  long?: true;
}

// Businesses that don't exist, and what each does in one line.
export const MADE_UP: Record<string, string> = {
  "Second Shelf": "Collects unsold food from bakeries at closing time and sells it as surprise bags for a third of the price.",
  "Quiet Hours": "Rents soundproof booths by the half hour in train stations, for calls and naps.",
  "Fernhill Tools": "Lends drills, ladders and saws from lockers, so nobody buys one to use it once.",
  "Paperboat Clinic": "Doctors for small towns, by video, with a nurse who visits when a screen isn't enough.",
  "Night Harvest": "Grows salad in empty basements and delivers it to restaurants the same morning.",
  "Steadyhand": "Watches online shops around the clock and fixes them before customers notice they're down.",
  "Marrow & Pine": "Makes furniture to last fifty years, and buys it back when you move.",
  "Lost Sock": "Picks up laundry from offices on Monday and returns it folded on Wednesday, for a monthly fee.",
  "Copperline": "Reads the electricity use of small factories and tells them which machine is wasting money.",
  "Grandma's Notes": "Records family recipes and stories with older people, and prints them as a book.",
  "Tidewater Freight": "Fills the empty trucks driving home with cargo from small sellers, at half the usual price.",
  "Plan B Weddings": "Insurance and a standby team for weddings: rain, a sick singer, a missing cake.",
  "Bluebird Payroll": "Pays the staff of small restaurants on time, and does the tax forms nobody wants to do.",
  "Slow Mail": "Writes and posts real letters for companies that want customers to feel remembered.",
  "Kitelab": "After-school science kits for children, with one new experiment by post each month.",
  "Open Late": "A pharmacy that opens only from eight at night to eight in the morning.",
  "Hollow Oak": "Turns unused church and school halls into workspaces on weekdays, and shares the rent.",
  "Spare Key": "Looks after holiday homes: cleaning, repairs and guests, for a share of each booking.",
  "Truepenny": "Checks a used car for you before you buy, and pays for the repair if it missed something.",
  "First Draft": "Helps people write hard things: a eulogy, an apology, a resignation.",
  "Mossback Gear": "Repairs and resells hiking gear, with a lifetime guarantee on every stitch.",
  "Backstop": "Keeps copies of a small company's data and rehearses getting it back, four times a year.",
};

export const KINDS: Record<Kind, { label: string; on: string; how: string; subjects: readonly string[]; parts: Part[] }> = {
  object: {
    label: "Object",
    on: "an object",
    how: "Take this, or anything you can see from where you sit. Describe it, and follow whatever comes to mind.",
    subjects: [
      "Your chair", "A mug", "A door", "A pair of shoes", "A pen", "A lamp", "A window", "Your phone", "A pillow",
      "An electric fan", "A mirror", "A key", "A backpack", "A clock", "A charger", "A water bottle", "A book", "A notebook",
      "A blanket", "A wallet", "A pair of glasses", "An umbrella", "A power strip", "A trash bin", "A hanger", "A picture frame",
      "A pair of headphones", "A curtain", "A plate", "A spoon", "A towel", "A plant", "A box", "A receipt", "A coin",
      "A keyboard", "A drawer", "A toothbrush", "A light switch", "A pair of scissors",
    ],
    parts: [
      { name: "Look", hint: "Say what's in front of you: its shape, its colour, what it's made of." },
      { name: "Use", hint: "What is it for? Who needs it, and when?" },
      { name: "Without it", hint: "Imagine it was never invented. What do people do instead?", long: true },
      { name: "Link", hint: "What does it remind you of? A person, a place, a day. Say it, even if it's odd." },
      { name: "Sell it", hint: "Someone made this and got paid for it. Why would anyone buy it?", long: true },
      { name: "Land it", hint: "Finish with one sentence: what this thing is really about." },
    ],
  },
  concept: {
    label: "Concept",
    on: "a concept",
    how: "Say what this means to you, then connect it to a business, a person or a story. No definitions from a book.",
    // Business and storytelling first. Reliability is here only as what it
    // does for the business.
    subjects: [
      "Trust", "A first impression", "Word of mouth", "Cash flow", "Profit and revenue", "Pricing", "A loyal customer",
      "A customer who leaves", "Reputation", "A brand", "Risk", "Negotiation", "Competition", "Timing", "Scarcity",
      "A good deal", "Growth", "Focus", "Opportunity cost", "Leverage", "A bottleneck", "Delegation", "Ownership",
      "Middlemen", "Convenience", "Habit", "Waiting in line", "A promise to a customer", "An apology from a company",
      "The cost of an hour of downtime", "Being open when customers need you", "Fixing it before anyone notices",
      "Paying now or paying later", "A second supplier, just in case", "Insurance", "Bad news, told early",
      "The hero of a story", "A turning point", "What's at stake", "Conflict", "A good ending", "Suspense", "The underdog",
      "Showing instead of telling",
    ],
    parts: [
      { name: "Meaning", hint: "What is it, in your own words? Start talking before you have the perfect line." },
      { name: "Example", hint: "Where have you seen it? One real moment, shop or person." },
      { name: "Link", hint: "It's like what? Compare it to something nobody would expect.", long: true },
      { name: "Business", hint: "What does it do to customers, money or time?" },
      { name: "Other side", hint: "When does it go wrong, or not matter at all?", long: true },
      { name: "Land it", hint: "Finish with one sentence someone could repeat tomorrow." },
    ],
  },
  business: {
    label: "Business",
    on: "a business",
    how: "Present this business as if you knew it well. Guess where you don't know, and keep going.",
    // Known anywhere, or on any street; the made-up ones come with a line on
    // what they do.
    subjects: [
      "Netflix", "Spotify", "IKEA", "Airbnb", "Costco", "LEGO", "Nintendo", "Starbucks", "Uniqlo", "Canva", "Duolingo",
      "Visa", "Toyota", "Nike", "YouTube", "DHL", "Zoom", "Red Bull", "A laundry shop", "A barbershop", "A gym",
      "A parking lot", ...Object.keys(MADE_UP),
    ],
    parts: [
      { name: "Who", hint: "Who is it for? Picture one customer walking in." },
      { name: "Offer", hint: "What do they get, and what problem goes away?" },
      { name: "Money", hint: "How does it make money? Who pays, for what, and how often?" },
      { name: "Edge", hint: "Why here and not the one next door?", long: true },
      { name: "Threat", hint: "What could hurt it? What happens the day it stops working?", long: true },
      { name: "Pitch", hint: "Finish with one sentence that would make a stranger care." },
    ],
  },
  work: {
    label: "Work",
    on: "your work",
    how: "Say this to someone who has never heard of your field. Customers, money and people, not tools.",
    subjects: [
      "What you do for a living", "The business you work for", "Your own business, or the one you'd start",
      "A problem that never happened, thanks to you", "Why a company pays for reliability", "Who your work is really for",
      "The best thing you've built", "Why someone should hire you", "How you got here", "What you want to be known for",
    ],
    parts: [
      { name: "Who", hint: "Who does it help? Name a real person if you can." },
      { name: "Problem", hint: "What goes wrong for them without it?" },
      { name: "What you do", hint: "How you fix it, in words your family would follow." },
      { name: "Story", hint: "One time it mattered. What happened, and what changed?", long: true },
      { name: "Worth", hint: "What is it worth in money, time or peace of mind?", long: true },
      { name: "Land it", hint: "Finish with one sentence you'd be happy to be quoted on." },
    ],
  },
};
export const KIND_IDS = Object.keys(KINDS) as Kind[];

export const MINUTES = [1, 2, 3, 5] as const;
const LONG = 3;

export const LOOK_UP: Phase = {
  name: "Look it up",
  hint: "Who it serves, what it sells, how it makes money. Then put it away.",
  seconds: 120,
};

// partsOf splits a round's minutes evenly between its parts, after the time
// to look the business up when it's asked for.
export function partsOf(kind: Kind, minutes: number, lookUp = false): Phase[] {
  const parts = KINDS[kind].parts.filter((p) => !p.long || minutes >= LONG);
  const phases = parts.map(({ name, hint }) => ({ name, hint, seconds: (minutes * 60) / parts.length }));
  return lookUp ? [LOOK_UP, ...phases] : phases;
}

// aboutOf is the line on what a made-up business does.
export const aboutOf = (kind: Kind, subject: string): string | undefined => (kind === "business" ? MADE_UP[subject] : undefined);

export const describeSubject = (kind: Kind, last?: string, random = Math.random) => anyOf(KINDS[kind].subjects, last, random);

export const searchFor = (subject: string) => `https://www.google.com/search?q=${encodeURIComponent(`${subject} how it makes money`)}`;

// The ladder: a round spoken to the end climbs one step, one a day at most.
export const STEPS: { minutes: (typeof MINUTES)[number]; kind: Kind }[] = [
  { minutes: 1, kind: "object" },
  { minutes: 2, kind: "concept" },
  { minutes: 3, kind: "business" },
  { minutes: 5, kind: "work" },
];

export interface Ladder {
  // Steps climbed, and the date of the last one.
  climbed: number;
  on?: string;
}

// rungOf is the step a date is on: one climbed today stays today's.
const rungOf = (l: Ladder, date: string) => (l.on === date ? l.climbed - 1 : l.climbed);

// stepFor is what a date's round starts as. Past the top it stays at five
// minutes, on a kind the date picks, to be ready for any of them.
export function stepFor(l: Ladder, date: string) {
  return STEPS[rungOf(l, date)] ?? { minutes: 5 as const, kind: KIND_IDS[pickOfDay(date, KIND_IDS.length, "describe")] };
}

// climb is the ladder after a whole round of so many minutes.
export function climb(l: Ladder, date: string, minutes: number): Ladder {
  const step = STEPS[l.climbed];
  if (!step || l.on === date || minutes < step.minutes) return l;
  return { climbed: l.climbed + 1, on: date };
}

// gameToday is Describe anything until its ladder is climbed, then the
// date's own game.
export const gameToday = (date: string, l: Ladder): Game =>
  rungOf(l, date) < STEPS.length ? GAMES.find((g) => g.id === "describe")! : gameOf(date);

// The ladder is kept on this device.
const KEY = "speaking:ladder";

export function readLadder(): Ladder {
  try {
    const l = JSON.parse(localStorage.getItem(KEY) ?? "null") as Ladder | null;
    if (l && Number.isInteger(l.climbed) && l.climbed >= 0 && l.climbed <= STEPS.length) return l;
  } catch {
    // Unreadable, or a private window: start from the first step.
  }
  return { climbed: 0 };
}

export function saveLadder(l: Ladder) {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    // A private window may refuse storage; the round still counts.
  }
}
