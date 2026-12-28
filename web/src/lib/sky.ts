import { hash, pickOfDay, seeded } from "@/lib/daily";
import { BIRTHDAY_GREETING, HOLIDAYS } from "@/lib/holiday";

// Home's sky (coregateway#210): the time of day, the weather, and the scene
// a visit gets. Pure: which land and seed a visit is dealt is sky-visit.ts.

export type TimeOfDay = "late" | "morning" | "midday" | "afternoon" | "dusk" | "night";
export type Sky = "clear" | "cloud" | "fog" | "drizzle" | "rain" | "storm" | "snow";
export const LANDS = ["hills", "sea", "terraces", "rooftops", "city", "peaks", "volcano", "bay", "desert"] as const;
export type Land = (typeof LANDS)[number];
export type Rain = "drizzle" | "steady" | "slanting";
// What passes over the land, over the water or through the air.
export type Detail =
  | "train" | "steam" | "cablecar" | "caravan"
  | "boat" | "sailboat" | "ferry" | "whale"
  | "birds" | "geese" | "kite" | "plane" | "balloons" | "blimp" | "helicopter" | "glider" | "lanterns"
  | "satellite" | "comet" | "ufo" | "fireflies" | "lightning";
export type Vehicle = "jeepney" | "car" | "taxi" | "bus" | "van" | "truck" | "tricycle" | "motorbike" | "bicycle";
export type Critter = "carabao" | "sheep" | "deer" | "camel" | "cat" | "dog";

export function timeOfDay(hour: number): TimeOfDay {
  if (hour < 5) return "late";
  if (hour < 10) return "morning";
  if (hour < 14) return "midday";
  if (hour < 17) return "afternoon";
  if (hour < 19) return "dusk";
  return "night";
}

// Where each part of the day starts, in minutes since midnight.
export const STARTS: [number, TimeOfDay][] = [
  [0, "late"], [300, "morning"], [600, "midday"], [840, "afternoon"], [1020, "dusk"], [1140, "night"],
];

// The sun's hours when the place isn't known, in minutes since midnight.
export const PLAIN_DAY = { rise: 300, set: 1140 };

// orbAt is where the sun or the moon stands at a minute of the day, as
// shares of the sky's width and height, given the minutes the sun rises and
// sets. Both rise on the left, as Home's day line reads, and set on the
// right behind the village; the sun is highest halfway between. through is
// how far along its day or night it is, as the day line shows it.
export function orbAt(minute: number, day = PLAIN_DAY): { x: number; y: number; through: number; moon: boolean } {
  const light = (day.set - day.rise + 1440) % 1440 || 1440;
  const t = ((minute - day.rise + 1440) % 1440) / light;
  // A little past each end the sun is still just under the horizon, so it
  // sinks out of sight rather than turning into the moon.
  const below = 0.06;
  if (t <= 1 + below || t >= (1440 / light) - below) {
    const s = t > 1 + below ? t - 1440 / light : t;
    return { x: 0.14 + 0.72 * s, y: 0.46 - 0.32 * Math.sin(Math.PI * s), through: s, moon: false };
  }
  const dark = 1440 - light;
  const n = (((minute - day.set + 1440) % 1440) - below * light) / (dark - 2 * below * light);
  return { x: 0.18 + 0.64 * n, y: 0.4 - 0.18 * Math.sin(Math.PI * n), through: ((minute - day.set + 1440) % 1440) / dark, moon: true };
}

export const isDark = (time: TimeOfDay) => time === "night" || time === "late";
export const isWet = (sky: Sky | undefined) => sky === "drizzle" || sky === "rain" || sky === "storm";

// skyOf reads a WMO weather code, as Open-Meteo gives it.
export function skyOf(code: number): Sky {
  if (code <= 1) return "clear";
  if (code <= 3) return "cloud";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "storm";
  if (code >= 61 && code <= 82) return "rain";
  return "cloud";
}

// A visit is one opening of Home: the land it was dealt, and the seed that
// settles everything else about it.
export interface Visit {
  land: Land;
  seed: number;
}

export interface Scene extends Visit {
  // How rain falls, when it does.
  rain: Rain;
  details: Detail[];
  // Along the road, one after another.
  traffic: Vehicle[];
  critter?: Critter;
}

export const hasWater = (land: Land) => land === "sea" || land === "bay";
export const isTown = (land: Land) => land === "city" || land === "bay" || land === "rooftops";

const TRAFFIC: Record<"town" | "country" | "far", Vehicle[]> = {
  town: ["taxi", "bus", "car", "van", "motorbike", "bicycle", "jeepney"],
  country: ["jeepney", "tricycle", "truck", "car", "bicycle", "motorbike"],
  far: ["car", "truck", "motorbike", "van", "bus"],
};
const CRITTERS: Record<Land, Critter[]> = {
  hills: ["sheep", "dog"],
  sea: ["dog"],
  terraces: ["carabao"],
  rooftops: ["cat"],
  city: ["dog", "cat"],
  peaks: ["deer"],
  volcano: ["carabao", "sheep"],
  bay: [],
  desert: ["camel"],
};

