import { pickOfDay, weekdayOf, addDays } from "@/lib/daily";

// What Articulation practice and Reflect say (coregateway#211). All of it
// ships with the app, so both work offline. Only what the owner writes at
// the end is kept, to their Feed (practice notes, coregateway#225).

export type GameId = "words" | "prep" | "sentence" | "listeners" | "incident" | "case" | "pause" | "finish" | "describe";

export interface Phase {
  name: string;
  hint: string;
  seconds: number;
}

export interface Game {
  id: GameId;
  name: string;
  // What it trains, in a few words.
  trains: string;
  how: string;
  // What each round is about: a word, a concept, a topic, an outage, an ask,
  // a list of openers, or anything at all (lib/describe.ts).
  about: "word" | "concept" | "topic" | "incident" | "ask" | "openers" | "anything";
  // Parts the screen moves through by itself.
  phases?: Phase[];
  // One timer for the whole round.
  seconds?: number;
}

export const GAMES: Game[] = [
  {
    id: "words",
    name: "Connect the words",
    trains: "Finding words quickly",
    how: "Say a word linked to this one, then a word linked to that. Don't stop, and don't judge the links.",
    about: "word",
    seconds: 60,
  },
  {
    id: "prep",
    name: "PREP",
    trains: "Structure on the spot",
    how: "Talk about this for two minutes. The screen moves you through the four parts.",
    about: "topic",
    phases: [
      { name: "Point", hint: "Say what you think, in one sentence.", seconds: 20 },
      { name: "Reason", hint: "Say why you think so.", seconds: 35 },
      { name: "Evidence", hint: "Give one example. A real moment beats a general one.", seconds: 45 },
      { name: "Point", hint: "Say your point again, then stop.", seconds: 20 },
    ],
  },
  {
    id: "sentence",
    name: "One sentence",
    trains: "Making hard things simple",
    how: "Explain this so someone outside your field gets it.",
    about: "concept",
    phases: [
      { name: "Think", hint: "Find the one idea that matters. Leave the rest out.", seconds: 20 },
      { name: "Say it", hint: "One sentence, 20 words or fewer. Say it again, shorter.", seconds: 40 },
      { name: "Analogy", hint: "Now finish this: “It's like…”", seconds: 30 },
    ],
  },
  {
    id: "listeners",
    name: "Three listeners",
    trains: "Fitting your words to who's listening",
    how: "Explain this three times, to three different people.",
    about: "concept",
    phases: [
      { name: "A curious child", hint: "No jargon at all. Use something they can picture.", seconds: 30 },
      { name: "A teammate", hint: "How it works, and where it goes wrong.", seconds: 30 },
      { name: "Your manager", hint: "What it means for customers, money or risk, and what you suggest.", seconds: 30 },
    ],
  },
  {
    id: "incident",
    name: "Incident update",
    trains: "Staying clear under pressure",
    how: "It's happening now. Give the update a support lead or an executive needs: no jargon, no guessing.",
    about: "incident",
    phases: [
      { name: "Impact", hint: "Who is affected, how badly, and since when.", seconds: 25 },
      { name: "Cause", hint: "What you know, and what you don't know yet. Say both.", seconds: 25 },
      { name: "Action", hint: "What the team is doing right now, and what you've ruled out.", seconds: 25 },
      { name: "Next", hint: "When the next update comes, and what to tell customers. Then stop.", seconds: 15 },
    ],
  },
  {
    id: "case",
    name: "Make the case",
    trains: "Tying the work to the business",
    how: "Ask a manager who doesn't know the system for this. Talk about customers, money and risk, not tools.",
    about: "ask",
    phases: [
      { name: "Problem", hint: "What goes wrong today, in one or two sentences.", seconds: 25 },
      { name: "Cost", hint: "What it costs to leave it: hours, money, customers, risk. Rough numbers are fine.", seconds: 30 },
      { name: "Ask", hint: "Exactly what you need: people, time or money.", seconds: 20 },
      { name: "Payoff", hint: "What gets better, and how you'll show it worked.", seconds: 30 },
    ],
  },
  {
    id: "pause",
    name: "Pause, don't fill",
    trains: "Fewer filler words",
    how: "Talk about this for a minute. Tap the button each time you say “um”, “like” or “you know”.",
    about: "topic",
    seconds: 60,
  },
  {
    id: "finish",
    name: "Finish the thought",
    trains: "Not trailing off",
    how: "Read each opener out loud and finish it, all the way to the full stop.",
    about: "openers",
  },
  {
    id: "describe",
    name: "Describe anything",
    trains: "Thinking on your feet",
    how: "Say whatever comes to mind about this, and connect it. Keep talking until the clock stops.",
    about: "anything",
  },
];

