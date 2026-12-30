import type { CSSProperties, ReactNode } from "react";
import { hash, seeded } from "@/lib/daily";
import type { Outing } from "@/lib/sky";
import { BLUSH, CLOTH, FIRE, LEAF, LIGHT, PAPER, SPACE, STAR, STEEL, SUIT, TILE, WOOD } from "@/lib/sky-colors";
import { along, isWide } from "./sky-land";
import { Arm, BackHead, CatBack, Dog, FrontHead, type Ink, Plant, Pool, SideHead, Steam, Umbrella, personOf } from "./story-cast";
import type { Telling } from "./story-rooms";

// The stories of Home's sky that are outdoors, drawn around the middle of
// their ground (stageOf in story-land.ts). In the rain most have an umbrella.

const pick = (all: string[][], seed: number, name: string) => all[Math.floor(seeded(hash(`${name}:${seed}`))() * all.length)];
const LEGS = ["#4b5478", "#363d5b"];

// Going draws a strip of land and moves it by for ever: wide enough that its
// second copy is where the first was.
function Going({ wide, seconds, right, children }: { wide: number; seconds: number; right?: boolean; children: ReactNode }) {
  const [from, to] = right ? [-wide, 0] : [0, -wide];
  return (
    <g className="sky-scroll" style={{ "--from": `${from}px`, "--to": `${to}px`, animationDuration: `${seconds}s` } as CSSProperties}>
      {children}
      <g transform={`translate(${wide} 0)`}>{children}</g>
    </g>
  );
}

// A line of hills that ends as high as it starts, over a strip.
function rolling(wide: number, base: number, swing: number, waves: [number, number], start: number) {
  const turn = (Math.PI * 2) / wide;
  return (x: number) => base - Math.sin(x * turn * waves[0] + start) * swing - Math.sin(x * turn * waves[1] + start * 2.3) * swing * 0.45;
}
const strip = (wide: number, h: number, y: (x: number) => number) => {
  const step = wide / 80;
  return `M0 ${h}${Array.from({ length: 81 }, (_, i) => `L${(i * step).toFixed(1)} ${y(i * step).toFixed(1)}`).join("")}V${h}Z`;
};

const ROUND = "M-1.6 3L-1-12H1L1.6 3ZM-13-14A8 8 0 0 1-9-25A10 10 0 0 1 9-27A8.5 8.5 0 0 1 13-13A7 7 0 0 1 4-9H-5A7 7 0 0 1-13-14Z";
const PINE = "M-1.4 3V-6H1.4V3ZM0-37L6-25H3.4L9-15H5L12-4H-12L-5-15H-9L-3.4-25H-6Z";

// The country as it goes by a train or a bicycle: far hills, a village, and
// what stands along the way.
export function Passing({ w, h, seed, p, lights, right, poles, floor }: { w: number; h: number; seed: number; p: Ink; lights: boolean; right?: boolean; poles?: boolean; floor: number }) {
  const wide = Math.max(w, 720);
  const k = isWide(w) ? 1 : 0.62;
  const random = seeded(hash(`passing:${seed}`));
  const colours = [["#8fb3bd", "#6f9d86", "#4f8060"], ["#b3a3c4", "#c39a86", "#9a7a62"], ["#a3b7cf", "#7fa7a0", "#567f7c"], ["#c9b18f", "#a9aa68", "#7d8b4c"]][seed % 4];
  const far = rolling(wide, floor - h * 0.26, h * 0.055, [2, 5], seed % 7);
  const mid = rolling(wide, floor - h * 0.13, h * 0.035, [1, 3], seed % 5);
  const near = rolling(wide, floor - h * 0.05, h * 0.012, [1, 4], 2);
  const things = Array.from({ length: isWide(w) ? 22 : 13 }, (_, i, ) => ({ x: ((i + random() * 0.7) * wide) / (isWide(w) ? 22 : 13), what: random(), size: 0.75 + random() * 0.5, lit: random() < 0.6 }));
  return (
    <>
      <Going wide={wide} seconds={190} right={right}>
        <path d={strip(wide, h, far)} fill={p(colours[0])} />
      </Going>
      <Going wide={wide} seconds={78} right={right}>
        <path d={strip(wide, h, mid)} fill={p(colours[1])} />
        {things.map(({ x, what, size, lit }, i) => (
          <g key={i} transform={`translate(${x.toFixed(1)} ${(mid(x) + 1).toFixed(1)}) scale(${(size * k * 1.1).toFixed(2)})`}>
            {what < 0.3 ? (
              <>
                <path d="M-9 3V-9L0-18L9-9V3Z" fill={p(PAPER)} />
                <path d="M-11-7.6L0-19L11-7.6L9-6.6L0-15.6L-9-6.6Z" fill={p(TILE.red)} />
                <path d="M-2.6-7H2.6V-1H-2.6Z" fill={lights && lit ? LIGHT.lamp : p(STEEL[2])} />
              </>
            ) : (
              <path d={what < 0.65 ? ROUND : PINE} fill={p(colours[2])} />
            )}
          </g>
        ))}
      </Going>
      <Going wide={wide} seconds={poles ? 17 : 24} right={right}>
        <path d={strip(wide, h, near)} fill={p(colours[2])} />
        <path d={things.map(({ x, size }) => `M${(x - 16 * size).toFixed(1)} ${(near(x) + 3).toFixed(1)}q${8 * size}-${15 * size} ${16 * size}-${3 * size}q${8 * size}-${10 * size} ${16 * size} ${4 * size}Z`).join("")} fill={p(LEAF[1])} />
      </Going>
      {poles && (
        // Two poles and the wires between, quicker than all the rest.
        <Going wide={wide} seconds={7} right={right}>
          {[0, 1].map((i) => {
            const [a, b] = [(i * wide) / 2 + 40, ((i + 1) * wide) / 2 + 40];
            const top = h * 0.2;
            return (
              <g key={i} fill="none" stroke={p(WOOD.dark)}>
                <path d={`M${a} ${h}V${top - 8}M${a - 15 * k} ${top}H${a + 15 * k}`} strokeWidth={4.6 * k} />
                <path d={`M${a - 13 * k} ${top}Q${(a + b) / 2} ${top + h * 0.1} ${b - 13 * k} ${top}M${a + 13 * k} ${top}Q${(a + b) / 2} ${top + h * 0.12} ${b + 13 * k} ${top}`} strokeWidth="1" opacity="0.7" />
              </g>
            );
          })}
        </Going>
      )}
    </>
  );
}

