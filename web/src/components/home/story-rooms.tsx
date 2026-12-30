import type { CSSProperties, ReactNode } from "react";
import { hash, seeded } from "@/lib/daily";
import type { Room, Sky, TimeOfDay } from "@/lib/sky";
import { CLOTH, FIRE, LEAF, LIGHT, PAPER, SCREEN, STAR, STEEL, WOOD } from "@/lib/sky-colors";
import { isWide } from "./sky-land";
import { Arm, BackHead, CatAsleep, CatBack, Dog, FrontHead, type Ink, Mug, Plant, Pool, SideHead, Steam, personOf } from "./story-cast";
import type { Stage } from "./story-land";

// The rooms of Home's sky: close-ups of someone indoors, before a window as
// wide as the picture, with the hour, the weather, the sun or moon and one
// of the wilds outside it. Each is drawn around the middle of its desk or
// floor (stageOf in story-land.ts).

export interface Telling extends Stage {
  w: number;
  h: number;
  seed: number;
  time: TimeOfDay;
  sky?: Sky;
  // Lamps are on.
  lights: boolean;
  // It rains or snows.
  wet: boolean;
  p: Ink;
}

const late = (time: TimeOfDay) => time === "late";
const pick = (all: string[][], seed: number, name: string) => all[Math.floor(seeded(hash(`${name}:${seed}`))() * all.length)];

// The window's bars, the wall over it and the light on its panes.
function Panes({ w, h, x, y, k, p, colour, every = 250 }: Telling & { colour: string; every?: number }) {
  const gap = isWide(w) ? every : every * 0.62;
  const first = ((x - gap * 0.62) % gap) - gap;
  const bars = Array.from({ length: Math.ceil(w / gap) + 2 }, (_, i) => first + i * gap);
  const thick = isWide(w) ? 8 : 5;
  return (
    <>
      <path d={bars.map((b) => `M${b + gap * 0.2} 0h${26 * k}L${(b + gap * 0.2 - h * 0.34).toFixed(1)} ${y}h${-26 * k}ZM${b + gap * 0.2 + 36 * k} 0h${8 * k}L${(b + gap * 0.2 + 36 * k - h * 0.34).toFixed(1)} ${y}h${-8 * k}Z`).join("")} fill={STAR.soft} opacity="0.05" />
      <path d={`M0 0H${w}V${thick}H0Z${bars.map((b) => `M${b.toFixed(1)} 0h${thick}V${y}h${-thick}Z`).join("")}`} fill={p(colour)} />
      <path d={bars.map((b) => `M${b.toFixed(1)} ${thick}h${thick * 0.3}V${y}h${-thick * 0.3}Z`).join("")} fill={p(PAPER)} opacity="0.25" />
    </>
  );
}

// A desk, counter or sill across the picture, from y down.
function Board({ w, h, y, p, colour, edge }: Telling & { colour: string; edge: string }) {
  return (
    <>
      <rect y={y} width={w} height={h - y} fill={p(colour)} />
      <rect y={y} width={w} height="5" fill={p(edge)} />
      <rect y={y + 5} width={w} height="4" fill={p(WOOD.dark)} opacity="0.35" />
    </>
  );
}

function Curtain({ x, y, wide, colour, flip }: { x: number; y: number; wide: number; colour: string; flip?: boolean }) {
  return (
    <g transform={`translate(${x} 0) scale(${flip ? -1 : 1} 1)`}>
      <g className="sky-flag" style={{ animationDuration: "9s" }}>
        <path d={`M0 0H${-wide}Q${-wide * 0.86} ${y * 0.5} ${-wide * 0.6} ${y + 2}H0Z`} fill={colour} />
        <path d={`M${-wide * 0.74} 0Q${-wide * 0.64} ${y * 0.5} ${-wide * 0.44} ${y}M${-wide * 0.46} 0Q${-wide * 0.4} ${y * 0.5} ${-wide * 0.26} ${y}M${-wide * 0.2} 0V${y}`} fill="none" stroke={WOOD.dark} strokeOpacity="0.22" strokeWidth="3" />
      </g>
    </g>
  );
}

const Books = ({ x, p, seed }: { x: number; p: Ink; seed: number }) =>
  [0, 1, 2, 3].map((i) => {
    const [light, shade] = CLOTH[(seed + i * 2) % CLOTH.length];
    const wide = 52 - ((seed >> i) % 3) * 6;
    return (
      <g key={i} transform={`translate(${x + ((i * 7) % 5) - 2} ${-9 * (i + 1)})`}>
        <path d={`M${-wide / 2} 0h${wide}v9h${-wide}Z`} fill={p(light)} />
        <path d={`M${wide / 2 - 5} 1.6h5v6h-5Z`} fill={p(PAPER)} />
        <path d={`M${-wide / 2 + 5} 0v9`} stroke={p(shade)} strokeWidth="2.6" />
      </g>
    );
  });

