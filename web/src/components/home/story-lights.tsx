import type { ReactNode } from "react";
import type { Story } from "@/lib/sky";
import { CLOTH, FESTIVE, FIRE, LEAF, LIGHT, PAPER, STAR, STEEL, TILE, WOOD } from "@/lib/sky-colors";
import { cordAt } from "./story-land";

// The five lights of a story, which count the day's quests as a village's
// windows do. Each hangs or stands at 0,0 and is made for its scene: bulbs,
// pendants, candles, flowers that open, a constellation that joins up.

type Ink = (hex: string) => string;
interface Lit {
  index: number;
  lit: boolean;
  p: Ink;
  // How far up the top of the picture is, in the light's own units.
  up: number;
}

// Each gives the outline that is tapped, what it is painted, and the rest.
interface Drawn {
  body: string;
  fill: string;
  glow: [y: number, r: number];
  behind?: ReactNode;
  front?: ReactNode;
}

const STAR_PATH = "M0-10L2.6-3.4L9.6-3L4.2 1.4L6 8.2L0 4.4L-6 8.2L-4.2 1.4L-9.6-3L-2.6-3.4Z";

const bulb = ({ index, lit, p }: Lit): Drawn => ({
  body: "M-2.6 3Q-6.6 8-4.6 12.6Q-2.8 16.6 0 16.6T4.6 12.6Q6.6 8 2.6 3Z",
  fill: lit ? LIGHT.lamp : p(FESTIVE[index % FESTIVE.length]),
  glow: [10, 30],
  behind: <path d="M-2.6-1.4H2.6V3.6H-2.6Z" fill={p(WOOD.dark)} />,
  front: <path d="M-2 7Q-3 10-1.6 12.4" fill="none" stroke={STAR.bright} strokeOpacity="0.7" strokeLinecap="round" strokeWidth="1" />,
});

