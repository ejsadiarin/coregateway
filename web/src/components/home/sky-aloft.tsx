import type { CSSProperties, ReactNode } from "react";
import { seeded } from "@/lib/daily";
import { type Detail, type Scene, isVillage } from "@/lib/sky";
import { FESTIVE, METAL, LAND, LIGHT, PAINT, STAR, UFO } from "@/lib/sky-colors";
import { isWide } from "./sky-land";

// What a visit may have up in Home's sky: one thing, or two over a village
// (sceneOf in lib/sky.ts). Each answers a tap (sky-play.tsx).

interface Up {
  w: number;
  h: number;
  seed: number;
  lights: boolean;
  // Where in the sky it starts: from this share of the width, and how far
  // down.
  near: number;
  down: number;
}

// Crossing takes something across the sky for ever, from its own place at
// first, which is also where it rests when nothing moves.
export function Crossing({ w, x, y, pace, left, room = 80, children }: { w: number; x: number; y: number; pace: number; left?: boolean; room?: number; children: ReactNode }) {
  const way = w + room * 2;
  const [from, to] = left ? [w + room - x, -room - x] : [-room - x, w + room - x];
  const style = { "--from": `${from}px`, "--to": `${to}px`, animationDuration: `${way / pace}s`, animationDelay: `${-(Math.abs(from) / pace)}s` } as CSSProperties;
  return (
    <g className="sky-cross" style={style}>
      <g transform={`translate(${x} ${y})`}>{children}</g>
    </g>
  );
}

const Blink = ({ x, y, colour, seconds, late = 0 }: { x: number; y: number; colour: string; seconds: number; late?: number }) => (
  <circle className="sky-blink" style={{ animationDuration: `${seconds}s`, animationDelay: `${late}s` }} cx={x} cy={y} r="1.5" fill={colour} />
);

// Two hot-air balloons, the nearer one larger and faster. By dusk their
// burners glow.
function Balloons({ w, h, seed, lights, near }: Up) {
  const random = seeded(seed + 21);
  const first = Math.floor(random() * FESTIVE.length);
  return [
    { x: near + random() * 0.12, y: 0.22, size: 1.05, pace: 6 },
    { x: near + 0.16 + random() * 0.1, y: 0.13, size: 0.66, pace: 5 },
  ].map((b, i) => (
    <Crossing key={i} w={w} x={b.x * w} y={b.y * h} pace={b.pace}>
      <g className="sky-bob" style={{ animationDuration: `${8 + i * 3}s` }}>
        <g data-touch="balloon" transform={`scale(${b.size})`}>
          {lights && <circle className="sky-flicker" cy="2" r="24" fill="url(#lamp-glow)" />}
          <path d="M0-20C15-20 19-9 17-1C15 7 7 12 4 18H-4C-7 12-15 7-17-1C-19-9-15-20 0-20Z" fill={FESTIVE[(first + i) % FESTIVE.length]} />
          <path d="M0-20C6-15 7-6 6-1C5 8 2 12 1.6 18H-1.6C-2 12-5 8-6-1C-7-6-6-15 0-20Z" fill={STAR.bright} opacity="0.75" />
          <path d="M-17.4-4Q0 3 17.4-4L17-1Q0 6-17-1Z" fill={PAINT[(first + i) % PAINT.length]} opacity="0.7" />
          <path d="M-3.6 18L-2.6 24M3.6 18L2.6 24" stroke={LAND.near} strokeWidth="0.6" />
          <path d="M-3.4 24H3.4L2.8 29H-2.8Z" fill={LAND.near} />
        </g>
      </g>
    </Crossing>
  ));
}

function Blimp({ w, h, seed, lights, near, down }: Up) {
  const random = seeded(seed + 22);
  return (
    <Crossing w={w} x={(near + random() * 0.2) * w} y={h * (0.15 + down)} pace={9} left>
      <g className="sky-bob" style={{ animationDuration: "9s" }}>
        <g data-touch="blimp">
          <path d="M22-4L36-12V-3L34 0L36 3V12L22 4Z" fill={FESTIVE[0]} opacity="0.85" />
          <ellipse rx="32" ry="11" fill={STAR.soft} />
          <path d="M-31.4-2Q0-5 31.4-2V2Q0 5-31.4 2Z" fill={PAINT[Math.floor(random() * 3)]} />
          <path d="M-8 10H8L6 15H-6Z" fill={METAL.body} />
          {lights && <path d="M-5 11.4H-2V13.4H-5ZM0 11.4H3V13.4H0Z" fill={LIGHT.lamp} />}
          <Blink x={-32} y={0} colour={FESTIVE[2]} seconds={2.4} />
          <Blink x={35} y={-11} colour={FESTIVE[0]} seconds={2.4} late={-1.2} />
        </g>
      </g>
    </Crossing>
  );
}