// The body of someone sitting at a desk, seen from the side, looking left;
// the desk is y = 0 and the neck at 0,-76.
const TORSO = "M-10-74C-24-68-31-52-34-32L-37 6H44L42-34C40-56 26-72 12-76Z";

// Late in the night at a desk with a lamp, music in the ears, a notebook, and
// a cat keeping company at the window.
function Study(t: Telling) {
  const { p, seed, time, lights, w, y, k } = t;
  const who = personOf(seed, "study", p);
  const asleep = late(time);
  const phones = p(pick(CLOTH, seed, "phones")[0]);
  return (
    <>
      <Panes {...t} colour={WOOD.mid} />
      <Curtain x={w} y={y} wide={isWide(w) ? 84 : 34} colour={p(pick(CLOTH, seed, "curtain")[0])} />
      <g transform={`translate(${t.x} ${y}) scale(${k})`}>
        <g transform="translate(-172 1) scale(0.72)">
          <CatBack seed={seed} p={p} late={-3} />
        </g>
        <path d="M78 0V-74Q78-90 92-90T106-74V0Z" fill={p(WOOD.dark)} />
        <g transform="translate(44 0) scale(1.26)">
          <g className="sky-breath">
            {asleep ? (
              <>
                <g transform="translate(-25 -26)"><SideHead who={who} eyes="closed" phones={phones} turn={-58} nods={false} /></g>
                <path d="M-30-30C-26-52-4-66 14-62C36-56 44-34 45 6H-34Z" fill={who.top[1]} />
              </>
            ) : (
              <>
                <g transform="translate(-1 -69)"><SideHead who={who} eyes="down" phones={phones} turn={-7} /></g>
                <path d={TORSO} fill={who.top[1]} />
              </>
            )}
            {asleep ? (
              <Arm d="M20-44Q36-20 16-7L-62-6" hand={[-72, -5]} colour={who.top[0]} skin={who.skin[0]} wide={19} />
            ) : (
              <g className="sky-write">
                <path d="M-52-8L-60-26" stroke={p(CLOTH[3][0])} strokeWidth="2.6" strokeLinecap="round" />
                <Arm d="M18-54Q32-26 14-12L-40-9" hand={[-51, -8]} colour={who.top[0]} skin={who.skin[0]} wide={19} />
              </g>
            )}
          </g>
        </g>
      </g>
      <Board {...t} colour={WOOD.mid} edge={WOOD.light} />
      <g transform={`translate(${t.x} ${y}) scale(${k})`}>
        <path d="M-84 0L-70-5Q-54-9-42-5Q-28-9-10-5L0 0Z" fill={p(PAPER)} />
        <path d="M-42-5L-43 0M-64-4.4L-52-5.4M-68-2H-52M-32-5.4L-20-5" stroke={p(STEEL[1])} strokeWidth="1" />
        {/* The lamp, over the page. */}
        {lights && <path d="M-122-92L-150 0H-34L-96-84Z" fill={LIGHT.lamp} opacity="0.13" />}
        {lights && <Pool x={-104} y={-72} r={96} />}
        <path d="M-154 0H-126V-4H-154ZM-141-4L-150-54L-118-92" fill="none" stroke={p(STEEL[2])} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round" />
        <path d="M-131-91L-111-108L-88-82L-122-72Z" fill={p(CLOTH[1][0])} />
        <path d="M-122-72L-88-82Q-96-70-108-68T-122-72Z" fill={lights ? LIGHT.lamp : p(PAPER)} />
        <Mug x={-14} colour={CLOTH[0][0]} p={p} />
        <Books x={140} p={p} seed={seed} />
        <g transform="translate(140 -36)">
          <Plant x={0} size={0.62} leaf={p(LEAF[0])} pot={p(CLOTH[0][1])} />
        </g>
      </g>
    </>
  );
}