// Space, whatever the hour: more stars, a galaxy and a big far planet.
function Space({ w, h, seed, p }: { w: number; h: number; seed: number; p: Ink }) {
  const random = seeded(hash(`space:${seed}`));
  const [light, shade] = pick(CLOTH, seed, "planet").map(p);
  const [x, y, r] = [w * (isWide(w) ? 0.86 : 0.9), h * 0.44, h * (isWide(w) ? 0.17 : 0.12)];
  return (
    <>
      <defs>
        <radialGradient id="galaxy">
          <stop offset="0" stopColor={SPACE.rock} stopOpacity="0.32" />
          <stop offset="1" stopColor={SPACE.rock} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx={w * 0.5} cy={h * 0.4} rx={w * 0.6} ry={h * 0.28} fill="url(#galaxy)" transform={`rotate(-14 ${w * 0.5} ${h * 0.4})`} />
      {Array.from({ length: Math.round(w / 9) }, (_, i) => (
        <circle key={i} className={i % 3 ? undefined : "sky-twinkle"} cx={random() * w} cy={random() * h} r={0.5 + random() * 1.1} fill={STAR.soft} opacity={0.35 + random() * 0.5} style={i % 3 ? undefined : { animationDelay: `${-random() * 5}s` }} />
      ))}
      <g transform={`translate(${x} ${y}) rotate(-18)`}>
        <path d={`M${-r * 1.7} 0A${r * 1.7} ${r * 0.42} 0 0 1 ${r * 1.7} 0`} fill="none" stroke={p(PAPER)} strokeOpacity="0.45" strokeWidth={r * 0.13} />
        <circle r={r} fill={shade} />
        <path d={`M${-r} 0A${r} ${r} 0 0 1 ${r * 0.3} ${-r * 0.95}A${r * 1.25} ${r * 1.25} 0 0 0 ${-r * 0.5} ${r * 0.86}A${r} ${r} 0 0 1 ${-r} 0Z`} fill={light} />
        <path d={`M${-r * 1.7} 0A${r * 1.7} ${r * 0.42} 0 0 0 ${r * 1.7} 0`} fill="none" stroke={p(PAPER)} strokeOpacity="0.75" strokeWidth={r * 0.13} />
      </g>
    </>
  );
}

// StoryBack is what a story has behind it that is not one of the wilds.
export function StoryBack({ story, ...t }: { story: "carriage" | "orbit" | "rider" } & Telling) {
  if (story === "orbit") return <Space {...t} />;
  return <Passing {...t} floor={story === "carriage" ? t.y - 10 * t.k : t.y + 4} right={story === "carriage"} poles={story === "carriage"} />;
}

// Grass, sand or snow under someone's feet, a little higher where they are.
function Mound({ w, h, x, y, k, p, colour, high = 8 }: Telling & { colour: string; high?: number }) {
  const line = (a: number) => y + 6 - Math.exp(-(((a - x) / (260 * k)) ** 2)) * high * k + Math.sin(a / 61) * 1.6;
  return (
    <>
      <path d={along(w, 8, line, h)} fill={p(colour)} />
      <path d={Array.from({ length: Math.round(w / 26) }, (_, i) => i * 26 + ((i * 7) % 13)).map((a) => `M${a} ${(line(a) + 1).toFixed(1)}q-1-6-4-8M${a + 3} ${(line(a) + 1).toFixed(1)}q1-7 4-9`).join("")} fill="none" stroke={p(colour)} strokeWidth="1.8" strokeLinecap="round" />
    </>
  );
}

// Someone sitting on the ground from the side, looking left, knees up: the
// neck at 0,-66.
function Sitting({ who, children, legs }: { who: ReturnType<typeof personOf>; children?: ReactNode; legs: [string, string] }) {
  return (
    <>
      <path d="M10-8Q-22-54-36-36L-44-2" fill="none" stroke={legs[1]} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M-6-66C-20-58-24-30-20 0H30C34-30 28-58 12-68Z" fill={who.top[1]} />
      <path d="M14-7Q-14-46-26-32L-34-2" fill="none" stroke={legs[0]} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M-28 3H-48Q-50-5-42-6L-30-7Z" fill={WOOD.dark} />
      {children}
    </>
  );
}