function Helicopter({ w, h, seed, lights, near, down }: Up) {
  const random = seeded(seed + 23);
  return (
    <Crossing w={w} x={(near + random() * 0.2) * w} y={h * (0.2 + down)} pace={24} left>
      <g className="sky-bob">
        <g data-touch="helicopter">
          {lights && <path d="M-9 4L-30 40H4Z" fill={LIGHT.lamp} opacity="0.12" />}
          <path d="M-13 0Q-13-7-4-7H6Q9-7 10-3L27-5V-9H30V0L10 3Q8 6 3 6H-7Q-13 6-13 0Z" fill={PAINT[Math.floor(random() * PAINT.length)]} />
          <path d="M-11.6-.4Q-11.4-5-5-5V-.4Z" fill={lights ? LIGHT.lamp : LIGHT.water} opacity="0.85" />
          <path d="M-9 9.4H8M-5 6V9.4M4 6V9.4M0-7V-10.4" stroke={METAL.roof} strokeWidth="1.2" strokeLinecap="round" />
          <path className="sky-rotor" d="M-21-10.6H21" stroke={STAR.soft} strokeWidth="1.3" strokeLinecap="round" />
          <Blink x={29} y={-9} colour={FESTIVE[0]} seconds={1.8} />
        </g>
      </g>
    </Crossing>
  );
}

function Glider({ w, h, seed, near, down }: Up) {
  const random = seeded(seed + 24);
  const colour = FESTIVE[Math.floor(random() * FESTIVE.length)];
  return (
    <Crossing w={w} x={(near + random() * 0.2) * w} y={h * (0.12 + down)} pace={8}>
      <g className="sky-sway">
        <g data-touch="glider">
          <path d="M-20 2Q0-17 20 2Q0-8-20 2Z" fill={colour} />
          <path d="M-7-5.6Q0-7.4 7-5.6L6-3Q0-4-6-3Z" fill={STAR.bright} opacity="0.8" />
          <path d="M-18 1L0 21L18 1M-7-3L0 21L7-3" fill="none" stroke={LAND.near} strokeWidth="0.5" opacity="0.8" />
          <circle cy="20" r="2" fill={LAND.near} />
          <path d="M0 22V27L4 29" fill="none" stroke={LAND.near} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </g>
      </g>
    </Crossing>
  );
}

// A loose flock that flaps, glides and crosses the sky. Each bird beats in
// its own time, so they never move as one.
function Birds({ w, h, seed }: Up) {
  const random = seeded(seed + 4);
  return (
    <Crossing w={w} x={w * (seed % 2 ? 0.22 : 0.72)} y={h * 0.21} pace={15}>
      <g data-touch="birds">
        {[[0, 0], [-17, 9], [-15, -9], [-33, 18], [-31, -16]].map(([x, y], i) => {
          const beat = 2.6 + random() * 0.9;
          const size = 1.15 - i * 0.06;
          return (
            <g key={i} transform={`translate(${x} ${y}) scale(${size})`}>
              <g className="sky-bob" style={{ animationDelay: `${-random() * 5}s`, animationDuration: `${4 + random() * 2}s` }}>
                <g className="sky-flap" style={{ animationDelay: `${-random() * beat}s`, animationDuration: `${beat}s` }}>
                  <path d="M-7.5-3.4Q-4-5.2 0 0Q4-5.2 7.5-3.4" fill="none" stroke={LAND.near} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
                </g>
                <path d="M-1.4-.4Q1 .9 3.4.1Q1-.9-1.4-.4Z" fill={LAND.near} stroke={LAND.near} strokeWidth="0.6" />
              </g>
            </g>
          );
        })}
      </g>
    </Crossing>
  );
}

