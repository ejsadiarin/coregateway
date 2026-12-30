import type { ReactNode } from "react";
import { hash, seeded } from "@/lib/daily";
import { BLUSH, FESTIVE, FUR, HAIR, LIGHT, PAPER, SKIN, STAR, STEEL, WEAR, WOOD } from "@/lib/sky-colors";

// Who is in the stories of Home's sky: men with short black hair and light
// skin, so that whoever is in the picture could be the owner; a cat, a dog.
// The one a scene is about always has the same face and hair, and the visit's
// seed picks the clothes. Who sits with him has another cut and may wear
// glasses. A head is drawn around the top of its neck, 0,0.

export type Ink = (hex: string) => string;
type Pair = [light: string, shade: string];
export interface Person {
  skin: Pair;
  hair: Pair;
  top: Pair;
  // Hair: a crop, a side parting, a fringe, or brushed up.
  style: number;
  glasses: boolean;
}

// beside is who he sits with, which makes him someone else.
export function personOf(seed: number, name: string, p: Ink, beside?: Person): Person {
  const random = seeded(hash(`${name}:${seed}`));
  const paint = (pair: string[]) => pair.map(p) as Pair;
  const tops = WEAR.map(paint).filter((top) => top[0] !== beside?.top[0]);
  const top = tops[Math.floor(random() * tops.length)];
  if (!beside) return { skin: paint(SKIN[0]), hair: paint(HAIR[0]), top, style: 0, glasses: false };
  return { skin: paint(SKIN[1]), hair: paint(HAIR[1]), top, style: beside.style === 0 ? 1 + Math.floor(random() * 3) : (beside.style % 3) + 1, glasses: random() < 0.4 };
}

const INK = "#2a1f2b";

// The back of the hair, behind the neck, and its front over the brow.
const SIDE_BACK = [
  "M-12-54C-4-66 20-63 23-42C25-30 22-22 15-16L10-24L2-26Z",
  "M-12-54C-4-66 20-63 23-42C25-30 22-22 15-16L10-24L2-26Z",
  "M-12-54C-4-66 20-63 23-42C25-30 22-22 15-16L10-24L2-26Z",
  "M-12-54C-4-66 20-63 23-42C25-30 22-22 15-16L10-24L2-26Z",
];
const FRINGE = [
  "M-24-39L-27-47L-23-52L-24-58L-15-61L-9-68L-1-65L8-67L13-61Q22-56 21-42L18-34L12-33L10-40Q6-45 2-46L-4-43L-9-47L-14-42L-19-45Z",
  "M-22-46C-25-58-14-69 2-67C15-66 23-56 21-42L18-34L12-33L10-41C2-44-4-50-7-56C-10-50-15-46-22-46Z",
  "M-25-35C-28-54-14-68 4-66C17-64 23-54 21-41L18-34L12-33L10-41L3-44L-1-37L-6-42L-11-35L-15-41L-19-34Z",
  "M-22-47L-27-60L-18-63L-14-71L-5-68L3-71L10-65Q22-59 21-42L18-34L12-33L10-42Q-2-50-22-47Z",
];