// Lines of code on a screen, each typed in turn.
function Code({ x, y, wide, rows, step, seed }: { x: number; y: number; wide: number; rows: number; step: number; seed: number }) {
  const random = seeded(hash(`code:${seed}`));
  let deep = 0;
  return Array.from({ length: rows }, (_, i) => {
    deep = Math.max(0, Math.min(3, deep + (random() < 0.45 ? 1 : random() < 0.5 ? -1 : 0)));
    const words: ReactNode[] = [];
    let at = deep * step;
    for (let n = 0, count = 1 + Math.floor(random() * 3); n < count; n++) {
      const long = 6 + random() * wide * 0.28;
      if (at + long > wide) break;
      words.push(<rect key={n} x={at} width={long.toFixed(1)} height={step * 0.42} rx="1.2" fill={SCREEN.code[Math.floor(random() * SCREEN.code.length)]} />);
      at += long + 4;
    }
    return (
      <g key={i} transform={`translate(${x} ${(y + i * step).toFixed(1)})`}>
        <g className="sky-typed" style={{ animationDelay: `${(-18 + (i / rows) * 15).toFixed(1)}s` }}>{words}</g>
      </g>
    );
  });
}

// Someone at the keyboard, from behind: two screens of code, and the sun or
// the moon over what they would be missing.
function Coder(t: Telling) {
  const { p, seed, time, lights, y, k } = t;
  const who = personOf(seed, "coder", p);
  const phones = p(pick(CLOTH, seed, "phones")[0]);
  const glass = p(SCREEN.glass);
  return (
    <>
      <Panes {...t} colour={STEEL[2]} />
      <Board {...t} colour={WOOD.dark} edge={WOOD.mid} />
      <g transform={`translate(${t.x} ${y}) scale(${k})`}>
        {lights && <circle className="sky-breathe" cx="-26" cy="-60" r="150" fill="url(#screen-glow)" />}
        {/* The wide screen and the tall one. */}
        <path d="M-62 0H4V-3H-62ZM-36-3H-22V-22H-36Z" fill={p(STEEL[2])} />
        <rect x="-132" y="-116" width="206" height="98" rx="5" fill={p(STEEL[2])} />
        <rect x="-127" y="-111" width="196" height="88" rx="2" fill={glass} />
        <path d="M-127-111H-103V-23H-127Z" fill={p(STEEL[2])} opacity="0.4" />
        <path d="M-122-104h12M-122-97h9M-119-90h9M-119-83h11M-122-76h10M-122-69h8" stroke={SCREEN.code[5]} strokeWidth="2.4" strokeLinecap="round" opacity="0.7" />
        <Code x={-96} y={-104} wide={150} rows={10} step={8} seed={seed} />
        <path d="M120 0H152V-3H120ZM132-3H140V-20H132Z" fill={p(STEEL[2])} />
        <rect x="98" y="-132" width="76" height="116" rx="4" fill={p(STEEL[2])} />
        <rect x="102" y="-128" width="68" height="108" rx="2" fill={glass} />
        <Code x={108} y={-121} wide={56} rows={13} step={7.6} seed={seed + 5} />
        <g transform="translate(-170 0)">
          <Plant x={0} size={0.95} leaf={p(LEAF[0])} pot={p(STEEL[0])} />
        </g>
        {seed % 2 ? (
          <g transform="translate(-92 0) scale(0.72)"><CatAsleep seed={seed} p={p} /></g>
        ) : (
          <path d="M-108 0V-7H-94V0ZM-105-7Q-108-20-101-24Q-94-20-97-7Z" fill={p(CLOTH[3][0])} />
        )}
        <Mug x={86} colour={pick(CLOTH, seed, "mug")[0]} p={p} />
        <path d="M-34-1H48L54 6H-40Z" fill={p(STEEL[0])} />
        <path d="M-32 1H50M-35 3.4H52" stroke={p(STEEL[2])} strokeWidth="1" strokeDasharray="4 1.6" />
        <g transform="translate(6 10) scale(1.16)">
          <g className="sky-breath">
            <path d="M-46 60C-52 12-46-28-20-36H20C46-28 52 12 46 60Z" fill={who.top[0]} />
            <path d="M-20-36Q0-20 20-36L16-20Q0-10-16-20Z" fill={who.top[1]} />
            <g transform="translate(0 -40)">
              <BackHead who={who} phones={phones} late={-1} turn={late(time) ? 9 : 0} />
            </g>
          </g>
          {[-1, 1].map((side) => (
            <g key={side} transform={`scale(${side} 1)`}>
              <g className="sky-keys" style={{ animationDelay: side < 0 ? "-0.2s" : undefined }}>
                <circle cx="27" cy="-25" r="6.6" fill={who.skin[0]} />
              </g>
              <path d="M34-22Q60-2 40 22" fill="none" stroke={who.top[0]} strokeWidth="17" strokeLinecap="round" />
              <path d="M31-10Q46 0 34 18" fill="none" stroke={who.top[1]} strokeWidth="2" strokeLinecap="round" opacity="0.7" />
            </g>
          ))}
          {/* The chair, up to the shoulder blades. */}
          <path d="M-36 80V14Q-36 0-22 0H22Q36 0 36 14V80Z" fill={p(STEEL[2])} />
          <path d="M-26 80V18Q-26 10-18 10H18Q26 10 26 18V80Z" fill={p(STEEL[1])} opacity="0.35" />
        </g>
      </g>
    </>
  );
}

