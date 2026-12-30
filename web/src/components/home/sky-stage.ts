import { type Land, isRoom, isVillage, isWild } from "@/lib/sky";
import { ground, lightsOf, shoreOf } from "./sky-land";
import { stageOf, storyLights } from "./story-land";
import * as village from "./village-land";

// What each kind of scene in Home's sky answers alike: how high its ground
// is, and where the five lights that count quests stand.

// groundOf is how high the near land stands at x. A room's is its floor.
export function groundOf(land: Land, x: number, w: number, h: number): number {
  if (isWild(land)) return ground(land, x, w, h);
  if (isVillage(land)) return village.ground(land, x, w, h);
  // Outside a room is all sky.
  return isRoom(land) ? h : stageOf(land, w, h).y;
}

// openTo is how far right open water reaches where the scene has some.
export const openTo = (land: Land, w: number) => (isVillage(land) ? village.shoreOf(w) : shoreOf(w));

export function spotsOf(land: Land, w: number, h: number): { x: number; y: number; size: number }[] {
  return isWild(land) ? lightsOf(land, w, h) : isVillage(land) ? village.village(land, w, h) : storyLights(land, w, h);
}