// A head from the side, looking left.
export function SideHead({ who: { skin, hair, style, glasses }, eyes, phones, hat, turn = 0, nods = true, late = 0 }: { who: Person; eyes: "open" | "down" | "closed"; phones?: string; hat?: string; turn?: number; nods?: boolean; late?: number }) {
  return (
    <g transform={`rotate(${turn})`}>
      <g className={nods ? "sky-nod" : undefined} style={{ animationDelay: `${late}s` }}>
        <path d={SIDE_BACK[style]} fill={hair[1]} />
        <path d="M-7-14L-5 9H12L11-20Z" fill={skin[1]} />
        <path d="M-21-46C-25-40-25-34-24.4-30L-28-23.6Q-29-21-26-20.6L-25.4-15L-24.6-8Q-23-3.4-15-3.6L-5-5L6-14L16-26V-48Q4-60-21-46Z" fill={skin[0]} />
        <circle cx="-14.6" cy="-18.6" r="3.6" fill={BLUSH} opacity="0.17" />
        {eyes === "open" ? (
          <g className="sky-wink" style={{ animationDelay: `${late}s` }}>
            <ellipse cx="-18.6" cy="-27.6" rx="2" ry="3" fill={INK} />
            <circle cx="-19.2" cy="-28.6" r="0.7" fill={STAR.bright} />
          </g>
        ) : (
          <path d={eyes === "down" ? "M-22-27.6Q-18.6-24.8-14.8-27.2" : "M-22-28Q-18.6-31-14.8-28"} fill="none" stroke={INK} strokeWidth="1.7" strokeLinecap="round" />
        )}
        <path d="M-23-34.6L-14.6-35.6" fill="none" stroke={hair[1]} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M-24.6-13.4Q-21.6-11.4-18.6-13" fill="none" stroke={INK} strokeOpacity="0.75" strokeWidth="1.3" strokeLinecap="round" />
        <path d="M5-30A5 6 0 1 1 7-20Z" fill={skin[1]} />
        <path d={FRINGE[style]} fill={hair[0]} />
        {glasses && <path d="M-24-28A5.4 5.4 0 1 0-13-28A5.4 5.4 0 1 0-24-28M-13-28.6L6-31" fill="none" stroke={INK} strokeWidth="1.2" />}
        {hat && (
          <>
            <path d="M-25-45C-25-66-6-74 6-70C20-67 26-54 24-40Z" fill={hat} />
            <path d="M-27-43L25-37L24-46L-26-52Z" fill={PAPER} opacity="0.55" />
            <circle cx="3" cy="-73" r="5" fill={PAPER} opacity="0.8" />
          </>
        )}
        {phones && (
          <>
            <path d="M8-36Q14-60-1-66" fill="none" stroke={phones} strokeWidth="4.6" strokeLinecap="round" />
            <ellipse cx="7.6" cy="-26" rx="8" ry="10.6" fill={phones} />
            <ellipse cx="5.6" cy="-26" rx="4.6" ry="7.4" fill={PAPER} opacity="0.38" />
          </>
        )}
      </g>
    </g>
  );
}

const FRONT_BACK = [
  "M-24-30C-26-56-14-64 0-64S26-56 24-30L22-22H-22Z",
  "M-24-30C-26-56-14-64 0-64S26-56 24-30L22-22H-22Z",
  "M-24-30C-26-56-14-64 0-64S26-56 24-30L22-22H-22Z",
  "M-24-30C-26-56-14-64 0-64S26-56 24-30L22-22H-22Z",
];
const FRONT_FRINGE = [
  "M-23-33L-26-46L-22-57L-13-60L-8-67L2-64L11-66L16-59L24-53L25-42L23-33L19-42L13-46L8-41L2-47L-5-42L-11-47L-18-41Z",
  "M-23-33C-27-54-14-67 2-66C17-65 26-54 23-33L19-43C8-43-2-48-8-55C-10-48-16-44-19-42Z",
  "M-23-32C-27-56-13-66 0-66S27-56 23-32L19-39L14-35L9-41L3-36L-2-42L-8-36L-13-41L-19-35Z",
  "M-23-34L-27-50L-20-61L-12-62L-6-71L3-67L12-69L18-60L26-52L23-34L19-45Q0-53-19-45Z",
];

// A head from the front.
export function FrontHead({ who: { skin, hair, style, glasses }, eyes = "open", looks = 0, band, nods = true, late = 0 }: { who: Person; eyes?: "open" | "down"; looks?: number; band?: string; nods?: boolean; late?: number }) {
  return (
    <g className={nods ? "sky-nod" : undefined} style={{ animationDelay: `${late}s` }}>
      <path d={FRONT_BACK[style]} fill={hair[1]} />
      <path d="M-9.6-14V9H9.6V-14Z" fill={skin[1]} />
      <path d="M-23-32C-23-52-12-58 0-58S23-52 23-32C23-20 20-12 11-6Q6-3.4 0-3.4T-11-6C-20-12-23-20-23-32Z" fill={skin[0]} />
      <path d="M-23-34A4.6 5.6 0 1 0-21-23ZM23-34A4.6 5.6 0 1 1 21-23Z" fill={skin[1]} />
      <g transform={`translate(${looks} 0)`}>
        <circle cx="-13.6" cy="-20" r="3.6" fill={BLUSH} opacity="0.17" />
        <circle cx="13.6" cy="-20" r="3.6" fill={BLUSH} opacity="0.17" />
        {eyes === "open" ? (
          <g className="sky-wink" style={{ animationDelay: `${late}s` }}>
            <ellipse cx="-8.6" cy="-27.4" rx="2" ry="2.9" fill={INK} />
            <ellipse cx="8.6" cy="-27.4" rx="2" ry="2.9" fill={INK} />
            <path d="M-9.4-29.4h.1M7.8-29.4h.1" stroke={STAR.bright} strokeWidth="1.5" strokeLinecap="round" />
          </g>
        ) : (
          <path d="M-12-27.6Q-8.6-24.8-5-27.4M5-27.4Q8.6-24.8 12-27.6" fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
        )}
        <path d="M-13.4-34L-5.4-34.6M5.4-34.6L13.4-34" stroke={hair[1]} strokeWidth="2.3" strokeLinecap="round" />
        <path d="M-1-19.6Q.6-18.4 1.8-19.8" fill="none" stroke={skin[1]} strokeWidth="1.5" strokeLinecap="round" />
        <path d="M-4-13.4Q0-10.6 4-13.4" fill="none" stroke={INK} strokeOpacity="0.8" strokeWidth="1.4" strokeLinecap="round" />
        {glasses && <path d="M-14.6-28A5.8 5.8 0 1 0-3-28A5.8 5.8 0 1 0-14.6-28M3-28A5.8 5.8 0 1 0 14.6-28A5.8 5.8 0 1 0 3-28M-3-29H3" fill="none" stroke={INK} strokeWidth="1.2" />}
      </g>
      <path d={FRONT_FRINGE[style]} fill={hair[0]} />
      {band && <path d="M-24.6-44Q0-56 24.6-44L23.6-38Q0-50-23.6-38ZM23-43L33-49L31-41L35-36Z" fill={band} />}
    </g>
  );
}

