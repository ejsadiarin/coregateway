import { hash, pickOfDay, seeded } from "@/lib/daily";
import { BIRTHDAY_GREETING, HOLIDAYS } from "@/lib/holiday";

// Home's sky (coregateway#210): the time of day, the weather, and the scene
// a date gets. Pure, so a day always looks the same on every visit, and
// never like the day before.

export type TimeOfDay = "late" | "morning" | "midday" | "afternoon" | "dusk" | "night";
export type Sky = "clear" | "cloud" | "fog" | "drizzle" | "rain" | "storm" | "snow";
export type Land = "hills" | "sea" | "terraces" | "rooftops";
export type Rain = "drizzle" | "steady" | "slanting";
export type Detail = "train" | "boat" | "fireflies" | "birds" | "lightning" | "kite" | "plane";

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

const LANDS: Land[] = ["hills", "sea", "terraces", "rooftops"];

export interface Scene {
  land: Land;
  // How rain falls, when it does.
  rain: Rain;
  detail: Detail;
  // All that belong there: a wide screen has room for them.
  details: Detail[];
  // Places the small things: stars, clouds, rooftops.
  seed: number;
}

// sceneOf is the scene a date gets in this light and weather. The land turns
// over daily, so no two days in a row share a scene; the one live detail is
// any that belongs there.
export function sceneOf(date: string, time: TimeOfDay, sky?: Sky): Scene {
  const land = LANDS[pickOfDay(date, LANDS.length, "land")];
  const fits: Detail[] = [];
  if (sky === "storm" || (sky === "rain" && isDark(time))) fits.push("lightning");
  if (land === "sea") fits.push("boat");
  else fits.push("train");
  const dry = !isWet(sky) && sky !== "snow";
  if (dry) fits.push(isDark(time) || time === "dusk" ? "fireflies" : "birds");
  // Late morning to mid-afternoon: something high in the sky.
  if (dry && sky !== "fog" && (time === "midday" || time === "afternoon")) {
    fits.push("plane");
    if (land !== "sea") fits.push("kite");
  }
  const random = seeded(hash(`detail:${date}`));
  const details: Detail[] = sky === "storm" ? ["lightning"] : fits;
  return {
    land,
    rain: sky === "drizzle" ? "drizzle" : sky === "storm" || random() < 0.4 ? "slanting" : "steady",
    detail: details[Math.floor(random() * details.length)],
    details,
    seed: hash(`scene:${date}`),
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
