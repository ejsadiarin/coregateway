import { pickOfDay, weekdayOf, addDays } from "@/lib/daily";

// What Articulation practice and Reflect say (coregateway#211). All of it
// ships with the app, so both work offline, and nothing is recorded.

export type GameId = "words" | "prep" | "sentence" | "listeners" | "pause" | "finish";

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
  // What each round is about: a word, a concept, or nothing.
  about: "word" | "concept" | "topic" | "openers";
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
      { name: "Your manager", hint: "Why it matters, what it costs, what you suggest.", seconds: 30 },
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
  "Working late", "Small teams", "Asking for help", "Learning in public", "Meetings", "Being early", "A skill worth having",
  "Saying no", "Cooking for yourself", "The best hour of the day", "Remote work", "Reading the docs", "Side projects",
  "Getting feedback", "Walking", "Public transport", "Owning a mistake", "Deadlines", "Music while working", "Simple tools",
  "Good defaults", "Sleeping enough", "Writing things down", "A habit you dropped", "Paying for software", "Competition",
  "Being the new person", "Starting over", "Doing it by hand first", "What makes a good teammate",
];

const CONCEPTS = [
  "Caching", "A load balancer", "A deadlock", "DNS", "A container", "A database index", "A race condition",
  "A message queue", "An API", "Encryption", "A Git branch", "Compound interest", "Inflation", "A virtual machine",
  "Eventual consistency", "A reverse proxy", "Garbage collection", "Rate limiting", "A hash function", "Kubernetes",
  "A memory leak", "Continuous integration", "Technical debt", "A transaction", "Latency and bandwidth", "Load shedding",
  "A process and a thread", "Replication", "An operating system", "Observability",
];

const OPENERS = [
  "The most useful thing I learned this week is…", "If I could redo one decision this month, I would…",
  "People often misunderstand my work because…", "I changed my mind about…", "The problem we should fix first is…",
  "I'm proudest of…", "What slows me down most is…", "The next thing I want to be good at is…",
  "I disagree with the usual advice that…", "A small habit that pays off is…", "The reason I got into this field is…",
  "When a project goes wrong, I usually…", "The best feedback I ever got was…", "What I need from my team is…",
  "In one year, I want to be able to say…", "The simplest way to explain my job is…", "I work best when…",
  "Something I keep putting off is…", "The trade-off nobody mentions is…", "If I had one more hour a day, I'd…",
  "The thing I'd tell a beginner is…", "What surprised me recently is…", "I know I'm ready when…",
  "The risk worth taking right now is…",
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

const anyOf = <T,>(list: readonly T[], not: T | undefined, random: () => number): T => {
  const rest = list.filter((x) => x !== not);
  return rest[Math.floor(random() * rest.length)];
};

// subjectOf is what a round is about, never the one just used.
export function subjectOf(game: Game, last: string | undefined, random = Math.random): string {
  if (game.about === "openers") return "";
  return anyOf(game.about === "word" ? WORDS : game.about === "topic" ? TOPICS : CONCEPTS, last, random);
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
