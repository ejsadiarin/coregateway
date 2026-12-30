import { LANDS, type Land, type Visit, kindOf } from "@/lib/sky";

// Which land Home's sky gets each time it is opened. Every opening is dealt
// a new one of another kind than the last, and none of the last many: this
// device remembers those.

const KEY = "core:home-sky";
// How many openings pass before a land may come round again.
export const APART = 20;

const isLand = (v: unknown): v is Land => LANDS.includes(v as Land);

function recent(): Land[] {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(kept) ? kept.filter(isLand).slice(0, APART) : [];
  } catch {
    return [];
  }
}

// dealVisit deals the next one. ?sky=city asks for a land, and ?sky=city-7
// for one exact scene, which is how a test or a bug report gets it back.
export function dealVisit(search = window.location.search): Visit {
  const [land, seed] = (new URLSearchParams(search).get("sky") ?? "").split("-");
  const random = Math.floor(Math.random() * 2 ** 31);
  if (isLand(land)) return { land, seed: /^\d{1,10}$/.test(seed ?? "") ? Number(seed) : random };
  const last = recent();
  // More are left than any one kind has, so another kind is always among them.
  const left = LANDS.filter((l) => !last.includes(l) && (last.length === 0 || kindOf(l) !== kindOf(last[0])));
  return { land: left[Math.floor(Math.random() * left.length)], seed: random };
}

// rememberVisit keeps a land once it has been shown, so what React renders
// and throws away doesn't count.
export function rememberVisit({ land }: Visit) {
  try {
    localStorage.setItem(KEY, JSON.stringify([land, ...recent().filter((l) => l !== land)].slice(0, APART)));
  } catch {
    // Without storage a land may come twice running.
  }
}