export const gameOf = (date: string): Game => GAMES[pickOfDay(date, GAMES.length, "speaking")];

export const roundSeconds = (g: Game): number | undefined =>
  g.phases ? g.phases.reduce((n, p) => n + p.seconds, 0) : g.seconds;

const WORDS = [
  "banana", "river", "keyboard", "bridge", "coffee", "mirror", "train", "lantern", "elevator", "market", "thunder",
  "notebook", "harbor", "bicycle", "window", "pepper", "satellite", "garden", "umbrella", "compass", "bakery", "engine",
  "postcard", "mountain", "ladder", "blanket", "stadium", "magnet", "sandal", "library", "volcano", "kettle", "shadow",
  "ticket", "island", "hammer", "orchestra", "pillow", "lighthouse", "jeepney", "cinema", "anchor", "rooftop", "melody",
  "passport", "candle", "forest", "battery", "carnival", "telescope",
];

const TOPICS = [
  "Working late", "Small teams", "Asking for help", "Learning in public", "Meetings", "Saying no", "Remote work",
  "Reading the docs", "Side projects", "Getting feedback", "Owning a mistake", "Deadlines", "Simple tools", "Good defaults",
  "Sleeping enough", "Writing things down", "Being the new person", "Doing it by hand first", "What makes a good teammate",
  "Being on call", "Blameless postmortems", "Deploying on a Friday", "Alerts nobody acts on", "100% uptime",
  "Automating yourself out of a job", "Building versus buying", "Moving fast versus staying up", "Runbooks",
  "Heroes who fix everything at 2 a.m.", "The cloud bill", "Managed services", "Change freezes", "Ops as a career",
  "Saying no to a launch date", "Measuring what users feel",
];

// Mostly SRE and DevOps, a third general software.
const CONCEPTS = [
  "An SLO", "An error budget", "Toil", "A blameless postmortem", "Mean time to recovery", "A canary release",
  "A rollback", "A feature flag", "Capacity planning", "Infrastructure as code", "Autoscaling", "Cloud cost per customer",
  "RTO and RPO", "A backup you've never restored", "Alert fatigue", "A runbook", "A single point of failure",
  "Graceful degradation", "Blue-green deployment", "Observability", "The four golden signals", "Five nines",
  "Chaos engineering", "An incident commander", "Deployment frequency", "Platform engineering", "Vendor lock-in",
  "Caching", "A load balancer", "DNS", "A container", "Kubernetes", "A database index", "A race condition",
  "A message queue", "An API", "Rate limiting", "Replication", "Technical debt", "Continuous integration",
  "Latency and bandwidth", "Load shedding",
];

// Live outages, for Incident update.
const INCIDENTS = [
  "Checkout fails for 1 in 5 customers", "The app got slow right after this morning's deploy",
  "Nobody can log in: a certificate expired", "The main database is almost out of disk",
  "Payments are taking hours to settle", "One cloud region is down", "Emails to customers stopped going out",
  "The mobile app crashes on open for Android users", "A bad config change took down the API",
  "Search shows other customers' results", "Order confirmations are going out twice",
  "A third-party payment provider is down", "Backups have been failing silently for a week",
  "Traffic tripled after a viral post", "Pages time out for customers in Asia", "The status page itself is down",
  "A cloud bill alert: spend is up 400% today", "Data from yesterday is missing from reports",
];

// Asks of the business, for Make the case.
const ASKS = [
  "Two weeks with no features, to cut alert noise", "A second region, in case the first goes down",
  "Moving the database to a managed service", "A second person on call", "Automating releases",
  "Rehearsing a restore from backup every quarter", "Delaying a launch until load testing is done",
  "An SLO the product team agrees to", "Paying for a proper monitoring tool", "Retiring a system only one person understands",
  "Cutting cloud spend by a fifth", "A week to write runbooks for the top ten alerts", "A freeze on changes during the sale",
  "Hiring a platform engineer", "Replacing servers set up by hand with code", "Upgrading a database version that loses support soon",
];