const DRAW: Record<Story, (at: Lit) => Drawn> = {
  study: bulb,
  ledge: bulb,
  coder: ({ index, lit, p, up }) => ({
    body: "M0-11L9.5-5.5V5.5L0 11L-9.5 5.5V-5.5Z",
    fill: lit ? FESTIVE[index % FESTIVE.length] : p(STEEL[2]),
    glow: [0, 32],
    behind: <path d={`M0-11V${-up}`} stroke={p(STEEL[1])} strokeWidth="0.7" />,
    front: <path d="M0-7L6-3.5V3.5L0 7L-6 3.5V-3.5Z" fill={lit ? STAR.bright : p(STEEL[1])} opacity={lit ? 0.75 : 0.35} />,
  }),
  carriage: ({ lit, p, up }) => ({
    body: "M-11 0H11Q9 9 0 9T-11 0Z",
    fill: lit ? LIGHT.lamp : p(PAPER),
    glow: [6, 36],
    behind: <path d={`M-1 0V${-up}H1V0ZM-13-2.4H13V.6H-13Z`} fill={p(WOOD.mid)} />,
  }),
  sill: ({ lit, p }) => ({
    body: "M-7-13H7V-2Q7 0 5 0H-5Q-7 0-7-2Z",
    fill: lit ? LIGHT.lampGlow : p("#9fc0cc"),
    glow: [-9, 28],
    behind: lit && <path className="sky-flicker" d="M0-25Q4-18.6 0-15.6Q-4-18.6 0-25Z" fill={FIRE[1]} />,
    front: (
      <>
        <path d="M-5-8H5V-2H-5Z" fill={p(PAPER)} opacity="0.9" />
        <path d="M0-8V-11" stroke={p(WOOD.dark)} strokeWidth="0.9" />
        <path d="M-7.6-14H7.6" stroke={p("#dbe9ee")} strokeWidth="1.4" strokeLinecap="round" />
      </>
    ),
  }),
  reader: ({ index, lit, p }) => ({
    body: "M0 5L3 12.4L11 13L5 18L7 25.6L0 21.4L-7 25.6L-5 18L-11 13L-3 12.4Z",
    fill: lit ? LIGHT.lamp : p(CLOTH[(index * 2) % CLOTH.length][0]),
    glow: [15, 32],
    behind: <path d="M0 0V6" stroke={p(WOOD.dark)} strokeWidth="0.8" />,
    front: <path d="M0 5V21.4M-11 13L5 18M11 13L-5 18M-7 25.6L3 12.4M7 25.6L-3 12.4" stroke={lit ? FIRE[1] : p(PAPER)} strokeOpacity="0.5" strokeWidth="0.6" />,
  }),
  cafe: ({ lit, p, up }) => ({
    body: "M-13 4Q-12-8 0-9T13 4Z",
    fill: p(CLOTH[1][0]),
    glow: [8, 38],
    behind: <path d={`M0-8V${-up}`} stroke={p(WOOD.dark)} strokeWidth="1.1" />,
    front: <ellipse cy="4.6" rx="8" ry="3.4" fill={lit ? LIGHT.lamp : p(STEEL[0])} opacity={lit ? 1 : 0.45} />,
  }),
  greenhouse: ({ index, lit, p, up }) => {
    const petal = FESTIVE[(index + 3) % FESTIVE.length];
    return {
      body: "M-10 0H10L7.6 12H-7.6Z",
      fill: p(CLOTH[0][1]),
      glow: [-13, 30],
      behind: (
        <>
          <path d={`M-9 1L0-30L9 1M0-30V${-up}`} fill="none" stroke={p(WOOD.dark)} strokeWidth="0.7" opacity="0.7" />
          <path d="M0 0Q1.5-6 0-12M0-3Q-8-3-9-9Q-2-9 0-3M0-4Q7-4 9-10Q2-10 0-4" stroke={p(LEAF[0])} fill={p(LEAF[0])} strokeWidth="1.3" />
          {/* A bud, or the flower open and shining. */}
          {lit ? (
            <g transform="translate(0 -15)" className="sky-breathe">
              {[0, 60, 120, 180, 240, 300].map((turn) => (
                <ellipse key={turn} cy="-5.4" rx="3.7" ry="5.6" fill={petal} transform={`rotate(${turn})`} />
              ))}
              <circle r="3.6" fill={STAR.bright} />
            </g>
          ) : (
            <path d="M-3-12Q-4-19 0-22Q4-19 3-12Z" fill={p(LEAF[2])} />
          )}
        </>
      ),
      front: <path d="M-10.6-1.4H10.6V2H-10.6Z" fill={p(CLOTH[0][0])} />,
    };
  },
  stargazer: ({ lit }) => ({
    body: STAR_PATH,
    fill: lit ? STAR.bright : STAR.soft,
    glow: [0, 30],
  }),
  campfire: ({ lit, p }) => ({
    body: "M-5.6 9H5.6V20H-5.6Z",
    fill: lit ? LIGHT.lamp : p("#8fb0b8"),
    glow: [14, 32],
    behind: <path d="M0 0V3M-5 9Q-5 3 0 3T5 9" fill="none" stroke={p(STEEL[2])} strokeWidth="1" />,
    front: <path d="M-7 7.4H7V9.6H-7ZM-7 19.4H7V22.4H-7ZM-.5 9H.5V20H-.5Z" fill={p(CLOTH[6][1])} />,
  }),
  ramen: ({ lit, p }) => ({
    body: "M-4.4 4H4.4Q12 9 12 15T4.4 26H-4.4Q-12 21-12 15T-4.4 4Z",
    fill: lit ? FIRE[0] : p(TILE.redDark),
    glow: [15, 40],
    behind: <path d="M0 0V4" stroke={p(WOOD.dark)} strokeWidth="1" />,
    front: (
      <>
        <path d="M-9.6 9H9.6M-11.8 13H11.8M-11.8 17H11.8M-9.6 21H9.6" stroke={lit ? FIRE[2] : p(TILE.red)} strokeOpacity="0.55" strokeWidth="0.8" />
        <path d="M-5 2.6H5V4.8H-5ZM-5 25.2H5V27.6H-5ZM-.5 27H.5V33H-.5Z" fill={p(WOOD.dark)} />
      </>
    ),
  }),
  orbit: ({ index, lit, p }) => {
    const [light, shade] = CLOTH[(index * 3) % CLOTH.length];
    const ring = index % 2 === 0;
    return {
      body: "M-9 0A9 9 0 0 1 9 0A9 9 0 0 1-9 0Z",
      fill: lit ? light : p(shade),
      glow: [0, 32],
      behind: ring && <path d="M-9-2.6Q-18-1-16.6 2.6" fill="none" stroke={lit ? STAR.bright : STAR.line} strokeWidth="1.6" strokeOpacity="0.7" />,
      front: (
        <>
          <path d="M-7.6-3Q0-1 8-4M-8.6 3Q0 5.6 8.4 2.4" fill="none" stroke={PAPER} strokeOpacity={lit ? 0.55 : 0.18} strokeWidth="1.7" />
          {ring && <path d="M-16.6 2.6Q-14 6 0 3.6T16.6-4.4Q17-7 8.4-4" fill="none" stroke={lit ? STAR.bright : STAR.line} strokeWidth="1.6" strokeOpacity={lit ? 0.95 : 0.6} />}
        </>
      ),
    };
  },
  pier: ({ lit, p }) => ({
    body: "M-5.4-45H5.4L4-34H-4Z",
    fill: lit ? LIGHT.lamp : p("#8fb0b8"),
    glow: [-40, 30],
    behind: <path d="M-1.4 0V-34H1.4V0ZM-4-34H4V-32H-4Z" fill={p(WOOD.dark)} />,
    front: <path d="M-7-45L0-51L7-45Z" fill={p(WOOD.dark)} />,
  }),
  rider: ({ index, lit, p }) => ({
    body: "M0-14L10 0L0 14L-10 0Z",
    fill: lit ? FESTIVE[index % FESTIVE.length] : p(STEEL[1]),
    glow: [0, 34],
    front: (
      <>
        <path d="M0-14L10 0H0Z" fill={PAPER} opacity={lit ? 0.45 : 0.14} />
        <path d="M0-14V14M-10 0H10" stroke={p(WOOD.dark)} strokeOpacity="0.5" strokeWidth="0.7" />
        <path className="sky-tail" d="M0 14q-5 5 0 10t0 10" fill="none" stroke={lit ? FESTIVE[index % FESTIVE.length] : p(STEEL[1])} strokeWidth="1.5" strokeLinecap="round" />
      </>
    ),
  }),
};