// A hill, a telescope, and all night. By day there is nothing to do but
// sleep in the grass.
function Stargazer(t: Telling) {
  const { p, seed, x, y, k, lights, wet } = t;
  const who = personOf(seed, "stargazer", p);
  const hat = p(pick(CLOTH, seed, "hat")[0]);
  const legs = LEGS.map(p) as [string, string];
  const snowy = seed % 5 === 0;
  return (
    <>
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {/* The tent, lit from inside. */}
        <g transform={`translate(${lights || wet ? 150 : 176} 2)`}>
          <path d="M-62 2L-8-84L52 2Z" fill={p(CLOTH[0][1])} />
          <path d="M-62 2L-8-84L18 2Z" fill={p(CLOTH[0][0])} />
          <path d="M-30 2L-9-56L4 2Z" fill={lights ? LIGHT.lampGlow : p(WOOD.dark)} />
          {lights && <Pool x={-10} y={-20} r={70} />}
        </g>
        <path d="M-52 4L-24-74L4 4M-24-74V2" fill="none" stroke={p(WOOD.light)} strokeWidth="5.4" strokeLinecap="round" />
        <g transform="translate(-24 -78) rotate(28)">
          <g className={lights ? "sky-wag" : undefined} style={{ "--turn": "1.6deg", animationDuration: "16s" } as CSSProperties}>
            <path d="M-92-13H-18V13H-92ZM-18-9H30V9H-18Z" fill={p(PAPER)} />
            <path d="M-100-16H-86V16H-100Z" fill={p(CLOTH[6][0])} />
            <path d="M-26-13H-14V13H-26ZM30-6H44V6H30Z" fill={p(STEEL[2])} />
            <path d="M-92 4H-26V13H-92ZM-14 3H30V9H-14Z" fill={p(STEEL[1])} opacity="0.55" />
            <path d="M-50-16V-20H-20V-16Z" fill={p(STEEL[2])} />
          </g>
        </g>
        {lights || wet ? (
          <g transform="translate(60 4) scale(1.16)">
            {wet && <g transform="translate(16 -64)"><Umbrella p={p} colour={CLOTH[1][0]} tall={58} /></g>}
            <g className="sky-breath">
              <Sitting who={who} legs={legs}>
                <g transform="translate(-1 -60)">
                  <SideHead who={who} eyes="open" hat={hat} turn={14} late={-1} />
                </g>
                <Arm d="M8-54Q-4-28-30-48" hand={[-38, -54]} colour={who.top[0]} skin={who.skin[0]} wide={15} />
              </Sitting>
            </g>
          </g>
        ) : (
          // Propped on a rucksack, hat pulled down, one knee up.
          <g transform="translate(66 4)">
            <path d="M-26 2V-34Q-26-48-10-48H6Q18-48 18-34V2Z" fill={p(CLOTH[1][1])} />
            <path d="M-20-24H8V-6H-20Z" fill={p(CLOTH[1][0])} />
            <g className="sky-breath">
              <path d="M62-8L96-38L116-4" fill="none" stroke={legs[1]} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M66-7H128" stroke={legs[0]} strokeWidth="15" strokeLinecap="round" />
              <path d="M122 2V-16Q130-20 136-14V2Z" fill={p(WOOD.dark)} />
              <g transform="translate(13 -31) rotate(34) scale(-1 1)"><SideHead who={who} eyes="closed" hat={hat} nods={false} /></g>
              <path d="M-2-38Q14-54 34-36L74-14V2H10Q-8-10-2-38Z" fill={who.top[1]} />
              <Arm d="M20-28Q30-8 52-12" hand={[60, -13]} colour={who.top[0]} skin={who.skin[0]} wide={13} />
            </g>
            {/* The book it started with. */}
            <path d="M40-22L58-32L76-22L74-17L58-26L42-17Z" fill={p(pick(CLOTH, seed, "book")[0])} />
          </g>
        )}
        <g transform="translate(-122 4)">
          {lights && <Pool x={0} y={-12} r={44} />}
          <path d="M-7 0V-20H7V0ZM-9-22H9V-19H-9ZM-5-22Q0-34 5-22" fill={lights ? LIGHT.lamp : p(STEEL[0])} stroke={p(WOOD.dark)} strokeWidth="1.8" />
        </g>
        {seed % 2 === 1 && <g transform="translate(-158 5) scale(0.9)"><Dog seed={seed} p={p} /></g>}
      </g>
      <Mound {...t} colour={snowy ? "#a9c6dc" : "#3f6b52"} />
    </>
  );
}