// sceneOf is what a visit shows in this light and weather: one thing on the
// rails or the water, two in the air, and what is on the road, each drawn
// from all that belong there.
export function sceneOf({ land, seed }: Visit, time: TimeOfDay, sky?: Sky): Scene {
  // Each choice has its own source, so the weather coming in changes only
  // what it has to.
  const deal = <T,>(from: readonly T[], count: number, name: string): T[] => {
    const random = seeded(hash(`${name}:${seed}`));
    const left = [...from];
    return Array.from({ length: Math.min(count, left.length) }, () => left.splice(Math.floor(random() * left.length), 1)[0]);
  };
  const dark = isDark(time);
  const dry = !isWet(sky) && sky !== "snow";
  const starry = dark && (sky === undefined || sky === "clear");

  const passing: Detail[] = hasWater(land)
    ? land === "sea" ? ["boat", "sailboat", "whale", "ferry"] : ["ferry", "sailboat"]
    : land === "peaks" ? ["cablecar"]
    : land === "desert" ? ["caravan", "steam"]
    : ["train", "steam"];
  const aloft: Detail[] = [];
  if (dry && sky !== "fog") {
    aloft.push("helicopter", "plane");
    if (isTown(land)) aloft.push("blimp");
    if (dark) {
      aloft.push("lanterns");
      if (starry) aloft.push("satellite", "comet");
      // Rare, so it is a find.
      if (starry && seed % 4 === 0) aloft.push("ufo");
    } else {
      aloft.push("balloons", "geese", "birds");
      if (time === "dusk") aloft.push("lanterns");
      else if (!hasWater(land)) aloft.push("kite");
      if (!isTown(land)) aloft.push("glider");
    }
  } else if (sky === "fog" && !dark) aloft.push("birds");

  const details = sky === "storm" ? [] : [...deal(passing, 1, "passing"), ...deal(aloft, 2, "aloft")];
  if (sky === "storm" || (sky === "rain" && dark)) details.push("lightning");
  if (dry && (dark || time === "dusk") && !isTown(land) && land !== "desert") details.push("fireflies");

  return {
    land,
    seed,
    rain: sky === "drizzle" ? "drizzle" : sky === "storm" || seeded(hash(`rain:${seed}`))() < 0.4 ? "slanting" : "steady",
    details,
    traffic: deal(TRAFFIC[isTown(land) ? "town" : land === "peaks" || land === "desert" ? "far" : "country"], 3, "traffic"),
    critter: deal(CRITTERS[land], 1, "critter")[0],
  };
}

export const HOUSES = 5;

// litWindows is how many of the village's windows are lit: a share of the
// quests cleared. The first cleared lights one, and only all of them light
// every one.
export function litWindows(cleared: number, total: number): number {
  if (total === 0 || cleared === 0) return 0;
  if (cleared >= total) return HOUSES;
  return Math.min(HOUSES - 1, Math.max(1, Math.round((cleared / total) * HOUSES)));
}

type Lines = [string, string, ...string[]];

const PLAIN: Record<TimeOfDay, Lines> = {
  late: ["Still up, night owl?", "The house is asleep", "Late, and quiet"],
  morning: ["Good morning", "A fresh page", "Start with one thing"],
  midday: ["Halfway through the day", "Lunch, then one more", "Midday. Keep going"],
  afternoon: ["Good afternoon", "Half the day is yours", "Keep it moving"],
  dusk: ["The light is going", "Evening comes in", "One more good hour"],
  night: ["Good evening", "Time to wind down", "The day is closing"],
};