const NAPE = [
  "M-23-32C-25-54-20-60-13-62L-8-68L1-65L10-68L14-61C21-58 25-52 23-32Q21-20 12-15L6-17L0-14L-6-17L-12-15Q-21-20-23-32Z",
  "M-23-32C-26-56-13-67 1-66S26-55 23-32Q21-19 11-15H-11Q-21-19-23-32Z",
  "M-23-30C-26-56-13-66 0-66S26-56 23-30Q21-18 13-13L7-16L2-12L-4-16L-9-12L-14-15Q-21-19-23-30Z",
  "M-23-32L-25-50L-18-62L-9-64L-3-71L5-67L13-68L20-59L25-48L23-32Q21-19 11-15H-11Q-21-19-23-32Z",
];

// A head from the back.
export function BackHead({ who: { skin, hair, style }, phones, hat, turn = 0, nods = true, late = 0 }: { who: Person; phones?: string; hat?: string; turn?: number; nods?: boolean; late?: number }) {
  return (
    <g transform={`rotate(${turn})`}>
      <g className={nods ? "sky-nod" : undefined} style={{ animationDelay: `${late}s` }}>
        <path d="M-10-18V8H10V-18Z" fill={skin[1]} />
        <path d="M-21-34A5 6 0 1 0-20-22ZM21-34A5 6 0 1 1 20-22Z" fill={skin[1]} />
        <path d={NAPE[style]} fill={hair[0]} />
        <path d="M-9-56Q-14-46-12-36M3-59Q1-50 3-42M13-54Q16-46 14-37" fill="none" stroke={hair[1]} strokeWidth="2" strokeLinecap="round" />
        {hat && (
          <>
            <path d="M-26-38C-28-64-13-72 0-72S28-64 26-38Z" fill={hat} />
            <path d="M-28-42H28V-33H-28Z" fill={PAPER} opacity="0.6" />
            <circle cy="-74" r="5.4" fill={PAPER} opacity="0.85" />
          </>
        )}
        {phones && (
          <>
            <path d="M-25-30C-27-60-12-69 0-69S27-60 25-30" fill="none" stroke={phones} strokeWidth="5" strokeLinecap="round" />
            <path d="M-31-38Q-20-42-20-29T-31-20ZM31-38Q20-42 20-29T31-20Z" fill={phones} />
          </>
        )}
      </g>
    </g>
  );
}

// Someone's arm: a thick line through its points, with a hand at the end.
export function Arm({ d, hand, colour, skin, wide = 17 }: { d: string; hand?: [number, number]; colour: string; skin: string; wide?: number }) {
  return (
    <>
      {hand && <circle cx={hand[0]} cy={hand[1]} r={wide * 0.38} fill={skin} />}
      <path d={d} fill="none" stroke={colour} strokeWidth={wide} strokeLinecap="round" strokeLinejoin="round" />
    </>
  );
}

const furOf = (seed: number, p: Ink) => FUR[Math.abs(seed) % FUR.length].map(p) as Pair;