// A fire, a guitar, and someone burning a marshmallow.
function Campfire(t: Telling) {
  const { p, seed, x, y, k, lights, wet, w } = t;
  const one = personOf(seed, "camp one", p);
  const two = personOf(seed, "camp two", p, one);
  const legs = LEGS.map(p) as [string, string];
  const other = ["#7a5a48", "#5a4035"].map(p) as [string, string];
  return (
    <>
      <g fill={p("#2f5a4a")}>
        {[-0.1, 0.02, 0.86, 0.96].map((share, i) => (
          <path key={share} d={PINE} transform={`translate(${x + (share - 0.45) * (isWide(w) ? 560 : 330)} ${y + 2}) scale(${(k * [4.6, 3.4, 4, 5.2][i]).toFixed(2)})`} />
        ))}
      </g>
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {lights && <Pool x={0} y={-24} r={190} />}
        {wet && <path d="M-176-128L0-158L182-124L176-114L0-140L-170-118Z" fill={p(CLOTH[4][1])} />}
        <path d="M-150 6V-8Q-150-16-140-16H-70Q-60-16-60-8V6ZM66 6V-8Q66-16 76-16H146Q156-16 156-8V6Z" fill={p(WOOD.mid)} />
        {/* The one with the guitar looks right; the other looks left. */}
        <g transform="translate(-106 -12) scale(-1.04 1.04)">
          <g className="sky-breath">
            <Sitting who={one} legs={legs}>
              <g transform="translate(0 -60)"><SideHead who={one} eyes="down" turn={-6} /></g>
              <g transform="translate(-14 -30) rotate(16)">
                <path d="M-22-14Q-6-24 2-14T22-15Q34 0 22 15Q10 20 2 13T-22 14Q-32 0-22-14Z" fill={p("#c98549")} />
                <circle cx="-4" r="6" fill={p(WOOD.dark)} />
                <path d="M-6-3.4H-74V3.4H-6Z" fill={p(WOOD.dark)} />
                <path d="M-74-6H-90V6H-74Z" fill={p(WOOD.mid)} />
                <path d="M16-2H-80M16 0H-80M16 2H-80" stroke={p(PAPER)} strokeOpacity="0.6" strokeWidth="0.6" />
              </g>
              <Arm d="M4-54Q-4-36-44-42" hand={[-50, -43]} colour={one.top[1]} skin={one.skin[0]} wide={12} />
              <g className="sky-keys" style={{ animationDuration: "0.9s" }}>
                <Arm d="M10-54Q24-30-6-26" hand={[-13, -27]} colour={one.top[0]} skin={one.skin[0]} wide={14} />
              </g>
            </Sitting>
          </g>
        </g>
        <g transform="translate(112 -12) scale(1.04)">
          <g className="sky-breath" style={{ animationDelay: "-2s" }}>
            <Sitting who={two} legs={other}>
              <g transform="translate(0 -60)"><SideHead who={two} eyes="open" hat={seed % 2 ? p(pick(CLOTH, seed, "hat")[0]) : undefined} late={-2} /></g>
              <path d="M-34-36L-88-28" stroke={p(WOOD.light)} strokeWidth="2.2" strokeLinecap="round" />
              <path d="M-96-33H-84V-23H-96Z" fill={p(PAPER)} />
              <Arm d="M10-54Q12-30-28-36" hand={[-35, -37]} colour={two.top[0]} skin={two.skin[0]} wide={14} />
            </Sitting>
          </g>
        </g>
        <Steam x={4} y={-54} size={2} />
        <path d="M-24 6L22-8M24 6L-22-8" stroke={p(WOOD.dark)} strokeWidth="9" strokeLinecap="round" />
        {FIRE.map((colour, i) => (
          <g key={colour} transform={`translate(0 -4) scale(${(1.35 - i * 0.36) * (lights ? 1 : 0.8)})`}>
            <path className="sky-crown" style={{ animationDuration: `${1.2 + i * 0.33}s`, "--lean": "5deg" } as CSSProperties} d="M-17 0C-22-18-8-22-9-38C0-32 2-26 3-20C6-26 8-28 8-34C18-22 22-10 16 0Z" fill={colour} />
          </g>
        ))}
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <circle key={i} className="sky-ember" cx={(i - 2.5) * 6} cy="-40" r="1.8" fill={FIRE[1 + (i % 2)]} style={{ "--drift": `${(i % 2 ? 1 : -1) * (8 + i * 5)}px`, animationDelay: `${-i * 0.7}s` } as CSSProperties} />
        ))}
        {seed % 2 === 0 && <g transform="translate(-34 8) scale(-0.6 0.6)"><Dog seed={seed} p={p} /></g>}
      </g>
      <Mound {...t} colour="#31553f" high={2} />
    </>
  );
}

// Two on the edge of a roof, over the city, not saying much.
function Ledge(t: Telling) {
  const { p, seed, x, y, k, w, h, lights, wet, time } = t;
  const one = personOf(seed, "ledge one", p);
  const two = personOf(seed, "ledge two", p, one);
  const phones = p(pick(CLOTH, seed, "phones")[0]);
  const back = (who: ReturnType<typeof personOf>, hood?: boolean) => (
    <>
      <path d="M-36 6C-42-30-38-62-16-68H16C38-62 42-30 36 6Z" fill={who.top[0]} />
      <path d="M-26-46Q-34-22-29 4M26-46Q34-22 29 4" fill="none" stroke={who.top[1]} strokeWidth="2.4" strokeLinecap="round" />
      {hood && <path d="M-18-68Q0-46 18-68L15-50Q0-38-15-50Z" fill={who.top[1]} />}
    </>
  );
  return (
    <>
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {/* A water tank and an aerial. */}
        <path d="M128 0V-40M186 0V-40M128-20L186-40M186-20L128-40" stroke={p(WOOD.dark)} strokeWidth="4" />
        <path d="M120-40V-98H194V-40ZM114-98L157-122L200-98Z" fill={p(WOOD.mid)} />
        <path d="M120-82H194M120-58H194M138-98V-40M157-98V-40M176-98V-40" stroke={p(WOOD.dark)} strokeOpacity="0.5" strokeWidth="1.8" />
        <path d="M-160 0V-108M-184-100H-136M-178-86H-142M-172-72H-148" stroke={p(STEEL[2])} strokeWidth="2.6" />
      </g>
      <rect y={y} width={w} height={h} fill={p("#6d5560")} />
      <rect y={y - 5} width={w} height="10" fill={p("#8e717a")} />
      <g transform={`translate(${x} ${y - 4}) scale(${k})`}>
        <g transform="translate(-38 0) scale(1.14)">
          <g className="sky-breath">
            {back(one, true)}
            <g transform="translate(0 -70)"><BackHead who={one} phones={seed % 2 ? phones : undefined} turn={time === "late" ? 8 : 5} late={-1} /></g>
          </g>
        </g>
        <g transform="translate(42 0) scale(1.06)">
          <g className="sky-breath" style={{ animationDelay: "-2.1s" }}>
            {back(two)}
            <g transform="translate(0 -70)"><BackHead who={two} turn={time === "late" || time === "dusk" ? -7 : -4} late={-3} /></g>
          </g>
        </g>
        {wet && <g transform="translate(4 -40) scale(1.7)"><Umbrella p={p} colour={CLOTH[6][0]} tall={70} /></g>}
        <g transform="translate(-116 2) scale(0.8)"><CatBack seed={seed} p={p} late={-2} /></g>
        <path d="M92 2V-18Q92-22 96-22H104Q108-22 108-18V2ZM112 2L114-14H126L128 2Z" fill={p(CLOTH[0][0])} />
      </g>
      {lights && <Pool x={x} y={y - 90 * k} r={150 * k} strength={0.4} />}
    </>
  );
}