const BY_SKY: Partial<Record<Sky, Record<TimeOfDay, Lines>>> = {
  clear: {
    late: ["A moonlit session", "Stars out, house quiet", "Clear and very late"],
    morning: ["Clear morning, fresh start", "Sun's up. So are you", "Blue sky, first coffee"],
    midday: ["Sun's high. Keep going", "Bright noon, clear head", "High sun, steady pace"],
    afternoon: ["Bright afternoon ahead", "Good light to work by", "Sun out, head down"],
    dusk: ["Gold light, last push", "A clear end to the day", "The sky is showing off"],
    night: ["A clear night to wind down", "Stars are out", "Quiet sky tonight"],
  },
  cloud: {
    late: ["Soft clouds, late hour", "Still up, night owl?", "The moon is hiding"],
    morning: ["Slow grey morning", "Grey sky, warm coffee", "Soft light this morning"],
    midday: ["A soft grey midday", "Clouds over, carry on", "Mild noon, good focus"],
    afternoon: ["A quiet afternoon", "Clouds in, focus on", "Cool and steady"],
    dusk: ["A soft end to the day", "Clouds catching the light", "Evening, gently"],
    night: ["A soft, cloudy evening", "No stars, no rush", "Clouds over, lamps on"],
  },
  fog: {
    late: ["Fog at the window", "The world is muffled", "Late, in the fog"],
    morning: ["Fog this morning", "Start slow, it's foggy", "The hills are hiding"],
    midday: ["Still hazy at noon", "The fog is lingering", "A muffled midday"],
    afternoon: ["Still foggy out", "One step at a time", "Soft edges today"],
    dusk: ["Fog rolling in", "Lamps in the fog", "A hazy evening"],
    night: ["Fog over the lamps", "A hushed evening", "Foggy. Stay in"],
  },
  rain: {
    late: ["Late night, soft rain", "Rain on the roof", "Only rain is awake"],
    morning: ["Rainy morning, warm start", "Rain first, then coffee", "Let it rain. Begin"],
    midday: ["Rainy noon, warm lunch", "Midday rain, dry desk", "Rain at noon. Carry on"],
    afternoon: ["Rain outside, focus inside", "Good rain to work to", "Wet streets, dry desk"],
    dusk: ["Rain at the day's end", "Streetlights in the rain", "Evening rain"],
    night: ["Rain on the window tonight", "A night for staying in", "Rain, lamp, quiet"],
  },
  storm: {
    late: ["Thunder, far and late", "Storm out, you in", "Loud sky tonight"],
    morning: ["Storm this morning", "Thunder before coffee", "Stay in, start here"],
    midday: ["Thunder at noon", "Storm out, lunch in", "Loud sky, calm desk"],
    afternoon: ["Storm out, calm in", "Thunder this afternoon", "Let the sky shout"],
    dusk: ["Storm at sundown", "Thunder rolling in", "Dark early today"],
    night: ["Stormy. Stay in", "Thunder tonight", "Let the storm pass"],
  },
  snow: {
    late: ["Snow, and no sound", "Late snow falling", "The snow is awake"],
    morning: ["Snow this morning", "White out there", "Warm hands first"],
    midday: ["Snow at midday", "Bright snow, cold air", "Snowy noon, warm lunch"],
    afternoon: ["Snow all afternoon", "Cold out, warm in", "Soft snow today"],
    dusk: ["Blue snow, evening", "Snow in the last light", "Cold night coming"],
    night: ["Snow tonight", "Snow under the lamps", "Stay warm tonight"],
  },
};

const CLEARED: Record<TimeOfDay, Lines> = {
  late: ["All clear. Go to sleep", "Every window is lit", "Done. Rest now"],
  morning: ["All clear before ten", "Done already. Nice", "The day is all yours"],
  midday: ["All clear by lunch", "Done by noon. Nice", "The afternoon is yours"],
  afternoon: ["All clear. Day's yours", "Nothing left to chase", "Every quest, done"],
  dusk: ["All clear by sundown", "Done before dark", "Every window is lit"],
  night: ["All clear. Good work", "Every window is lit", "Done. Look up"],
};

// greetingOf is Home's greeting: rules over the time, the weather and the
// quests left. Each must fit two lines beside the village on a 360px phone
// (sky.test.ts holds their length).
export function greetingOf(now: { date: string; time: TimeOfDay; sky?: Sky; cleared: number; total: number; holiday?: string }): string {
  const { date, time, total, cleared } = now;
  const sky = now.sky === "drizzle" ? "rain" : now.sky;
  if (total > 0 && cleared >= total) return CLEARED[time][pickOfDay(date, CLEARED[time].length, `cleared:${time}`)];
  if (now.holiday) return now.holiday;
  if (total - cleared === 1 && total > 1 && isDark(time)) return time === "late" ? "One left. Or sleep" : "One quest left tonight";
  const lines = (sky && BY_SKY[sky]?.[time]) ?? PLAIN[time];
  return lines[pickOfDay(date, lines.length, `greeting:${time}`)];
}

export const allGreetings = (): string[] => [
  ...[PLAIN, CLEARED, ...Object.values(BY_SKY)].flatMap((by) => Object.values(by).flat()),
  ...HOLIDAYS.flatMap((h) => Object.values(h.greetings)),
  BIRTHDAY_GREETING,
  "One left. Or sleep",
  "One quest left tonight",
];

export const SKY_WORDS: Record<Sky, string> = {
  clear: "clear", cloud: "cloudy", fog: "foggy", drizzle: "drizzling", rain: "raining", storm: "storming", snow: "snowing",
};

// weatherText is the line under the greeting. It suggests moving indoors
// only when it is wet and a body quest is still open.
export function weatherText(w: { temperature: number; sky: Sky }, city: string, bodyLeft: boolean): string {
  const now = `${Math.round(w.temperature)}° and ${SKY_WORDS[w.sky]} in ${city}`;
  return bodyLeft && (isWet(w.sky) || w.sky === "snow") ? `${now}. Move indoors today` : now;
}