// A window seat on a train. What goes by is behind it (story-outings.tsx).
function Carriage(t: Telling) {
  const { p, seed, time, lights, w, h, x, y, k } = t;
  const who = personOf(seed, "carriage", p);
  const wide = isWide(w);
  const [top, foot, pane, post] = [h * (wide ? 0.13 : 0.12), y - 22 * k, wide ? 360 : 250, wide ? 30 : 17];
  const first = ((x - pane * 0.72) % (pane + post)) - (pane + post);
  const holes = Array.from({ length: Math.ceil(w / (pane + post)) + 2 }, (_, i) => first + i * (pane + post));
  const r = 16 * k;
  const hole = (a: number) => `M${a + r} ${top}h${pane - 2 * r}q${r} 0 ${r} ${r}V${foot - r}q0 ${r}${-r} ${r}h${-(pane - 2 * r)}q${-r} 0${-r}${-r}V${top + r}q0${-r} ${r}${-r}Z`;
  const [seat, seatDark] = pick(CLOTH, seed, "seat");
  const asleep = late(time) || (time === "afternoon" && seed % 3 === 0);
  return (
    <>
      <path fillRule="evenodd" d={`M0 0H${w}V${h}H0Z${holes.map(hole).join("")}`} fill={p("#d9cdb4")} />
      <path d={holes.map(hole).join("")} fill="none" stroke={p(STEEL[1])} strokeWidth={3.4 * k} />
      <path d={holes.map((a) => `M${a + pane * 0.62} ${top + 3}h${22 * k}L${a + pane * 0.62 - 60 * k} ${foot - 3}h${-22 * k}Z`).join("")} fill={STAR.soft} opacity="0.07" />
      <path d={`M0 ${top * 0.72}H${w}`} stroke={p(WOOD.light)} strokeWidth={3 * k} />
      <rect y={foot + 9 * k} width={w} height={h} fill={p(WOOD.mid)} />
      <rect y={foot + 9 * k} width={w} height={4 * k} fill={p(WOOD.light)} />
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {/* The seat, and the one across from it. */}
        <path d="M66 60V-116Q66-136 88-136H104Q124-136 124-114V60Z" fill={p(seat)} />
        <path d="M66-108Q66-136 88-136H104Q124-136 124-108Q96-100 66-108Z" fill={p(PAPER)} opacity="0.85" />
        <path d="M100-98V40" stroke={p(seatDark)} strokeWidth="3" />
        <path d="M-160 60V-96Q-160-116-180-116H-196Q-212-116-212-96V60Z" fill={p(seat)} />
        <path d="M-160-90Q-160-116-180-116H-196Q-212-116-212-90Q-186-84-160-90Z" fill={p(PAPER)} opacity="0.85" />
        <g transform="translate(30 6) scale(1.26)">
          <g className="sky-breath">
            <g transform={asleep ? "translate(4 -67)" : "translate(-5 -68)"}>
              <SideHead who={who} eyes={asleep ? "closed" : "open"} turn={asleep ? 14 : -3} hat={seed % 2 ? p(pick(CLOTH, seed, "hat")[0]) : undefined} late={-2} />
            </g>
            <path d="M-36 4H44V60H-36Z" fill={p(WOOD.dark)} />
            <path d={TORSO} fill={who.top[1]} />
            {asleep ? (
              <Arm d="M16-54Q30-22 10-4L-26-2" hand={[-36, -2]} colour={who.top[0]} skin={who.skin[0]} wide={19} />
            ) : (
              // Chin on a hand.
              <Arm d="M16-54Q12-22-30-13L-25-62" hand={[-20, -77]} colour={who.top[0]} skin={who.skin[0]} wide={15} />
            )}
          </g>
        </g>
        {/* The little table. */}
        <path d="M-122-8H14Q20-8 20-3T14 2H-122Q-128 2-128-3T-122-8Z" fill={p(WOOD.light)} />
        <path d="M-56 2V60" stroke={p(STEEL[2])} strokeWidth="6" />
        <g transform="translate(0 -8)">
          <Mug x={-96} colour={CLOTH[1][0]} p={p} />
          <path d="M-74 0L-70-5H-34L-30 0Z" fill={p(PAPER)} />
          <path d="M-52-5V0M-66-3H-56M-48-3H-38" stroke={p(STEEL[1])} strokeWidth="1" />
        </g>
        {seed % 2 === 0 && (
          <g transform="translate(-186 -50)">
            <path d="M-19 34Q-23-2 0-4T19 34Z" fill={p(CLOTH[5][1])} />
            <path d="M-13 12H13V28H-13ZM-8-4Q0-16 8-4" fill="none" stroke={p(CLOTH[5][0])} strokeWidth="3" />
          </g>
        )}
      </g>
      {lights && <Pool x={x - 90 * k} y={top + 40 * k} r={150 * k} strength={0.5} />}
    </>
  );
}