// A ramen stall, open for as long as anyone is hungry.
function Ramen(t: Telling) {
  const { p, seed, x, y, k, w, h, lights } = t;
  const cook = personOf(seed, "cook", p);
  const first = personOf(seed, "guest one", p, cook);
  const guests = [first, personOf(seed, "guest two", p, first)];
  return (
    <>
      <rect y={y} width={w} height={h} fill={p("#4c4658")} />
      <rect y={y} width={w} height="3" fill={p("#756b80")} />
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        {lights && <Pool x={0} y={-80} r={230} />}
        <path d="M-132 0V-136H-122V0ZM122 0V-136H132V0Z" fill={p(WOOD.dark)} />
        <path d="M-122-132H122V-40H-122Z" fill={lights ? LIGHT.lampGlow : p("#a97e58")} opacity={lights ? 0.42 : 0.9} />
        {/* Bowls on the shelf, and the menu. */}
        <path d="M-116-92H-52V-88H-116ZM54-92H116V-88H54Z" fill={p(WOOD.mid)} />
        {[-108, -92, -76, -60].map((a, i) => <path key={a} d={`M${a - 7}-100H${a + 7}Q${a + 6}-92 ${a}-92T${a - 7}-100Z`} fill={p(i % 2 ? PAPER : TILE.red)} />)}
        {[62, 78, 94, 110].map((a) => <path key={a} d={`M${a - 5}-88H${a + 5}V-62H${a - 5}ZM${a}-84V-66`} fill={p(PAPER)} stroke={p(WOOD.dark)} strokeWidth="1.4" />)}
        <g transform="translate(-4 -62) scale(1.02)">
          <g className="sky-breath">
            <path d="M-32 40C-38 24-34 8-14 2H14C34 8 38 24 32 40Z" fill={p(PAPER)} />
            <path d="M-12 2L0 18L12 2" fill="none" stroke={p(CLOTH[4][1])} strokeWidth="4" />
            <FrontHead who={cook} band={p(TILE.red)} eyes="open" looks={-2} />
          </g>
        </g>
        <path d="M34-40V-54H78V-40Z" fill={p(STEEL[1])} />
        <Steam x={50} y={-56} size={2.2} />
        <Steam x={64} y={-56} size={2.6} />
        <path d="M-140-42H140V-32H-140Z" fill={p(WOOD.light)} />
        <path d="M-130-32H130V2H-130Z" fill={p(WOOD.mid)} />
        <path d="M-130-30H130M-90-32V2M-45-32V2M0-32V2M45-32V2M90-32V2" stroke={p(WOOD.dark)} strokeOpacity="0.5" strokeWidth="2" />
        {[-62, 60].map((a) => (
          <g key={a}>
            <path d={`M${a - 14}-54H${a + 14}Q${a + 12}-42 ${a}-42T${a - 14}-54Z`} fill={p(TILE.red)} />
            <Steam x={a} y={-56} />
          </g>
        ))}
        {/* The roof and its curtain. */}
        <path d="M-164-128L-140-158H140L164-128Z" fill={p(TILE.redDark)} />
        <path d="M-168-130H168V-122H-168Z" fill={p(WOOD.dark)} />
        {[-2, -1, 0, 1, 2].map((i) => (
          <g key={i} transform={`translate(${i * 46} -122)`}>
            <g className="sky-flag" style={{ animationDelay: `${-(i + 2) * 0.8}s` }}>
              <path d="M-22 0H22V22H-22Z" fill={p(TILE.red)} />
              <circle cy="11" r="6.4" fill={p(TILE.cream)} />
              <path d="M-3 11A3 3 0 1 1 1 14" fill="none" stroke={p(TILE.red)} strokeWidth="1.6" strokeLinecap="round" />
            </g>
          </g>
        ))}
        {guests.map((who, i) => (
          <g key={i} transform={`translate(${i ? 62 : -66} 4)`}>
            <path d="M-14 6V-8M14 6V-8" stroke={p(WOOD.dark)} strokeWidth="4" />
            <g className="sky-breath" style={{ animationDelay: `${-i * 1.9}s` }}>
              <path d="M-28-6C-34-34-30-56-13-60H13C30-56 34-34 28-6Z" fill={who.top[0]} />
              <g transform="translate(0 -61) scale(0.86)"><BackHead who={who} turn={i ? -5 : 4} late={-i * 1.3} /></g>
            </g>
            <path d="M-24-10H24V-3H-24Z" fill={p(WOOD.mid)} />
          </g>
        ))}
        {seed % 2 === 1 && <g transform="translate(168 6) scale(0.62)"><CatBack seed={seed} p={p} /></g>}
      </g>
    </>
  );
}

