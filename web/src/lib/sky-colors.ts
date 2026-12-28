import { STARTS, type TimeOfDay } from "@/lib/sky";

// The colours of drawn skies (DESIGN §7): an illustration has its own light,
// the same in every theme, so these are not theme tokens. Nothing else in the
// app may use them.
export const NIGHT = { top: "#070a16", middle: "#141a33", bottom: "#2b2c4e" };
export const STAR = { bright: "#fff4d6", soft: "#cfd8ff", line: "#9fb0ea", glow: "#ffdf9a" };
export const SKY_TEXT = "#f3efe4";

// The sky's top and bottom through the day.
export const SKY: Record<TimeOfDay, [string, string]> = {
  late: ["#070a16", "#1d2747"],
  morning: ["#39556f", "#c98a6b"],
  midday: ["#2272b0", "#9cc8dc"],
  afternoon: ["#2f6690", "#7fa8bd"],
  dusk: ["#2d3561", "#c9745a"],
  night: ["#141a33", "#4a3b5c"],
};

// The far land is a haze over the sky; the near land holds the words, so it
// stays dark at every hour. SkyScene sets it as --land.
export const LAND = { far: "#0b0f18", near: "var(--land)" };
export const NEAR: Record<TimeOfDay, string> = {
  late: "#070a11",
  morning: "#1f222b",
  midday: "#0f2a3a",
  afternoon: "#122630",
  dusk: "#1b1628",
  night: "#0a0c15",
};
export const LIGHT = { moon: "#f3ead7", sun: "#ffe2ae", dawn: "#f2a07b", lamp: "#ffd08a", lampGlow: "#ffbf6b", firefly: "#e9f59a", water: "#dfe9ff" };

// What moves over the sky (coregateway#246, #248): snow, cooler than the
// stars or by night it reads as more of them; lights, fireworks and
// confetti; Valentine's; Halloween; and leaves off the ground.
export const SNOW = "#eef4ff";
export const FESTIVE = ["#ff7a6b", "#ffd08a", "#86dfa0", "#9dbcff"];
export const HEARTS = ["#ff7a8f", "#ffa3b5", "#f2566f", "#ffd3da"];
export const SPOOKY = { batByNight: "#8573bd", batByDay: "#1b1628", ghost: "#f3f1fb", pumpkin: "#ef8433", pumpkinRib: "#b9541d", glow: "#ffd76b" };
export const LEAVES = ["#8fcf7a", "#c3d977", "#e9b45f"];
export const CAKE = { sponge: "#f2d3b0", icing: "#ffb3c7", plate: "#dfe9ff" };

// The jeepney on a wide screen's road; its red is the lighthouse's too.
export const JEEP = { body: "#46506f", roof: "#7480a3", stripe: "#d9534f" };

// What drives by, its paint a little faded so the words stay the brightest.
export const PAINT = ["#b5524e", "#4678a3", "#4c8a76", "#c3c8d6", "#7d6099", "#c98549"];
export const TAXI = "#e3b040";
// The animals: dark hides light enough to tell from the ground at night.
export const HIDE = { carabao: "#565c74", horn: "#c9c6bd", deer: "#94704f", camel: "#b08d63", wool: "#d9dbe4", cat: "#c98549", dog: "#a98a68" };
export const LAVA = ["#ff6a3d", "#ffb35c", "#ffd98a"];
export const UFO = { hull: "#9aa3c4", dome: "#a8f0d8", beam: "#b8ffe6" };

const mix = (a: string, b: string, t: number) => {
  const at = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
};

// How long one part of the day takes to turn into the next, centred on the
// hour it starts.
const TURN = 60;

// skyAt is the sky's top, bottom and near land at a minute of the day: one
// part's colours, turning into the next over the hour around its start.
export function skyAt(minute: number): { top: string; bottom: string; near: string } {
  for (const [i, [start, time]] of STARTS.entries()) {
    const before = STARTS[(i + STARTS.length - 1) % STARTS.length][1];
    const into = (minute - start + TURN / 2 + 1440) % 1440;
    if (into < TURN) {
      const t = into / TURN;
      return { top: mix(SKY[before][0], SKY[time][0], t), bottom: mix(SKY[before][1], SKY[time][1], t), near: mix(NEAR[before], NEAR[time], t) };
    }
  }
  const time = [...STARTS].reverse().find(([start]) => minute >= start)![1];
  return { top: SKY[time][0], bottom: SKY[time][1], near: NEAR[time] };
}

// The ground under the Status page's star chart, far to near.
export const RIDGE = { far: "#1d1f3d", mid: "#131530", near: "#090b18" };