// Geese on their way somewhere, in a V.
function Geese({ w, h, seed, near, down }: Up) {
  const random = seeded(seed + 25);
  return (
    <Crossing w={w} x={w * (near + random() * 0.2)} y={h * (0.17 + down)} pace={17}>
      <g data-touch="birds">
        {[0, 1, 1, 2, 2, 3, 3].map((back, i) => {
          const side = i % 2 ? 1 : -1;
          const beat = 1.9 + random() * 0.3;
          return (
            <g key={i} transform={`translate(${-back * 15} ${back * side * 8}) scale(0.82)`}>
              <g className="sky-flap" style={{ animationDuration: `${beat}s`, animationDelay: `${-random() * beat}s` }}>
                <path d="M-7-3Q-3.6-4.8 0 0Q3.6-4.8 7-3" fill="none" stroke={LAND.near} strokeWidth="1.7" strokeLinecap="round" />
              </g>
              <path d="M-3 0H4.5" stroke={LAND.near} strokeWidth="1.5" strokeLinecap="round" />
            </g>
          );
        })}
      </g>
    </Crossing>
  );
}

// A plane far up, right to left: a trail behind it by day, its lights by
// night.
function Plane({ w, h, seed, lights, near, down }: Up) {
  const random = seeded(seed + 26);
  return (
    <Crossing w={w} x={w * (near + random() * 0.2)} y={h * (0.1 + down)} pace={11} left room={160}>
      <defs>
        <linearGradient id="plane-trail">
          <stop offset="0" stopColor="#fff" stopOpacity={lights ? 0.2 : 0.55} />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect x="5" y="-0.9" width="150" height="1.8" rx="0.9" fill="url(#plane-trail)" />
      <g data-touch="plane">
        <path d="M-9 0L6-1.4V1.4ZM-1 0L4-6.4H6.4L4.4 0L6.4 6.4H4ZM5 0L8-3H9V3H8Z" fill={lights ? METAL.roof : LAND.near} opacity="0.9" />
        {lights && (
          <>
            <Blink x={5} y={-6} colour={FESTIVE[0]} seconds={1.9} />
            <Blink x={5} y={6} colour={FESTIVE[2]} seconds={1.9} late={-0.95} />
          </>
        )}
      </g>
    </Crossing>
  );
}

// Paper lanterns let go from the village, rising one after another.
function Lanterns({ w, h, seed }: Up) {
  const random = seeded(seed + 27);
  return Array.from({ length: isWide(w) ? 11 : 6 }, (_, i) => {
    const x = w * (0.32 + random() * 0.6);
    const size = 0.6 + random() * 0.5;
    const seconds = 26 + random() * 16;
    return (
      <g key={i} transform={`translate(${x} ${h * 0.5})`}>
        <g className="sky-rise" style={{ "--rise": `${-h * 0.52}px`, animationDuration: `${seconds}s`, animationDelay: `${-random() * seconds}s` } as CSSProperties}>
          <g data-touch="lantern" transform={`scale(${size})`}>
            <circle className="sky-flicker" r="17" fill="url(#lamp-glow)" />
            <path d="M-4.6-6Q0-8.4 4.6-6L5.6 3Q4 6 3 6H-3Q-4 6-5.6 3Z" fill={LIGHT.lampGlow} />
            <path d="M-2.6 1Q0-5 2.6 1L2 5H-2Z" fill={STAR.bright} opacity="0.85" />
          </g>
        </g>
      </g>
    );
  });
}

function Satellite({ w, h, seed, near, down }: Up) {
  const random = seeded(seed + 28);
  return (
    <Crossing w={w} x={w * (near + random() * 0.2)} y={h * (0.1 + down)} pace={16}>
      <g data-touch="satellite" transform="rotate(-18)">
        <path d="M-13-2.6H-4V2.6H-13ZM4-2.6H13V2.6H4Z" fill={FESTIVE[3]} opacity="0.8" />
        <path d="M-8.5-2.6V2.6M8.5-2.6V2.6M-4 0H4" stroke={METAL.body} strokeWidth="0.7" />
        <path d="M-2.4-3.4H2.4V3.4H-2.4Z" fill={STAR.soft} />
        <Blink x={0} y={-5} colour={STAR.bright} seconds={2.6} />
      </g>
    </Crossing>
  );
}

function Comet({ w, h, seed, near, down }: Up) {
  const random = seeded(seed + 29);
  return (
    <g transform={`translate(${w * (near + random() * 0.16)} ${h * (0.16 + down)}) rotate(${-24 - random() * 14})`}>
      <defs>
        <linearGradient id="comet-tail">
          <stop offset="0" stopColor={STAR.soft} stopOpacity="0.75" />
          <stop offset="1" stopColor={STAR.line} stopOpacity="0" />
        </linearGradient>
      </defs>
      <g data-touch="comet">
        <path className="sky-shimmer" style={{ transformOrigin: "0 0" }} d="M0-2.4Q44-8 92-11Q50-1 92 6Q40 4 0 2.4Z" fill="url(#comet-tail)" />
        <circle r="3" fill={STAR.bright} />
        <circle className="sky-breathe" r="7" fill={STAR.soft} opacity="0.25" />
      </g>
    </g>
  );
}