// An astronaut on a planet too small for anyone else, fishing for stars.
function Orbit(t: Telling) {
  const { p, seed, x, y, k, w, h, wet } = t;
  const [flag] = pick(CLOTH, seed, "flag").map(p);
  const suit = { cloth: p(SUIT.cloth), shade: p(SUIT.shade), trim: p(SUIT.trim) };
  const r = isWide(w) ? 520 : 380;
  return (
    <>
      <circle cx={x} cy={y + r * k} r={r * k} fill={p(SPACE.rock)} />
      <circle cx={x + 26 * k} cy={y + (r + 26) * k} r={r * k} fill={p(SPACE.rockDark)} />
      <rect y={y + r * k} width={w} height={h} fill={p(SPACE.rockDark)} />
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        <g fill={p(SPACE.rockDark)}>
          <ellipse cx="-104" cy="24" rx="17" ry="5" />
          <ellipse cx="66" cy="9" rx="13" ry="3.6" />
        </g>
        <g transform="translate(98 12)">
          <path d="M0 0V-76" stroke={p(STEEL[0])} strokeWidth="3" strokeLinecap="round" />
          <path className="sky-flag" d="M1-75Q14-82 26-74T48-74V-48Q36-42 24-48T1-48Z" fill={flag} />
        </g>
        {/* A rose under glass, or near enough. */}
        <g transform="translate(140 22)">
          <path d="M0 0V-20" stroke={p(LEAF[1])} strokeWidth="2.4" />
          <path d="M0-10Q-9-11-9-18Q-1-18 0-10" fill={p(LEAF[0])} />
          <circle cy="-24" r="6" fill={BLUSH} />
          <path d="M-15 0V-24A15 15 0 0 1 15-24V0Z" fill={LIGHT.water} opacity="0.2" stroke={LIGHT.water} strokeWidth="1.2" />
        </g>
        <g transform="translate(-6 0) scale(1.16)">
          {wet && <g transform="translate(30 -60)"><Umbrella p={p} colour={CLOTH[3][0]} tall={62} /></g>}
          <g className="sky-breath">
            {/* The pack, the legs over the edge, the suit. */}
            <path d="M14-66H40Q46-66 46-60V-14Q46-8 40-8H14Z" fill={suit.shade} />
            <path d="M4-10H-34L-42 16" fill="none" stroke={suit.shade} strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M10-8H-24L-30 18" fill="none" stroke={suit.cloth} strokeWidth="19" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M-40 14H-19V24H-46Q-48 16-40 14Z" fill={suit.trim} />
            <path d="M-16-66C-24-46-22-18-18 0H24C30-22 28-50 20-66Z" fill={suit.cloth} />
            <path d="M-14-34H6V-20H-14Z" fill={suit.shade} />
            <path d="M-11-29H-6M-3-29H2M-11-24H0" stroke={suit.trim} strokeWidth="2.4" strokeLinecap="round" />
            <g transform="translate(0 -64)">
              <g className="sky-nod" style={{ "--turn": "-5deg", animationDuration: "7s" } as CSSProperties}>
                <circle cx="0" cy="-26" r="32" fill={suit.cloth} />
                <path d="M-30-26C-30-46-16-50-4-49C10-48 15-38 15-26S8-4-8-4S-30-10-30-26Z" fill={p(SUIT.visor)} />
                <path d="M-23-36Q-18-44-8-43" fill="none" stroke={STAR.bright} strokeOpacity="0.75" strokeWidth="3.4" strokeLinecap="round" />
                <path d="M-1-12L5-20" stroke={STAR.bright} strokeOpacity="0.4" strokeWidth="2.6" strokeLinecap="round" />
                <path d="M22-26A8 8 0 1 1 22-10Z" fill={suit.trim} />
              </g>
            </g>
          </g>
          <g transform="translate(4 -48)">
            <g className="sky-wag" style={{ "--turn": "1.6deg", animationDuration: "6s" } as CSSProperties}>
              <path d="M-38 14Q-92-30-138-46" fill="none" stroke={p(WOOD.light)} strokeWidth="3" strokeLinecap="round" />
              <path d="M-138-46V28" stroke={STAR.soft} strokeWidth="0.9" />
              <path className="sky-breathe" d="M-138 28L-135 35L-128 35.4L-133.6 40L-132 47L-138 43L-144 47L-142.4 40L-148 35.4L-141 35Z" fill={STAR.bright} style={{ transformBox: "fill-box", transformOrigin: "center" }} />
              <Arm d="M4-2Q-4 22-32 16" hand={[-40, 14]} colour={suit.cloth} skin={suit.trim} wide={17} />
            </g>
          </g>
        </g>
      </g>
    </>
  );
}