// A cat at the window, for as long as there is something to look at.
function Sill(t: Telling) {
  const { p, seed, y, k, w, time } = t;
  const wide = isWide(w);
  return (
    <>
      <Panes {...t} colour={PAPER} every={300} />
      <Curtain x={w} y={y} wide={wide ? 96 : 38} colour={p(pick(CLOTH, seed, "curtain")[0])} />
      <Board {...t} colour="#d8c3a4" edge={PAPER} />
      <g transform={`translate(${t.x} ${y}) scale(${k})`}>
        <g transform="translate(146 0)">
          <Plant x={0} size={1.15} leaf={p(LEAF[0])} pot={p(CLOTH[0][0])} late={-2} />
        </g>
        <g transform="translate(-168 0)">
          <Plant x={0} size={0.8} leaf={p(LEAF[2])} pot={p(CLOTH[4][0])} late={-4} />
        </g>
        {/* A cushion, and one more cat now and then. */}
        <path d="M-62 2Q-70-14-50-16Q0-22 50-16Q70-14 62 2Z" fill={p(pick(CLOTH, seed, "cushion")[1])} />
        <path d="M-60-2Q0-10 60-2" fill="none" stroke={p(PAPER)} strokeOpacity="0.4" strokeWidth="1.6" strokeDasharray="3 4" />
        <g transform="translate(-4 -14) scale(1.62)">
          {late(time) ? <g transform="scale(1.35)"><CatAsleep seed={seed} p={p} /></g> : <CatBack seed={seed} p={p} />}
        </g>
        {seed % 2 === 0 && (
          <g transform="translate(-100 0) scale(0.98)">
            <CatAsleep seed={seed + 1} p={p} late={-2} />
          </g>
        )}
      </g>
    </>
  );
}

