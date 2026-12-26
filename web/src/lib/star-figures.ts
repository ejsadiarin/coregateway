// The real constellations drawn faintly behind the owner's own on the Status
// page (coregateway#256), those that stand in the evening sky of the season.
// Points are in a box of 100 by 100; lines join them by index.

export interface Figure {
  name: string;
  // x, y and how bright: 1 is the brightest.
  stars: [number, number, number][];
  lines: number[][];
}

const ORION: Figure = {
  name: "Orion",
  stars: [[28, 22, 1], [66, 18, 0.8], [40, 52, 0.7], [48, 49, 0.7], [56, 46, 0.7], [34, 88, 0.6], [74, 82, 1], [47, 8, 0.4], [44, 66, 0.5]],
  lines: [[0, 7, 1, 4, 3, 2, 0], [2, 5, 6, 4], [3, 8]],
};
const TAURUS: Figure = {
  name: "Taurus",
  stars: [[52, 58, 1], [44, 52, 0.5], [60, 66, 0.5], [68, 60, 0.5], [6, 26, 0.7], [14, 8, 0.6], [92, 78, 0.5]],
  lines: [[4, 0, 2, 3, 6], [5, 1, 2]],
};
const CASSIOPEIA: Figure = {
  name: "Cassiopeia",
  stars: [[4, 34, 0.7], [28, 62, 0.8], [50, 38, 1], [72, 68, 0.9], [96, 32, 0.8]],
  lines: [[0, 1, 2, 3, 4]],
};
const LEO: Figure = {
  name: "Leo",
  stars: [[78, 72, 1], [77, 52, 0.5], [68, 40, 0.8], [70, 24, 0.5], [82, 14, 0.5], [90, 22, 0.5], [30, 40, 0.7], [6, 60, 0.9], [32, 62, 0.6]],
  lines: [[5, 4, 3, 2, 1, 0, 8, 7, 6, 2], [6, 8]],
};
const DIPPER: Figure = {
  name: "Big Dipper",
  stars: [[4, 30, 0.8], [22, 24, 0.9], [38, 36, 0.8], [54, 46, 0.6], [60, 68, 0.8], [90, 70, 0.8], [94, 42, 1]],
  lines: [[0, 1, 2, 3, 4, 5, 6, 3]],
};
const CRUX: Figure = {
  name: "Southern Cross",
  stars: [[48, 10, 0.8], [54, 92, 1], [14, 54, 0.9], [84, 38, 0.7], [70, 64, 0.4]],
  lines: [[0, 1], [2, 3]],
};
const SCORPIUS: Figure = {
  name: "Scorpius",
  stars: [[84, 10, 0.6], [90, 24, 0.7], [90, 38, 0.6], [68, 32, 1], [60, 44, 0.5], [54, 64, 0.6], [50, 82, 0.6], [32, 92, 0.6], [14, 84, 0.6], [12, 68, 0.9]],
  lines: [[0, 1, 2], [1, 3, 4, 5, 6, 7, 8, 9]],
};
const CYGNUS: Figure = {
  name: "Cygnus",
  stars: [[20, 14, 1], [38, 34, 0.7], [60, 58, 0.5], [84, 88, 0.7], [14, 60, 0.6], [70, 14, 0.6]],
  lines: [[0, 1, 2, 3], [4, 1, 5]],
};

// By quarter, starting with December.
const SEASONS: [Figure, Figure][] = [
  [TAURUS, ORION],
  [LEO, DIPPER],
  [CYGNUS, SCORPIUS],
  [CASSIOPEIA, CYGNUS],
];

// figuresOf is the two constellations of a date's season. The Southern Cross
// takes the Dipper's place in May, when it stands highest.
export function figuresOf(date: string): [Figure, Figure] {
  const month = Number(date.slice(5, 7));
  if (month === 5) return [LEO, CRUX];
  return SEASONS[Math.floor((month % 12) / 3)];
}