// The end of a pier, a line in the water, no hurry.
function Pier(t: Telling) {
  const { p, seed, x, y, k, w, h, wet, lights } = t;
  const who = personOf(seed, "pier", p);
  const legs = LEGS.map(p) as [string, string];
  const wide = isWide(w);
  // It starts before the first of its lamps and runs off the right edge.
  const start = wide ? w * 0.42 : -10;
  const posts = Array.from({ length: Math.ceil((w - start) / (92 * k)) }, (_, i) => start + 18 + i * 92 * k);
  const line = -150;
  return (
    <>
      <path d={posts.map((a) => `M${a} ${y}V${h}`).join("")} stroke={p(WOOD.dark)} strokeWidth={11 * k} />
      <g transform={`translate(${x} ${y}) scale(${k})`}>
        <g transform="translate(-86 40)">
          <g className="sky-leap" style={{ animationDelay: `${-(seed % 9)}s` }}>
            <path d="M-12 0Q0-9 12 0Q0 9-12 0ZM10 0L20-7V7Z" fill={p(STEEL[0])} />
          </g>
        </g>
        <g transform="translate(8 0) scale(1.18)">
          {/* Legs over the edge. */}
          <path d="M8-6H-20L-24 28" fill="none" stroke={legs[1]} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
          {wet && <g transform="translate(20 -60)"><Umbrella p={p} colour={CLOTH[6][0]} tall={60} /></g>}
          <g className="sky-breath">
            <path d="M-8-66C-22-58-24-30-20 2H28C32-30 26-58 12-68Z" fill={who.top[1]} />
            <g transform="translate(0 -60)"><SideHead who={who} eyes={seed % 3 ? "open" : "closed"} hat={undefined} turn={3} />
              {/* A straw hat. */}
              <path d="M-42-42Q-6-58 34-38Q0-32-42-42Z" fill={p("#e3c27c")} />
              <path d="M-22-46Q-20-67 1-67T22-44Q0-52-22-46Z" fill={p("#eed496")} />
              <path d="M-22-47Q0-54 22-45L22-50Q0-60-22-53Z" fill={p(pick(CLOTH, seed, "ribbon")[0])} />
            </g>
          </g>
          <g transform="translate(6 -50)">
            <g className="sky-wag" style={{ "--turn": "1.2deg", animationDuration: "7s" } as CSSProperties}>
              <path d={`M-30 18Q-90-28 ${line}-42`} fill="none" stroke={p(WOOD.light)} strokeWidth="2.8" strokeLinecap="round" />
              <path d={`M${line}-42Q${line - 6} 30 ${line - 4} 84`} fill="none" stroke={STAR.soft} strokeOpacity="0.8" strokeWidth="0.9" />
              <circle cx={line - 4} cy="84" r="4.4" fill={p(TILE.red)} />
              <Arm d="M4-4Q0 22-26 18" hand={[-34, 17]} colour={who.top[0]} skin={who.skin[0]} wide={15} />
            </g>
          </g>
          <path d="M14-5H-14L-17 30" fill="none" stroke={legs[0]} strokeWidth="15" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <g transform="translate(96 0)">{seed % 2 ? <Dog seed={seed} p={p} /> : <g transform="scale(0.72)"><CatBack seed={seed} p={p} /></g>}</g>
        <path d="M130 0L134-24H158L162 0Z" fill={p(STEEL[1])} />
        <path d="M133-24Q146-44 159-24" fill="none" stroke={p(STEEL[2])} strokeWidth="2.4" />
      </g>
      <rect x={start} y={y - 1} width={w - start} height={9 * k} fill={p(WOOD.light)} />
      <path d={Array.from({ length: Math.ceil((w - start) / (24 * k)) }, (_, i) => `M${(start + i * 24 * k).toFixed(1)} ${y}v${8 * k}`).join("")} stroke={p(WOOD.dark)} strokeWidth="1.6" />
      <rect x={start} y={y + 8 * k} width={w - start} height={5 * k} fill={p(WOOD.dark)} />
      {lights && (
        <g stroke={LIGHT.lamp} strokeLinecap="round" opacity="0.45">
          {[0, 1, 2].map((i) => <path key={i} className="sky-shimmer" style={{ animationDelay: `${-i}s` }} d={`M${x - 180 * k + i * 3} ${y + (20 + i * 7) * k}h${(26 - i * 6) * k}`} strokeWidth="1.8" />)}
        </g>
      )}
    </>
  );
}