function Saucer({ w, h, seed, near, down }: Up) {
  const random = seeded(seed + 30);
  return (
    <Crossing w={w} x={w * (near + random() * 0.2)} y={h * (0.16 + down)} pace={7}>
      <g className="sky-bob" style={{ animationDuration: "3.6s" }}>
        <g data-touch="ufo">
          <g opacity="0.26">
            <path className="sky-blink" style={{ animationDuration: "5s" }} d="M-7 4L-19 46H19L7 4Z" fill={UFO.beam} />
          </g>
          <path d="M-8-3Q-8-12 0-12Q8-12 8-3Z" fill={UFO.dome} opacity="0.85" />
          <ellipse rx="20" ry="5.6" fill={UFO.hull} />
          <ellipse cy="-1.6" rx="16" ry="2.4" fill={STAR.soft} opacity="0.35" />
          {[-13, -4.5, 4.5, 13].map((x, i) => (
            <Blink key={x} x={x} y={2} colour={FESTIVE[i]} seconds={2.2} late={-i * 0.55} />
          ))}
        </g>
      </g>
    </Crossing>
  );
}

function Fireflies({ w, h, seed }: Up) {
  const random = seeded(seed + 2);
  return (
    <g fill={LIGHT.firefly}>
      {Array.from({ length: isWide(w) ? 20 : 10 }, (_, i) => {
        const x = w * (0.3 + random() * 0.66);
        const y = h * (0.5 + random() * 0.13);
        return (
          <g key={i} className="sky-firefly" style={{ animationDelay: `${-random() * 9}s`, animationDuration: `${6 + random() * 5}s` }}>
            <circle cx={x} cy={y} r="4.5" opacity="0.2" />
            <circle cx={x} cy={y} r="1.4" />
          </g>
        );
      })}
    </g>
  );
}

// A kite flown from the fields, swaying on the wind. Its line
// fades out before the ground, clear of the words.
function Kite({ w, h }: Up) {
  const x = w * 0.46;
  const y = h * 0.24;
  return (
    <g transform={`translate(${x} ${y})`}>
      <defs>
        <linearGradient id="kite-line" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={LAND.near} stopOpacity="0.7" />
          <stop offset="1" stopColor={LAND.near} stopOpacity="0" />
        </linearGradient>
      </defs>
      <g className="sky-kite">
        <path d={`M0 8Q${w * 0.1} ${h * 0.12} ${w * 0.2} ${h * 0.24}`} fill="none" stroke="url(#kite-line)" strokeWidth="0.9" />
        <g data-touch="kite">
          <path d="M0-10L7 0L0 8L-7 0Z" fill={METAL.stripe} />
          <path d="M0-10V8M-7 0H7" stroke={LAND.near} strokeOpacity="0.5" strokeWidth="0.6" />
          <path className="sky-tail" d="M0 8q-4 5 0 9t0 9q-4 5 0 9" fill="none" stroke={LAND.near} strokeOpacity="0.7" strokeWidth="0.9" strokeLinecap="round" />
        </g>
      </g>
    </g>
  );
}

const ALOFT: Partial<Record<Detail, (up: Up) => ReactNode>> = {
  balloons: Balloons,
  blimp: Blimp,
  helicopter: Helicopter,
  birds: Birds,
  geese: Geese,
  fireflies: Fireflies,
  glider: Glider,
  kite: Kite,
  plane: Plane,
  lanterns: Lanterns,
  satellite: Satellite,
  comet: Comet,
  ufo: Saucer,
};

// These are over the near land, before the houses.
const NEAR: Detail[] = ["fireflies", "kite"];

export function Aloft({ scene, w, h, lights, near = false }: { scene: Scene; w: number; h: number; lights: boolean; near?: boolean }) {
  // Two at a time keep clear of each other: one on the left and high, the
  // other on the right and lower. Which is which goes with the visit.
  return scene.details.filter((what) => ALOFT[what]).map((what, i) => {
    if (NEAR.includes(what) !== near && isVillage(scene.land)) return null;
    const Draw = ALOFT[what]!;
    const right = (scene.seed + i) % 2;
    return <Draw key={what} w={w} h={h} seed={scene.seed} lights={lights} near={right ? 0.62 : 0.12} down={right ? 0.09 : 0} />;
  });
}