// An armchair by the fire, a book, and a dog that has seen it all before.
function Reader(t: Telling) {
  const { p, seed, time, lights, x, y, k, w, h } = t;
  const who = personOf(seed, "reader", p);
  const [chair, chairDark] = pick(CLOTH, seed, "chair");
  const right = x + 118 * k;
  return (
    <>
      <Panes {...t} colour={WOOD.dark} />
      {/* The chimney breast, to the edge of the picture. */}
      <path d={`M${right} 0H${w}V${y}H${right}Z`} fill={p("#8c6a5c")} />
      <path
        d={Array.from({ length: 12 }, (_, r) => {
          const row = (r * y) / 12;
          return `M${right} ${row.toFixed(1)}H${w}` + Array.from({ length: Math.ceil((w - right) / 34) }, (_, i) => `M${(right + i * 34 + (r % 2) * 17).toFixed(1)} ${row.toFixed(1)}v${(y / 12).toFixed(1)}`).join("");
        }).join("")}
        stroke={p(WOOD.dark)}
        strokeOpacity="0.28"
        strokeWidth="1.4"
      />
      <rect y={y} width={w} height={h - y} fill={p(WOOD.mid)} />
      <rect y={y} width={w} height="4" fill={p(WOOD.light)} />
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        <ellipse cx="6" cy="10" rx="190" ry="11" fill={p(pick(CLOTH, seed, "rug")[1])} opacity="0.8" />
        {/* The fire. */}
        <path d="M112-92H230V-80H112Z" fill={p(WOOD.light)} />
        <path d="M128 0V-46Q128-68 160-68T194-46V0Z" fill={WOOD.dark} opacity="0.9" />
        <Pool x={160} y={-22} r={130} strength={lights ? 1 : 0.5} />
        <path d="M140 0L178-9M178 0L142-9" stroke={p(WOOD.mid)} strokeWidth="7" strokeLinecap="round" />
        {FIRE.map((colour, i) => (
          <g key={colour} transform={`translate(160 -5) scale(${1 - i * 0.27})`}>
            <path className="sky-crown" style={{ animationDuration: `${1.3 + i * 0.35}s`, "--lean": "4deg" } as CSSProperties} d="M-17 0C-22-18-8-22-9-38C0-32 2-26 3-20C6-26 8-28 8-34C18-22 22-10 16 0Z" fill={colour} />
          </g>
        ))}
        <path d="M134-92V-110H140V-92ZM146-92V-104H164V-92ZM151-104V-116L159-104Z" fill={p(PAPER)} opacity="0.85" />
        {/* The chair, and who is in it. */}
        <path d="M-92 0V-92Q-92-160-30-160T38-92V0Z" fill={p(chairDark)} />
        <path d="M-78-8V-90Q-78-146-28-146T24-90V-8Z" fill={p(chair)} />
        <g transform="translate(-27 -78) scale(1.12)">
          <g className="sky-breath">
            <path d="M-25 62C-32 30-28 6-12 2H12C28 6 32 30 25 62Z" fill={who.top[0]} />
            <path d="M-10 2Q0 12 10 2L8 12Q0 18-8 12Z" fill={who.top[1]} />
            <FrontHead who={who} eyes="down" nods={!late(time)} />
          </g>
        </g>
        {/* A blanket over the knees, the book on it. */}
        <path d="M-76 2V-24Q-70-48-28-48T22-24V2Z" fill={p(pick(CLOTH, seed, "blanket")[0])} />
        <path d="M-72-14H20M-52-40V2M-28-47V2M-4-40V2" stroke={p(PAPER)} strokeOpacity="0.45" strokeWidth="3" />
        <path d="M-28-34L-58-46V-68L-28-58L2-68V-46Z" fill={p(pick(CLOTH, seed + 2, "book")[1])} />
        <path d="M-28-60L-55-70V-73L-28-64L-1-73V-70Z" fill={p(PAPER)} />
        <circle cx="-55" cy="-50" r="6" fill={who.skin[0]} />
        <circle cx="-1" cy="-50" r="6" fill={who.skin[0]} />
        <path d="M-106 4V-50Q-106-64-92-64T-78-50V4ZM24 4V-50Q24-64 38-64T52-50V4Z" fill={p(chairDark)} />
        <path d="M-104-46Q-104-61-92-61T-80-46ZM26-46Q26-61 38-61T50-46Z" fill={p(chair)} />
        <g transform="translate(-142 4) scale(0.98)">
          {seed % 2 ? <Dog seed={seed} p={p} /> : <CatAsleep seed={seed} p={p} />}
        </g>
        <g transform="translate(78 4)"><Mug x={0} colour={CLOTH[1][0]} p={p} /></g>
      </g>
    </>
  );
}