export function StoryLight({ story, index, x, y, size, lit, late, p, floats }: { story: Story; index: number; x: number; y: number; size: number; lit: boolean; late: number; p: Ink; floats: boolean }) {
  const { body, fill, glow, behind, front } = DRAW[story]({ index, lit, p, up: y / size + 4 });
  return (
    <g data-house transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${size.toFixed(3)})`}>
      <g className={floats ? "sky-bob" : undefined} style={{ animationDuration: `${7 + index}s`, animationDelay: `${-index * 1.9}s` }}>
        {lit && (
          <g key="lit" className="sky-lamp" style={{ animationDelay: `${late}s` }}>
            <circle className="sky-flicker" cy={glow[0]} r={glow[1]} fill="url(#lamp-glow)" style={{ animationDelay: `${-index * 1.3}s` }} />
          </g>
        )}
        {behind}
        <path data-touch="house" data-index={index} data-on={lit} d={body} fill={fill} opacity={story === "stargazer" && !lit ? 0.45 : 1} />
        {front}
      </g>
    </g>
  );
}

const CORDS: Partial<Record<Story, true>> = { study: true, ledge: true, reader: true, campfire: true, ramen: true };

// Lines holds what joins the five: a cord across, or a constellation drawn
// from each lit star to the next.
export function Lines({ story, spots, on, w, h, p }: { story: Story; spots: { x: number; y: number }[]; on: boolean[]; w: number; h: number; p: Ink }) {
  if (story === "stargazer")
    return spots.slice(1).map((s, i) => {
      const from = spots[i];
      const joined = on[i] && on[i + 1];
      return (
        <path
          key={i}
          d={`M${from.x.toFixed(1)} ${from.y.toFixed(1)}L${s.x.toFixed(1)} ${s.y.toFixed(1)}`}
          stroke={joined ? STAR.bright : STAR.soft}
          strokeOpacity={joined ? 0.85 : 0.28}
          strokeWidth={joined ? 1.6 : 1}
          strokeDasharray={joined ? undefined : "2 6"}
        />
      );
    });
  if (!CORDS[story]) return null;
  const n = Math.ceil(w / 12);
  return <path d={`M${Array.from({ length: n + 1 }, (_, i) => `${i * 12} ${cordAt(i * 12, w, h).toFixed(1)}`).join("L")}`} fill="none" stroke={p(WOOD.dark)} strokeWidth="1.3" />;
}
