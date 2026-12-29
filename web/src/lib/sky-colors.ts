import { type Land, STARTS, type TimeOfDay } from "@/lib/sky";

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

// Hulls, poles and stripes.
export const METAL = { body: "#46506f", roof: "#7480a3", stripe: "#d9534f" };

// Sails, tents and balloons, a little faded so the words stay the brightest.
export const PAINT = ["#b5524e", "#4678a3", "#4c8a76", "#c3c8d6", "#7d6099", "#c98549"];
export const LAVA = ["#ff6a3d", "#ffb35c", "#ffd98a"];
export const UFO = { hull: "#9aa3c4", dome: "#a8f0d8", beam: "#b8ffe6" };

const mix = (a: string, b: string, t: number) => {
  const at = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return `#${[0, 1, 2].map((i) => Math.round(at(a, i) + (at(b, i) - at(a, i)) * t).toString(16).padStart(2, "0")).join("")}`;
};

// How long one part of the day takes to turn into the next, centred on the
// hour it starts.
const TURN = 60;

// turning is the part of the day at a minute as the two it lies between, and
// how far from the first to the second: the same twice outside a turn.
function turning(minute: number): [TimeOfDay, TimeOfDay, number] {
  for (const [i, [start, time]] of STARTS.entries()) {
    const into = (minute - start + TURN / 2 + 1440) % 1440;
    if (into < TURN) return [STARTS[(i + STARTS.length - 1) % STARTS.length][1], time, into / TURN];
  }
  const time = [...STARTS].reverse().find(([start]) => minute >= start)![1];
  return [time, time, 0];
}

// skyAt is the sky's top, bottom and near land at a minute of the day: one
// part's colours, turning into the next over the hour around its start.
export function skyAt(minute: number): { top: string; bottom: string; near: string } {
  const [before, after, t] = turning(minute);
  return { top: mix(SKY[before][0], SKY[after][0], t), bottom: mix(SKY[before][1], SKY[after][1], t), near: mix(NEAR[before], NEAR[after], t) };
}

// Each land's own colours by full day, far to near, and what it gives the air
// at the horizon (coregateway#285): they are what makes one scene look
// nothing like the next.
const TONES: Record<Land, [far: string, mid: string, near: string, air: string]> = {
  hills: ["#8db0b4", "#5f9168", "#2f5f45", "#d5e8cf"],
  sea: ["#6d9dbb", "#2f7299", "#1b4d70", "#a8dbe8"],
  terraces: ["#86ae96", "#74b35c", "#3d7d3d", "#dcedae"],
  city: ["#98a0c0", "#626d98", "#363f66", "#efbda6"],
  peaks: ["#90a6ca", "#5e769e", "#2b4d5c", "#dbe8f8"],
  volcano: ["#9189ab", "#5d7d5f", "#2f553f", "#f7b189"],
  desert: ["#e0ae7e", "#cd8b52", "#98603b", "#fbd09c"],
  forest: ["#9cc0b2", "#4e8570", "#1d4a3f", "#d9ecca"],
  karst: ["#7cbcb6", "#3f8b7c", "#1d5f59", "#aeeadb"],
  clouds: ["#f3e6ee", "#d9c5de", "#a18fc6", "#ffc9b8"],
  islets: ["#c0b0dd", "#8a78b8", "#5a4b8c", "#f8c3df"],
  aurora: ["#c2dbec", "#93b9d6", "#5b87ad", "#c4ecf2"],
  fields: ["#aebf94", "#a184ca", "#6b4e9b", "#fbceb4"],
};
export const AURORA = ["#6df0b4", "#58c7e8", "#b48cf2"];

// How much of its colour the hour takes from a land.
const DIM: Record<TimeOfDay, number> = { late: 0.74, morning: 0.36, midday: 0.12, afternoon: 0.2, dusk: 0.52, night: 0.64 };

export interface Tones {
  far: string;
  mid: string;
  near: string;
  // The houses and trees standing on it.
  dark: string;
  // Anything with a colour of its own, in this light.
  paint: (hex: string) => string;
  // The sky over it.
  top: string;
  bottom: string;
}

// tonesOf is a land's colours at a minute of the day, under snow or not, and
// under a grey sky or a clear one.
export function tonesOf(land: Land, minute: number, { snowy = false, grey = false } = {}): Tones {
  const [before, after, t] = turning(minute);
  const sky = skyAt(minute);
  const dim = DIM[before] + (DIM[after] - DIM[before]) * t;
  const lit = (hex: string, more = 0) => {
    const base = snowy ? mix(hex, SNOW, 0.45) : grey ? mix(hex, "#7b8494", 0.35) : hex;
    return mix(base, sky.near, Math.min(1, dim + more));
  };
  const [far, mid, near, air] = TONES[land];
  const breath = (grey ? 0.16 : 0.42) * (1 - dim) + 0.06;
  return {
    far: mix(lit(far), sky.bottom, 0.3),
    mid: lit(mid),
    near: lit(near),
    dark: lit(near, (1 - dim) * 0.6),
    paint: (hex) => mix(hex, sky.near, dim * 0.6),
    top: mix(sky.top, air, breath * 0.2),
    bottom: mix(sky.bottom, air, breath),
  };
}

// The ground under the Status page's star chart, far to near.
export const RIDGE = { far: "#1d1f3d", mid: "#131530", near: "#090b18" };