// A cat from behind, sitting: what it looks at is out there. 0,0 is the
// ground under it; it is 100 tall.
export function CatBack({ seed, p, late = 0 }: { seed: number; p: Ink; late?: number }) {
  const [fur, dark] = furOf(seed, p);
  return (
    <g data-touch="cat">
      <g transform="translate(22 -5)">
        <g className="sky-wag" style={{ animationDelay: `${late}s` }}>
          <path d="M0 0C26 4 44-4 40-20C38-28 30-26 31-20" fill="none" stroke={fur} strokeWidth="9" strokeLinecap="round" />
          <path d="M40-20C38-28 30-26 31-20" fill="none" stroke={dark} strokeWidth="9" strokeLinecap="round" />
        </g>
      </g>
      <g className="sky-breath" style={{ animationDelay: `${late}s` }}>
        <path d="M-14-62C-26-46-33-22-31-7Q-30 0-20 0H20Q30 0 31-7C33-22 26-46 14-62Z" fill={fur} />
        <path d="M-6-42Q0-39 6-42M-9-31Q0-27 9-31M-11-19Q0-14 11-19" fill="none" stroke={dark} strokeWidth="3.6" strokeLinecap="round" />
        <g transform="translate(0 -60)">
          <g className="sky-nod" style={{ "--turn": "-7deg", animationDuration: "9s", animationDelay: `${late}s` } as React.CSSProperties}>
            <path d="M-21-22L-20-41Q-19-44-16-42L-5-33H5L16-42Q19-44 20-41L21-22Q25-11 17-3Q9 4 0 4T-17-3Q-25-11-21-22Z" fill={fur} />
            <path d="M-17-37L-15.6-26L-9-31ZM17-37L15.6-26L9-31Z" fill={dark} />
            <path d="M0-32V-22M-6-31V-25M6-31V-25" stroke={dark} strokeWidth="3" strokeLinecap="round" />
            <path d="M-21-11L-34-14M-21-7L-34-6M21-11L34-14M21-7L34-6" stroke={p(PAPER)} strokeOpacity="0.6" strokeWidth="0.8" strokeLinecap="round" />
          </g>
        </g>
      </g>
    </g>
  );
}

// A cat asleep, curled up: 60 wide.
export function CatAsleep({ seed, p, late = 0 }: { seed: number; p: Ink; late?: number }) {
  const [fur, dark] = furOf(seed, p);
  return (
    <g data-touch="cat">
      <g className="sky-breath" style={{ animationDelay: `${late}s` }}>
        <path d="M-30-4C-32-22-14-28 4-27C24-26 34-14 31-3Q30 1 22 1H-22Q-29 1-30-4Z" fill={fur} />
        <path d="M4-26Q2-20 5-16M14-24Q12-18 14-14M23-19Q20-14 22-10" fill="none" stroke={dark} strokeWidth="3" strokeLinecap="round" />
        <path d="M-31-9L-30-25Q-29-27-27-25L-22-21H-15L-9-26Q-7-27-7-24L-6-10Q-7 0-18 0T-31-9Z" fill={fur} />
        <path d="M-25-10Q-22.6-8-20.6-10M-16-10Q-14-8-11.6-10" fill="none" stroke={INK} strokeWidth="1.2" strokeLinecap="round" />
        <path d="M-19.4-6.6h2.4l-1.2 1.4Z" fill={BLUSH} />
      </g>
      <path d="M29-3Q10 4-10 0" fill="none" stroke={dark} strokeWidth="6.4" strokeLinecap="round" />
    </g>
  );
}

// A dog sitting, looking left: 60 tall.
export function Dog({ seed, p, late = 0 }: { seed: number; p: Ink; late?: number }) {
  const [fur, dark] = furOf(seed + 1, p);
  return (
    <g data-touch="dog">
      <g transform="translate(17 -5)">
        <g className="sky-wag" style={{ "--turn": "16deg", animationDuration: "1.1s", animationDelay: `${late}s` } as React.CSSProperties}>
          <path d="M0 0Q14-2 15-15" fill="none" stroke={fur} strokeWidth="6" strokeLinecap="round" />
        </g>
      </g>
      <path d="M-8-36C-16-26-15-8-16 0H-7L-4-10L0 0H15Q23-1 21-12C18-28 10-34 6-40Z" fill={fur} />
      <path d="M-13-24Q-14-12-13.4-4L-8-14Z" fill={p(PAPER)} opacity="0.7" />
      <g transform="translate(-2 -38)">
        <g className="sky-nod" style={{ "--turn": "5deg", animationDuration: "5s", animationDelay: `${late}s` } as React.CSSProperties}>
          <path d="M8 3C14-8 10-20-1-22C-10-23-15-17-17-11L-25-8Q-28-6-26-2Q-24 2-16 2Q-10 7 0 7Z" fill={fur} />
          <path d="M1-21Q13-21 13-4Q12 4 7 3Q1-6 1-21Z" fill={dark} />
          <circle cx="-25.6" cy="-6.4" r="2.2" fill={INK} />
          <circle className="sky-wink" cx="-12" cy="-11" r="1.9" fill={INK} />
          <path d="M-24-1Q-19 1-15-2" fill="none" stroke={INK} strokeWidth="1.1" strokeLinecap="round" />
        </g>
      </g>
      <path d="M-6-34Q0-30 8-33" fill="none" stroke={p(FESTIVE[0])} strokeWidth="3.4" strokeLinecap="round" />
    </g>
  );
}