// Down a country road on a bicycle, five kites on a string behind.
function Rider(t: Telling) {
  const { p, seed, x, y, k, w, h, lights, wet } = t;
  const who = personOf(seed, "rider", p);
  const [frame, frameDark] = pick(CLOTH, seed, "frame").map(p);
  const [scarf] = pick(CLOTH, seed + 1, "scarf").map(p);
  const legs = LEGS.map(p);
  const wheel = (cx: number) => (
    <g transform={`translate(${cx} -31)`}>
      <circle r="29" fill="none" stroke={p(WOOD.dark)} strokeWidth="4.4" />
      <circle r="26" fill="none" stroke={p(STEEL[0])} strokeWidth="1.4" />
      <g className="sky-rays" style={{ animationDuration: "1.9s" }}>
        <path d={[0, 1, 2, 3, 4].map((i) => `M0 0L${(Math.cos(i * 1.2566) * 26).toFixed(1)} ${(Math.sin(i * 1.2566) * 26).toFixed(1)}`).join("")} stroke={p(STEEL[0])} strokeWidth="1.2" />
      </g>
      <circle r="3.6" fill={p(STEEL[1])} />
    </g>
  );
  // Shoes on the pedals; a long coat hides the knees.
  const foot = (dark: string, delay: string) => (
    <g transform="translate(2 -27)">
      <g className="sky-pedal" style={{ animationDelay: delay }}>
        <path d="M-4-34L0-2" stroke={dark} strokeWidth="10" strokeLinecap="round" />
        <path d="M-6-3H9Q14-3 14 3H-6Z" fill={p(WOOD.dark)} />
      </g>
    </g>
  );
  return (
    <>
      <defs>
        <linearGradient id="bike-lamp">
          <stop offset="0" stopColor={LIGHT.lamp} stopOpacity="0.45" />
          <stop offset="1" stopColor={LIGHT.lamp} stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect y={y - 2} width={w} height={h} fill={p("#8a7f78")} />
      <rect y={y - 2} width={w} height="3" fill={p("#b5a99c")} />
      <g className="sky-scroll" style={{ "--from": "0px", "--to": "-80px", animationDuration: "0.62s" } as CSSProperties}>
        <path d={Array.from({ length: Math.ceil(w / 80) + 2 }, (_, i) => `M${i * 80} ${y + 20 * k}h38`).join("")} stroke={p(PAPER)} strokeOpacity="0.5" strokeWidth={3 * k} />
      </g>
      <g transform={`translate(${x + 10 * k} ${y + 10 * k}) scale(${1.02 * k})`}>
        <g className="sky-keys" style={{ animationDuration: "1.3s" }}>
          {lights && <path d="M78-65L230-34V14L78-57Z" fill="url(#bike-lamp)" />}
          {foot(legs[1], "-0.8s")}
          {wheel(-58)}
          {wheel(66)}
          <path d="M-58-31L-24-70L42-74L2-27ZM-24-70L2-27H-58M66-31L44-84" fill="none" stroke={frame} strokeWidth="5" strokeLinejoin="round" strokeLinecap="round" />
          <path d="M44-84Q46-94 34-94" fill="none" stroke={frameDark} strokeWidth="4.4" strokeLinecap="round" />
          <path d="M-40-82H-10Q-12-74-24-74T-40-82Z" fill={p(WOOD.dark)} />
          {/* A basket, with bread or flowers in it. */}
          {seed % 2 ? (
            <path d="M58-88L74-116M66-88L84-112" stroke={p("#d99a5b")} strokeWidth="8" strokeLinecap="round" />
          ) : (
            <g transform="translate(68 -84)"><Plant x={0} size={0.6} leaf={p(LEAF[2])} pot={p(WOOD.mid)} /></g>
          )}
          <path d="M50-92H88L83-68H55Z" fill={p(WOOD.light)} />
          <path d="M52-84H86M54-76H84M62-92L64-68M76-92L74-68" stroke={p(WOOD.dark)} strokeOpacity="0.5" strokeWidth="1.4" />
          <circle cx="78" cy="-61" r="4.4" fill={lights ? LIGHT.lamp : p(STEEL[0])} />
          {foot(legs[0], "0s")}
          <g transform="translate(-20 -84)">
            {wet && <g transform="translate(18 -58)"><Umbrella p={p} colour={CLOTH[1][0]} tall={66} /></g>}
            {/* Looking right. */}
            <path d="M-13 2C-18-24-10-52 6-60L24-56C28-34 24-14 30 14Q6 26-16 18Z" fill={who.top[0]} />
            <path d="M8 18Q14-10 20-24" fill="none" stroke={who.top[1]} strokeWidth="2.4" strokeLinecap="round" />
            <g transform="translate(12 -60)">
              <g className="sky-wag" style={{ "--turn": "7deg", animationDuration: "1.3s" } as CSSProperties}>
                <path d="M-4 1Q-26-6-42 3T-74-2L-72 9Q-56 14-40 13T-4 11Z" fill={scarf} />
              </g>
              <g transform="scale(-1 1)"><SideHead who={who} eyes="open" turn={2} hat={wet ? undefined : seed % 3 === 0 ? scarf : undefined} /></g>
              <path d="M-13-4H14V8H-13Z" fill={scarf} />
            </g>
            <Arm d="M12-46Q26-22 50-14" hand={[56, -12]} colour={who.top[1]} skin={who.skin[0]} wide={14} />
          </g>
        </g>
      </g>
    </>
  );
}

// Strings from the kites to the bicycle, behind it.
export function KiteStrings({ spots, x, y, k }: { spots: { x: number; y: number; size: number }[]; x: number; y: number; k: number }) {
  const [hx, hy] = [x - 30 * k, y - 66 * k];
  return <path d={spots.map((s) => `M${s.x.toFixed(1)} ${(s.y + 8).toFixed(1)}Q${((s.x + hx) / 2).toFixed(1)} ${((s.y + hy) / 2 + 26).toFixed(1)} ${hx.toFixed(1)} ${hy.toFixed(1)}`).join("")} fill="none" stroke={PAPER} strokeOpacity="0.45" strokeWidth="0.9" />;
}

const OUTING: Record<Outing, (t: Telling) => ReactNode> = { stargazer: Stargazer, campfire: Campfire, ledge: Ledge, ramen: Ramen, orbit: Orbit, pier: Pier, rider: Rider };

export function OutingScene({ story, ...telling }: Telling & { story: Outing }) {
  const Draw = OUTING[story];
  return <Draw {...telling} />;
}