// Behind the counter of a small café.
function Cafe(t: Telling) {
  const { p, seed, x, y, k, w } = t;
  const who = personOf(seed, "cafe", p);
  const wide = isWide(w);
  return (
    <>
      <Panes {...t} colour={WOOD.dark} every={290} />
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {/* The machine. */}
        <path d="M72 0V-82Q72-92 82-92H166Q176-92 176-82V0Z" fill={p(STEEL[1])} />
        <path d="M66-94H182V-84H66ZM80-24H168V-18H80Z" fill={p(STEEL[0])} />
        <path d="M80-78H168V-60H80Z" fill={p(pick(CLOTH, seed, "machine")[0])} />
        {[88, 96, 160].map((a) => <circle key={a} cx={a} cy="-69" r="2.6" fill={p(PAPER)} />)}
        <path d="M100-60V-50H92V-46H116V-50H108V-60ZM140-60V-50H132V-46H156V-50H148V-60Z" fill={p(STEEL[2])} />
        <path className="sky-drip" d="M104-46V-38" stroke={p(WOOD.dark)} strokeWidth="2.4" strokeLinecap="round" style={{ "--drop": "10px" } as CSSProperties} />
        <path d="M96-36H112L110-24H98ZM136-36H152L150-24H138Z" fill={p(PAPER)} />
        <Steam x={146} y={-38} size={0.9} />
        {[86, 104, 122, 140, 158].map((a, i) => <path key={a} d={`M${a - 7}-104H${a + 7}L${a + 5}-94H${a - 5}Z`} fill={p(CLOTH[(seed + i) % CLOTH.length][0])} />)}
        {/* The barista, and a leaf in the milk. */}
        <g transform="translate(-6 -74) scale(1.28)">
          <g className="sky-breath">
            <path d="M-32 66C-38 30-34 8-14 2H14C34 8 38 30 32 66Z" fill={who.top[0]} />
            <path d="M-17 66V22H17V66ZM-15 22L-10 3H-6L-8 22ZM15 22L10 3H6L8 22Z" fill={p(pick(CLOTH, seed + 3, "apron")[1])} />
            <FrontHead who={who} eyes={seed % 2 ? "open" : "down"} looks={-3} />
          </g>
          <g className="sky-write" style={{ animationDuration: "5s" }}>
            <Arm d="M-29 18Q-40 38-26 44L-12 38" hand={[-6, 34]} colour={who.top[0]} skin={who.skin[0]} wide={14} />
            <path d="M-14 22H4L2 36H-10ZM-14 22L-20 26" fill={p(STEEL[0])} stroke={p(STEEL[0])} strokeWidth="2" />
          </g>
          <Arm d="M29 18Q40 40 22 47L4 50" hand={[-3, 50]} colour={who.top[0]} skin={who.skin[0]} wide={14} />
          <path d="M-22 44H-4Q-4 56-13 56T-22 44Z" fill={p(PAPER)} />
        </g>
        {/* What there is to eat, under glass. */}
        <path d="M-182 0V-46Q-182-52-176-52H-92Q-86-52-86-46V0Z" fill={p("#cfe0e6")} opacity="0.35" />
        <path d="M-182-26H-86M-182 0V-46Q-182-52-176-52H-92Q-86-52-86-46V0" fill="none" stroke={p(STEEL[0])} strokeWidth="2.4" />
        {[-168, -146, -124, -102].map((a, i) => (
          <g key={a}>
            <path d={`M${a - 8}-28Q${a - 8}-38 ${a}-38T${a + 8}-28Z`} fill={p(i % 2 ? "#d99a5b" : CLOTH[2][0])} />
            <path d={`M${a - 8}-2Q${a - 10}-10 ${a}-14Q${a + 10}-10 ${a + 8}-2Z`} fill={p(i % 2 ? WOOD.light : "#e8b56c")} />
          </g>
        ))}
      </g>
      <Board {...t} colour={WOOD.mid} edge={PAPER} />
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {seed % 3 !== 0 && <g transform={`translate(${wide ? -212 : -72} 0)`}><Mug x={0} colour={PAPER} p={p} /></g>}
        <g transform="translate(58 0)"><Plant x={0} size={0.42} leaf={p(LEAF[2])} pot={p(PAPER)} /></g>
      </g>
    </>
  );
}