// Steam off something hot.
export function Steam({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return [0, 1, 2].map((n) => (
    <g key={n} transform={`translate(${x + (n - 1) * 3 * size} ${y}) scale(${size})`}>
      <circle className="sky-smoke" r="2.4" fill={STAR.soft} opacity="0" style={{ animationDuration: "5s", animationDelay: `${-n * 1.7}s` }} />
    </g>
  ));
}

export function Mug({ x, y = 0, colour, p }: { x: number; y?: number; colour: string; p: Ink }) {
  return (
    <>
      <Steam x={x} y={y - 22} />
      <path d={`M${x + 8} ${y - 15}q8 0 8 5t-9 5`} fill="none" stroke={p(colour)} strokeWidth="2.6" />
      <path d={`M${x - 9} ${y - 19}h18v13q0 6-6 6h-6q-6 0-6-6Z`} fill={p(colour)} />
      <path d={`M${x - 9} ${y - 19}h18v3h-18Z`} fill={p(PAPER)} opacity="0.5" />
    </>
  );
}

// An umbrella held up from 0,0.
export function Umbrella({ p, colour, tall = 60 }: { p: Ink; colour: string; tall?: number }) {
  return (
    <g>
      <path d={`M0 4V${-tall - 30}`} stroke={p(WOOD.dark)} strokeWidth="2.6" strokeLinecap="round" />
      <path d={`M-56 ${-tall}Q-50 ${-tall - 34} 0 ${-tall - 36}T56 ${-tall}Q46 ${-tall - 8} 37 ${-tall}Q28 ${-tall - 9} 18 ${-tall}Q9 ${-tall - 9} 0 ${-tall}Q-9 ${-tall - 9}-18 ${-tall}Q-28 ${-tall - 9}-37 ${-tall}Q-46 ${-tall - 8}-56 ${-tall}Z`} fill={p(colour)} />
      <path d={`M0 ${-tall - 36}Q-17 ${-tall - 26}-18 ${-tall}M0 ${-tall - 36}Q17 ${-tall - 26} 18 ${-tall}`} fill="none" stroke={p(PAPER)} strokeOpacity="0.4" strokeWidth="1.2" />
    </g>
  );
}

// Lamplight on whatever is near it.
export const Pool = ({ x, y, r, strength = 1 }: { x: number; y: number; r: number; strength?: number }) => (
  <g opacity={strength}>
    <circle className="sky-flicker" cx={x} cy={y} r={r} fill="url(#lamp-glow)" />
  </g>
);

export const Plant = ({ x, y = 0, size = 1, leaf, pot, late = 0 }: { x: number; y?: number; size?: number; leaf: string; pot: string; late?: number }): ReactNode => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <g className="sky-crown" style={{ animationDelay: `${late}s`, "--lean": "1.6deg" } as React.CSSProperties}>
      <path d="M0-14C-4-34-18-40-26-36C-24-24-12-16 0-14ZM0-14C2-38 16-48 26-42C24-28 12-18 0-14ZM0-14C-8-36-4-54 4-60C12-48 8-28 0-14Z" fill={leaf} />
      <path d="M0-14Q-10-28-22-34M0-14Q12-30 22-39M0-14Q0-38 3-54" fill="none" stroke={LIGHT.water} strokeOpacity="0.25" strokeWidth="1.1" />
    </g>
    <path d="M-11-16H11L8 0H-8Z" fill={pot} />
    <path d="M-12.6-18H12.6V-13H-12.6Z" fill={STEEL[0]} opacity="0.22" />
  </g>
);