const OPENERS = [
  "The most useful thing I learned this week is…", "If I could redo one decision this month, I would…",
  "People often misunderstand my work because…", "I changed my mind about…", "The problem we should fix first is…",
  "I'm proudest of…", "What slows me down most is…", "The next thing I want to be good at is…",
  "I disagree with the usual advice that…", "The reason I got into this field is…",
  "When a project goes wrong, I usually…", "What I need from my team is…", "In one year, I want to be able to say…",
  "The simplest way to explain my job is…", "The trade-off nobody mentions is…", "The thing I'd tell a beginner is…",
  "The risk worth taking right now is…", "The incident I learned the most from was…",
  "The cheapest reliability win we have is…", "When the site is down, customers notice first that…",
  "The alert I'd delete tomorrow is…", "The next thing I'd automate is…", "An hour of downtime would cost us…",
  "Reliability is a business decision because…", "The metric I'd put in front of leadership is…",
  "Good on-call looks like…", "The system that worries me most is…",
];
export const OPENERS_A_ROUND = 6;

// Said at the foot of every game, one a round.
export const ADVICE = [
  "Finish the sentence. Don't trail off halfway.",
  "Slow down on the word that matters.",
  "A pause sounds like thinking. “Um” sounds like searching.",
  "Open your mouth more than feels natural.",
  "End on the last word, not on “so, yeah”.",
  "One idea per sentence. Then breathe.",
  "Say the end of each word.",
  "Keep your volume up until the full stop.",
  "If you lose the thread, say your point again.",
  "Pick one person and talk to them.",
];

export const anyOf = <T,>(list: readonly T[], not: T | undefined, random: () => number): T => {
  const rest = list.filter((x) => x !== not);
  return rest[Math.floor(random() * rest.length)];
};

const SUBJECTS = { word: WORDS, topic: TOPICS, concept: CONCEPTS, incident: INCIDENTS, ask: ASKS };

// subjectOf is what a round is about, never the one just used.
export function subjectOf(game: Game, last: string | undefined, random = Math.random): string {
  if (game.about === "openers" || game.about === "anything") return "";
  return anyOf(SUBJECTS[game.about], last, random);
}

export const adviceFor = (last: string | undefined, random = Math.random) => anyOf(ADVICE, last, random);

export function openersFor(random = Math.random): string[] {
  const left = [...OPENERS];
  return Array.from({ length: OPENERS_A_ROUND }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
}

// phaseAt is the part of a round reached after so many seconds, and how long
// that part has left.
export function phaseAt(phases: Phase[], elapsed: number): { index: number; left: number } {
  let end = 0;
  for (const [index, p] of phases.entries()) {
    end += p.seconds;
    if (elapsed < end) return { index, left: end - elapsed };
  }
  return { index: phases.length - 1, left: 0 };
}

export interface Reflection {
  over: "day" | "week" | "month";
  title: string;
  prompts: string[];
}

// reflectionOf is what a date looks back on: the month on its last day, the
// week on a Sunday, else the day.
export function reflectionOf(date: string): Reflection {
  if (addDays(date, 1).endsWith("-01")) {
    return {
      over: "month",
      title: "Look back on the month",
      prompts: [
        "Who were you when this month started? What's different now?",
        "What did you give your time to, and was it worth it?",
        "What do you want next? Say it plainly.",
      ],
    };
  }
  if (weekdayOf(date) === 7) {
    return {
      over: "week",
      title: "Look back on the week",
      prompts: [
        "Which moment of this week do you want to keep?",
        "What kept getting in the way?",
        "What's the one thing next week is for?",
      ],
    };
  }
  return {
    over: "day",
    title: "Look back on the day",
    prompts: ["What happened today? Just watch it go by.", "What did you learn?", "What will you do about it?"],
  };
}

export const clockText = (seconds: number) => {
  const s = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

// A practice note (coregateway#225) is a Feed note headed with this tag,
// the game and the round's subject, so the Feed's search finds every one.
export const PRACTICE_TAG = "#articulation";

export interface PracticeNote {
  game: string;
  subject: string;
  text: string;
}

// practiceNoteText is a note as the Feed keeps it.
export function practiceNoteText({ game, subject, text }: PracticeNote): string {
  const head = [PRACTICE_TAG, game, subject.trim()].filter(Boolean).join(" · ");
  return `${head}\n${text.trim()}`;
}

// practiceNoteOf reads a Feed note's text back, or null for any other.
export function practiceNoteOf(body: string): PracticeNote | null {
  const [head, ...rest] = body.split("\n");
  if (!head.startsWith(`${PRACTICE_TAG} · `)) return null;
  const [, game = "", ...subject] = head.split(" · ");
  return { game, subject: subject.join(" · "), text: rest.join("\n").trim() };
}