// A robot with one job, which it loves.
function Greenhouse(t: Telling) {
  const { p, seed, x, y, k, w, h, time } = t;
  const [body, shade] = pick([STEEL.slice(0, 2), CLOTH[3], CLOTH[1], CLOTH[2]], seed, "robot").map(p);
  const night = late(time);
  const gap = isWide(w) ? 170 : 96;
  const roof = h * 0.16;
  const bays = Array.from({ length: Math.ceil(w / gap) + 1 }, (_, i) => i * gap);
  return (
    <>
      {/* Glass in gables. */}
      <path d={bays.map((b) => `M${b} ${y}V${roof}L${b + gap / 2} 3L${b + gap} ${roof}M${b} ${roof}H${b + gap}M${b + gap / 2} 3V${y}`).join("")} fill="none" stroke={p(PAPER)} strokeWidth={isWide(w) ? 3.4 : 2.2} opacity="0.85" />
      <path d={bays.map((b) => `M${b + 20} ${y}L${b + gap * 0.5} ${roof + 8}h12L${b + 38} ${y}Z`).join("")} fill={STAR.soft} opacity="0.05" />
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {[[-190, 1.5], [-142, 1.05], [128, 1.2], [172, 1.75], [214, 1.2]].map(([a, size], i) => (
          <g key={a} transform={`translate(${a} 0)`}>
            <Plant x={0} size={size} leaf={p(LEAF[i % 3])} pot={p(CLOTH[i % 2 ? 0 : 4][1])} late={-i * 1.7} />
          </g>
        ))}
        {/* What it is watering. */}
        <g transform="translate(-88 0)">
          <g className="sky-crown" style={{ "--lean": "2deg" } as CSSProperties}>
            <path d="M0-20V-62M0-34Q-20-38-22-52Q-4-52 0-34M0-42Q18-46 22-60Q4-60 0-42" stroke={p(LEAF[1])} fill={p(LEAF[0])} strokeWidth="3" strokeLinecap="round" />
            {[0, 72, 144, 216, 288].map((turn) => <ellipse key={turn} cy="-76" rx="6.4" ry="10" fill={p(pick(CLOTH, seed, "flower")[0])} transform={`rotate(${turn} 0 -66)`} />)}
            <circle cy="-66" r="6" fill={p(CLOTH[3][0])} />
          </g>
          <path d="M-20-24H20L15 0H-15Z" fill={p(CLOTH[0][0])} />
          <path d="M-22-27H22V-20H-22Z" fill={p(CLOTH[0][1])} />
        </g>
        <g className={night ? "sky-breath" : "sky-bob"} style={{ animationDuration: "4s" }}>
          <path d="M8 2V-14M44 2V-14" stroke={p(STEEL[2])} strokeWidth="8" strokeLinecap="round" />
          <rect x="-14" y="-82" width="80" height="70" rx="20" fill={shade} />
          <rect x="-14" y="-82" width="70" height="70" rx="20" fill={body} />
          <circle cx="22" cy="-44" r="9" fill={p(STEEL[2])} />
          <path className="sky-breathe" d="M22-39L16.6-44.6A3.4 3.4 0 0 1 22-48.6A3.4 3.4 0 0 1 27.4-44.6Z" fill={LIGHT.lampGlow} />
          <g transform="translate(24 -84)">
            <g className="sky-nod" style={{ "--turn": "-6deg", animationDuration: "6s" } as CSSProperties}>
              <path d="M0-58V-74" stroke={p(STEEL[2])} strokeWidth="3" />
              <circle className="sky-blink" cy="-77" r="5" fill={night ? p(STEEL[1]) : LIGHT.lampGlow} />
              <rect x="-46" y="-60" width="92" height="60" rx="22" fill={shade} />
              <rect x="-46" y="-60" width="84" height="60" rx="22" fill={body} />
              <rect x="-40" y="-51" width="66" height="42" rx="15" fill={SCREEN.glass} />
              {night ? (
                <path d="M-30-28Q-24-23-18-28M2-28Q8-23 14-28" fill="none" stroke={SCREEN.glow} strokeWidth="3" strokeLinecap="round" />
              ) : (
                <>
                  <path className="sky-wink" d="M-24-35A4 6 0 0 1-24-23A4 6 0 0 1-24-35ZM8-35A4 6 0 0 1 8-23A4 6 0 0 1 8-35Z" fill={SCREEN.glow} />
                  <path d="M-13-20Q-8-15-3-20" fill="none" stroke={SCREEN.glow} strokeWidth="2.4" strokeLinecap="round" />
                </>
              )}
            </g>
          </g>
          {/* The can, tipped. */}
          <g transform={night ? "translate(-2 -26)" : "translate(-34 -84) rotate(-24)"}>
            <path d="M-12 0H16V24H-12Z" fill={p(CLOTH[6][0])} />
            <path d="M-12 18L-32 0M16 4Q30 6 16 20M-36 4L-28-6" fill="none" stroke={p(CLOTH[6][1])} strokeWidth="4.6" strokeLinecap="round" />
          </g>
          <path d={night ? "M-8-62Q-26-46-6-20" : "M-6-62Q-30-52-24-72"} fill="none" stroke={p(STEEL[2])} strokeWidth="8" strokeLinecap="round" />
        </g>
        {!night &&
          [0, 1, 2, 3].map((i) => (
            <path key={i} className="sky-drip" style={{ "--drop": "26px", animationDuration: "1.1s", animationDelay: `${-i * 0.28}s` } as CSSProperties} d={`M${-76 - i * 5} ${-88 + (i % 2) * 5}v6`} stroke={LIGHT.water} strokeWidth="2.2" strokeLinecap="round" />
          ))}
      </g>
      <Board {...t} colour="#7a6250" edge={LEAF[1]} />
    </>
  );
}

const ROOM: Record<Room, (t: Telling) => ReactNode> = { study: Study, coder: Coder, carriage: Carriage, sill: Sill, reader: Reader, cafe: Cafe, greenhouse: Greenhouse };

export function RoomScene({ story, ...telling }: Telling & { story: Room }) {
  const Draw = ROOM[story];
  return (
    <>
      <defs>
        <radialGradient id="screen-glow">
          <stop offset="0" stopColor={SCREEN.glow} stopOpacity="0.34" />
          <stop offset="1" stopColor={SCREEN.glow} stopOpacity="0" />
        </radialGradient>
      </defs>
      <Draw {...telling} />
    </>
  );
}
