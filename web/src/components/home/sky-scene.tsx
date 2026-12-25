import { type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useInView } from "motion/react";
import { starfield } from "@/lib/constellation";
import { hash, seeded } from "@/lib/daily";
import { type Detail, type Land, type Scene, type Sky, type TimeOfDay, HOUSES, isDark, isWet, orbAt } from "@/lib/sky";
import type { Holiday } from "@/lib/holiday";
import { CAKE, FESTIVE, LAND, LIGHT, SKY_TEXT, SPOOKY, STAR, skyAt } from "@/lib/sky-colors";
import { Garland } from "./garland";
import { BigMoon } from "./moon-phase";
import { RAIL, along, ground, isWide, shoreOf, smooth, wideHouses, wideSize } from "./sky-land";
import { SkyPlay } from "./sky-play";
import { Lighthouse, MilkyWay, WideFar, WideHouse, WideNear } from "./sky-wide";

// SkyScene draws Home's sky: the hour, the weather, and the land the date
// picked, with a village whose windows light as quests are cleared. The
// colours and the sun or moon follow the minute, so an open page moves
// through the day by itself. The land is worked out in pixels
// (sky-land.ts), and a wide screen has more in it (sky-wide.tsx) rather than
// a stretched phone's. Motion is CSS (app.css .sky-*), still off screen
// and with reduced motion. What answers a tap by name carries data-touch
// (sky-play.tsx).

function farLand(land: Land, w: number, h: number, seed: number): string {
  const random = seeded(seed);
  if (land === "sea") {
    // An island or two, low on the horizon.
    const at = w * (0.12 + random() * 0.3);
    const size = 46 + random() * 30;
    return along(w, 6, (x) => h * 0.585 - Math.max(0, 1 - Math.abs(x - at) / size) ** 1.4 * h * 0.085, h * 0.585);
  }
  if (land === "rooftops") {
    let d = `M0 ${h}`;
    for (let x = 0; x < w; ) {
      const wide = 16 + random() * 26;
      const y = (h * (0.43 + random() * 0.17)).toFixed(1);
      d += `L${x.toFixed(1)} ${y}L${(x + wide).toFixed(1)} ${y}`;
      x += wide;
    }
    return `${d}L${w} ${h}Z`;
  }
  // Mountains: sharp for hills, worn down behind the terraces.
  const step = land === "hills" ? 58 : 92;
  const peaks: number[] = Array.from({ length: Math.ceil(w / step) + 2 }, (_, i) => h * (i % 2 ? 0.37 : 0.52) + random() * h * 0.08);
  const y = (x: number) => {
    const i = Math.floor(x / step);
    const t = x / step - i;
    return peaks[i] + (peaks[i + 1] - peaks[i]) * (land === "hills" ? t : smooth(t));
  };
  return along(w, 4, y, h);
}

// Drops are laid over one screen's height and drawn twice, so the fall
// repeats without a seam while only two groups move.
function drops(count: number, w: number, h: number, slant: number, name: string) {
  const random = seeded(hash(name));
  return Array.from({ length: count }, () => ({ x: random() * (w + Math.abs(slant)), y: random() * h, size: random() }));
}

export function SkyScene({
  time,
  minute,
  day,
  below,
  moon,
  sky,
  scene,
  lit,
  cleared,
  date,
  holiday,
  children,
}: {
  time: TimeOfDay;
  // The minute of the day, 0 to 1439, in the same time as time.
  minute: number;
  // The minutes the sun rises and sets, when the place is known.
  day?: { rise: number; set: number };
  // A strip on the same ground under the sky.
  below?: ReactNode;
  // The moon as it looks now. A phone's is always the same crescent.
  moon?: { phase: number; south: boolean };
  // Left out when the weather isn't known.
  sky?: Sky;
  scene: Scene;
  // How many of the village's windows are lit.
  lit: number;
  cleared: boolean;
  date: string;
  // Dresses the sky up.
  holiday?: Holiday;
  children?: ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const seen = useInView(box);
  const [{ w, h }, setSize] = useState({ w: 390, h: 336 });
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth || 390, h: el.clientHeight || 336 });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  // The sun glides only once the sky has its size, not from where it was
  // first guessed.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSettled(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  const dark = isDark(time);
  const grey = sky !== undefined && sky !== "clear";
  const { land, seed } = scene;
  const wide = isWide(w);
  // A wide sky has room for everything that belongs in it.
  const has = (what: Detail) => (wide ? scene.details.includes(what) : scene.detail === what);
  const lights = dark || time === "dusk";
  const { top, bottom, near: nearColour } = skyAt(minute);
  const stars = useMemo(() => starfield(Math.round(w / 5), `home:${seed}`), [w, seed]);
  const far = useMemo(() => farLand(land, w, h, seed), [land, w, h, seed]);
  const near = useMemo(() => along(w, land === "rooftops" ? 1 : 3, (x) => ground(land, x, w, h), h), [land, w, h]);
  const houses = Array.from({ length: HOUSES }, (_, i) => {
    const x = w - 100 + i * 20;
    return { x, y: ground(land, x, w, h) + 2 + (land === "rooftops" ? 0 : [2, -2, 1, -3, 2][i]), tall: [0, 3, 1, 4, 0][i] };
  });
  // Houses a tap turned the other way. The windows count quests, so clearing
  // one puts them right again.
  const [turned, setTurned] = useState<{ lit: number; houses: number[] }>({ lit, houses: [] });
  const flipped = turned.lit === lit ? turned.houses : [];
  const [wished, setWished] = useState(false);
  const touch = (what: "house" | "cake", i: number) => {
    if (what === "cake") return setWished((was) => !was);
    setTurned({ lit, houses: flipped.includes(i) ? flipped.filter((n) => n !== i) : [...flipped, i] });
  };
  const floor = useCallback((x: number) => ground(land, x, w, h), [land, w, h]);
  const spread = wide ? wideHouses(land, w, h) : [];
  const cakeX = wide ? (spread[2].x + spread[3].x) / 2 : w - 134;
  const effect = holiday?.effect;
  const snowy = sky === "snow" || effect === "snow";
  const at = orbAt(minute, day);
  const orb = { x: wide ? RAIL + at.through * (w - RAIL * 2) : w * at.x, y: h * at.y };
  // Rays turn round a high sun in a clear sky.
  const rays = !at.moon && !grey && (time === "midday" || time === "afternoon");

  return (
    <>
      <div
        ref={box}
        data-testid="home-sky"
        data-land={land}
        data-lit={lit}
        data-sky={sky ?? "unknown"}
        data-time={time}
        data-still={!seen || undefined}
        className="sky relative isolate flex h-84 flex-col justify-end overflow-hidden md:h-92"
        style={{ color: SKY_TEXT, background: `linear-gradient(${top}, ${bottom} 72%)`, "--land": nearColour } as CSSProperties}
      >
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 -z-10 size-full" aria-hidden>
          <defs>
            <radialGradient id="lamp-glow">
              <stop offset="0" stopColor={LIGHT.lampGlow} stopOpacity="0.6" />
              <stop offset="1" stopColor={LIGHT.lampGlow} stopOpacity="0" />
            </radialGradient>
            <radialGradient id="orb-glow">
              <stop offset="0.2" stopColor={dark ? LIGHT.moon : LIGHT.sun} stopOpacity={dark ? 0.2 : 0.45} />
              <stop offset="1" stopColor={dark ? LIGHT.moon : LIGHT.sun} stopOpacity="0" />
            </radialGradient>
            <linearGradient id="sky-shade" x2="0" y2="1">
              <stop offset="0.4" stopColor={LAND.near} stopOpacity="0" />
              <stop offset="0.72" stopColor={LAND.near} stopOpacity="0.72" />
              <stop offset="1" stopColor={LAND.near} stopOpacity="0.86" />
            </linearGradient>
          </defs>

          {wide && dark && (sky === undefined || sky === "clear") && <MilkyWay w={w} h={h} />}
          {dark && !isWet(sky) && sky !== "snow" && sky !== "fog" && (
            <g opacity={sky === "cloud" ? 0.45 : 1}>
              {stars.map((s, i) => (
                <circle
                  key={i}
                  className="sky-twinkle"
                  cx={s.x * w}
                  cy={s.y * h * 0.6}
                  r={s.r}
                  fill={STAR.soft}
                  style={{ opacity: s.opacity + 0.15, animationDelay: `${-s.delay}s`, animationDuration: `${s.beat}s` }}
                />
              ))}
              {stars.slice(0, Math.max(4, Math.round(w / 130))).map((s, i) => (
                <g key={`glint-${i}`} transform={`translate(${s.y * w} ${s.x * h * 0.42})`}>
                  <path
                    className="sky-glitter"
                    d="M0-5L.7-.7L5 0L.7.7L0 5L-.7.7L-5 0L-.7-.7Z"
                    fill={STAR.bright}
                    style={{ animationDelay: `${-s.delay}s`, animationDuration: `${s.beat + 2}s` }}
                  />
                </g>
              ))}
            </g>
          )}

          {sky !== "storm" && (
            // Moved by CSS, so a phone waking hours later sees it glide there.
            <g className={settled ? "sky-orb" : undefined} style={{ transform: `translate(${orb.x}px, ${orb.y}px)` }} opacity={grey ? 0.6 : 1}>
              <circle className="sky-breathe" r="78" fill="url(#orb-glow)" />
              {rays && (
                <g className="sky-rays" stroke={LIGHT.sun} strokeLinecap="round" strokeWidth="2" opacity="0.32">
                  {Array.from({ length: 12 }, (_, i) => (
                    <path key={i} d="M0-38V-50" transform={`rotate(${i * 30})`} />
                  ))}
                </g>
              )}
              {at.moon && wide && moon ? (
                <BigMoon {...moon} colour={LIGHT.moon} />
              ) : at.moon ? (
                <path data-touch="moon" d="M6-26a27 27 0 1 0 22 36A23 23 0 0 1 6-26Z" fill={LIGHT.moon} />
              ) : (
                <circle data-touch="sun" r="28" fill={LIGHT.sun} />
              )}
            </g>
          )}

          {grey && sky !== "fog" && <Clouds w={w} h={h} dark={dark} heavy={sky !== "cloud"} />}

          {cleared && dark && (
            <g className="sky-shooting">
              <path d={`M${w * 0.62} ${h * 0.12}l84 -32`} stroke={STAR.bright} strokeWidth="1.8" strokeLinecap="round" />
            </g>
          )}
          {has("lightning") && <Lightning w={w} h={h} seed={seed} />}
          {/* A detail that comes in as the day turns fades in. */}
          <g key={`far-${scene.detail}`} className="sky-fade-in">
            {has("birds") && <Birds w={w} h={h} seed={seed} />}
            {has("plane") && <Plane w={w} h={h} />}
          </g>

          {wide ? <WideFar land={land} w={w} h={h} seed={seed} lights={lights} /> : <path d={far} fill={LAND.far} opacity={land === "sea" ? 0.55 : 0.42} />}
          {land === "sea" && <Sea w={w} h={h} orbX={orb.x} bright={!grey} />}
          {wide && land === "sea" && <Lighthouse w={w} h={h} lights={lights} />}
          {has("boat") && <Boat w={w} h={h} dark={lights} />}
          {has("train") && <Train w={w} h={h} dark={lights} />}

          <path d={near} fill={LAND.near} opacity="0.94" />
          {!wide && land === "terraces" && <Paddies w={w} h={h} />}
          {!wide && land === "rooftops" && <Roofs w={w} h={h} seed={seed} />}

          {sky === "fog" && (
            <g fill={STAR.soft}>
              <ellipse className="sky-drift" cx={w * 0.35} cy={h * 0.5} rx={w * 0.6} ry="20" opacity="0.2" />
              <ellipse className="sky-drift" style={{ animationDelay: "-14s" }} cx={w * 0.7} cy={h * 0.4} rx={w * 0.5} ry="15" opacity="0.15" />
              <ellipse className="sky-drift" style={{ animationDelay: "-7s" }} cx={w * 0.2} cy={h * 0.3} rx={w * 0.45} ry="12" opacity="0.1" />
            </g>
          )}
          {(isWet(sky) || sky === "snow") && <Falling w={w} h={h} sky={sky} rain={scene.rain} />}
          {isWet(sky) && <Splashes land={land} w={w} h={h} seed={seed} />}

          <rect width={w} height={h} fill="url(#sky-shade)" />

          {wide && <WideNear land={land} w={w} h={h} lights={lights} snowy={snowy} />}
          {houses.map((house, i) => {
            const now = { index: i, snowy, lit: i < lit !== flipped.includes(i), late: flipped.includes(i) ? 0 : i * 0.12, smokes: i < lit && i % 2 === 0 };
            return wide ? <WideHouse key={i} {...spread[i]} {...now} festive={effect === "snow"} /> : <House key={i} {...house} {...now} />;
          })}
          {effect === "spooky" && [1, 3].map((i) => (wide ? <Pumpkin key={i} x={spread[i].x - 24 * spread[i].size} y={floor(spread[i].x - 24 * spread[i].size) + 2} size={wideSize(w)} /> : <Pumpkin key={i} x={houses[i].x - 10} y={houses[i].y + 2} />))}
          {effect === "birthday" && <Cake x={cakeX} y={floor(wide ? cakeX : cakeX - 9) + 2} size={wide ? wideSize(w) * 0.85 : 1} out={wished} />}
          <g key={`near-${scene.detail}`} className="sky-fade-in">
            {has("fireflies") && <Fireflies w={w} h={h} seed={seed} />}
            {has("kite") && <Kite w={w} h={h} />}
          </g>
        </svg>
        <SkyPlay
          setting={{ effect, time, dark, sky, land, year: Number(date.slice(0, 4)) + (date.slice(5, 7) === "12" ? 1 : 0), opening: date.endsWith("-01-01"), ground: floor }}
          onTouch={touch}
        />
        {effect === "snow" && <Garland />}
        {effect === "birthday" && <Garland flags />}
        {children}
      </div>
      {below && <div style={{ background: nearColour, "--ground": nearColour } as CSSProperties}>{below}</div>}
    </>
  );
}

function House({ index, x, y, tall, snowy, lit, late, smokes }: { index: number; x: number; y: number; tall: number; snowy: boolean; lit: boolean; late: number; smokes: boolean }) {
  const up = 12 + tall;
  return (
    <g data-house transform={`translate(${x} ${y})`}>
      {smokes &&
        [0, 1, 2].map((n) => (
          <g key={n} transform={`translate(4.5 ${-up - 8})`}>
            <circle className="sky-smoke" r="2.2" fill={STAR.soft} opacity="0" style={{ animationDelay: `${late - n * 2.2}s` }} />
          </g>
        ))}
      {/* The walls go a little into the ground, which slopes. */}
      <path data-touch="house" data-index={index} data-on={lit} d={`M3 ${-up - 9}h3v6h-3ZM-8 4V${-up}L0 ${-up - 8}L8 ${-up}V4Z`} fill={LAND.near} />
      <path d={`M-8 ${-up}L0 ${-up - 8}L8 ${-up}`} fill="none" stroke={snowy ? STAR.soft : STAR.line} strokeOpacity={snowy ? 0.9 : 0.2} strokeWidth={snowy ? 2 : 0.8} strokeLinecap="round" />
      {lit ? (
        <g className="sky-lamp" style={{ animationDelay: `${late}s` }}>
          <circle className="sky-flicker" cy={-up + 5} r="15" fill="url(#lamp-glow)" style={{ animationDelay: `${-late * 17}s` }} />
          <rect x="-2.6" y={-up + 1.5} width="5.2" height="6.5" rx="0.6" fill={LIGHT.lamp} />
        </g>
      ) : (
        <rect x="-2.6" y={-up + 1.5} width="5.2" height="6.5" rx="0.6" fill={STAR.soft} opacity="0.12" />
      )}
    </g>
  );
}

// A small lantern of a pumpkin, between two houses.
function Pumpkin({ x, y, size = 1 }: { x: number; y: number; size?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <circle className="sky-flicker" cy="-4" r="13" fill="url(#lamp-glow)" />
      <path d="M-.6-8.4Q-.4-11 1.8-11" fill="none" stroke={SPOOKY.pumpkinRib} strokeWidth="1.3" strokeLinecap="round" />
      <ellipse cy="-4" rx="6" ry="4.7" fill={SPOOKY.pumpkin} />
      <path d="M-2.6-8Q-4.4-4-2.6 0M2.6-8Q4.4-4 2.6 0" fill="none" stroke={SPOOKY.pumpkinRib} strokeWidth="0.6" />
      <path d="M-3.6-4.8L-2.2-6.6L-1-4.8ZM3.6-4.8L2.2-6.6L1-4.8ZM-3.6-3.2Q0-2 3.6-3.2Q2.4-.6 0-.6T-3.6-3.2Z" fill={SPOOKY.glow} />
    </g>
  );
}

// The birthday's cake. A tap blows its candles out, or lights them again.
function Cake({ x, y, size, out }: { x: number; y: number; size: number; out: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      {!out && <circle className="sky-flicker" cy="-22" r="24" fill="url(#lamp-glow)" />}
      <g data-touch="cake" data-on={!out}>
        <path d="M-17 0H17L15 2.4H-15Z" fill={CAKE.plate} />
        <path d="M-13.5 0V-10.5H13.5V0ZM-9-10.5V-18H9V-10.5Z" fill={CAKE.sponge} />
        <path d="M-13.5-10.5H13.5V-7.5Q11.2-4.6 9-7.5T4.5-7.5T0-7.5T-4.5-7.5T-9-7.5T-13.5-7.5ZM-9-18H9V-15.4Q7-13 4.6-15.4T0-15.4T-4.6-15.4T-9-15.4Z" fill={CAKE.icing} />
        {[-5.5, 0, 5.5].map((at, i) => (
          <g key={at} transform={`translate(${at} -18)`}>
            <rect x="-0.9" y="-6" width="1.8" height="6" fill={FESTIVE[(i * 2 + 1) % FESTIVE.length]} />
            {!out && <path className="sky-flicker" style={{ animationDelay: `${-i * 1.3}s` }} d="M0-12.4Q2.6-8.8 0-6.8Q-2.6-8.8 0-12.4Z" fill={LIGHT.lamp} />}
          </g>
        ))}
      </g>
    </g>
  );
}

function Clouds({ w, dark, heavy, h }: { w: number; h: number; dark: boolean; heavy: boolean }) {
  // The lower a cloud, the nearer and the faster. Each crosses the whole sky
  // and comes round again, starting from its own place.
  const puffs = [
    { x: 0.6, y: 0.31, wide: 150, pace: 7 },
    { x: 0.08, y: 0.22, wide: 124, pace: 5 },
    { x: 0.36, y: 0.13, wide: 104, pace: 3.5 },
    ...(w > 700
      ? [
          { x: 0.84, y: 0.17, wide: 140, pace: 4.2 },
          { x: 0.22, y: 0.36, wide: 132, pace: 7.8 },
        ]
      : []),
  ];
  return (
    <g fill={heavy && !dark ? STAR.soft : "#fff"}>
      {puffs.map((p, i) => {
        const way = w + p.wide * 2;
        const seconds = way / p.pace;
        const from = p.x * w + p.wide;
        return (
          <g
            key={i}
            className="sky-cross"
            style={crossing(-from, way - from, seconds, from / way)}
          >
            {/* One opacity for the whole cloud, so its parts don't show through each other. */}
            <g opacity={dark ? (heavy ? 0.15 : 0.12) : heavy ? 0.34 : 0.42} transform={`translate(${p.x * w} ${p.y * h})`}>
              <path
                data-touch="cloud"
                d={`M11 0H${p.wide - 11}a11 11 0 0 0 0-22H${p.wide * 0.74}a${p.wide * 0.2} 18 0 0 0-${p.wide * 0.4} 0H11a11 11 0 0 0 0 22Z`}
              />
            </g>
          </g>
        );
      })}
    </g>
  );
}

// crossing moves something from one side to the other for ever, share of the
// way along at first. It rests where it is drawn when nothing moves.
const crossing = (from: number, to: number, seconds: number, share = 0) =>
  ({ "--from": `${from}px`, "--to": `${to}px`, animationDuration: `${seconds}s`, animationDelay: `${-share * seconds}s` }) as CSSProperties;

function Falling({ w, h, sky, rain }: { w: number; h: number; sky?: Sky; rain: Scene["rain"] }) {
  const snow = sky === "snow";
  const slant = snow ? 18 : rain === "slanting" ? -84 : rain === "drizzle" ? -8 : -26;
  const count = Math.round((w / 390) * (snow ? 46 : rain === "drizzle" ? 26 : sky === "storm" ? 62 : 44));
  const length = rain === "drizzle" ? 8 : rain === "slanting" ? 20 : 16;
  const layers = [
    { name: "far", share: 0.6, seconds: snow ? 14 : 1.5, opacity: 0.22 },
    { name: "near", share: 0.4, seconds: snow ? 9 : 0.95, opacity: snow ? 0.7 : 0.42 },
  ];
  return (
    <>
      {layers.map((l) => {
        const all = drops(Math.round(count * l.share), w, h, slant, l.name);
        const tile = all.map((d, i) =>
          snow ? (
            <circle key={i} cx={d.x} cy={d.y} r={1 + d.size * 1.5} />
          ) : (
            <path key={i} d={`M${d.x.toFixed(1)} ${d.y.toFixed(1)}l${((slant / h) * length).toFixed(1)} ${length}`} />
          ),
        );
        // Rain leaning left starts further right, so the far corner isn't dry.
        return (
          <g key={l.name} className={snow ? "sky-sway" : undefined}>
            <g
              className="sky-fall"
              fill={snow ? "#fff" : "none"}
              stroke={snow ? "none" : "#fff"}
              strokeWidth="1.2"
              strokeLinecap="round"
              opacity={l.opacity}
              style={{ "--fall-x": `${slant}px`, "--fall-y": `${h}px`, animationDuration: `${l.seconds}s` } as CSSProperties}
            >
              <g>{tile}</g>
              <g transform={`translate(${-slant} ${-h})`}>{tile}</g>
            </g>
          </g>
        );
      })}
    </>
  );
}

// Rings where drops land: on the water, or on the near ground.
function Splashes({ land, w, h, seed }: { land: Land; w: number; h: number; seed: number }) {
  const random = seeded(seed + 3);
  return (
    <g fill="none" stroke={LIGHT.water} strokeWidth="0.9">
      {Array.from({ length: Math.round(w / 34) }, (_, i) => {
        const x = random() * w;
        const floor = ground(land, x, w, h);
        const y = land === "sea" && x < shoreOf(w) ? h * (0.6 + random() * 0.08) : floor + 3 + random() * 7;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <ellipse className="sky-splash" rx="6" ry="1.8" opacity="0" style={{ animationDelay: `${-random() * 2.4}s`, animationDuration: `${1.6 + random()}s` }} />
          </g>
        );
      })}
    </g>
  );
}

function Sea({ w, h, orbX, bright }: { w: number; h: number; orbX: number; bright: boolean }) {
  const y = h * 0.585;
  const random = seeded(hash("waves"));
  return (
    <>
      <rect y={y} width={w} height={h - y} fill={LAND.far} opacity="0.5" />
      <g stroke={LIGHT.water} strokeLinecap="round" opacity={bright ? 0.5 : 0.24}>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i} transform={`translate(${orbX} ${y + 5 + i * 6})`}>
            <path
              className="sky-shimmer"
              style={{ animationDelay: `${-i * 0.9}s`, animationDuration: `${3 + (i % 3)}s` }}
              d={`M${-30 + i * 4} 0H${30 - i * 4}`}
              strokeWidth="1.3"
            />
          </g>
        ))}
        {/* Swell, all across, rolling in. */}
        {Array.from({ length: Math.round(w / 30) }, (_, i) => (
          <g key={`swell-${i}`} transform={`translate(${random() * w} ${y + 6 + random() * h * 0.09})`}>
            <path
              className="sky-swell"
              style={{ animationDelay: `${-random() * 7}s`, animationDuration: `${5 + random() * 4}s` }}
              d="M-8 0Q-4-1.8 0 0T8 0"
              fill="none"
              strokeWidth="0.9"
              opacity="0.4"
            />
          </g>
        ))}
      </g>
    </>
  );
}

function Boat({ w, h, dark }: { w: number; h: number; dark: boolean }) {
  // Open water, short of the headland.
  const sea = isWide(w) ? shoreOf(w) - 20 : w - 200;
  return (
    <g transform={`translate(${sea * 0.5} ${h * 0.6})`}>
      {/* Out and back, turning at each end; the hull rocks on the swell. */}
      <g className="sky-sail" style={{ "--sail": `${Math.min(sea * 0.36, 190)}px` } as CSSProperties}>
        <g className="sky-turn">
          <path className="sky-shimmer" d="M-34 7H-17" stroke={LIGHT.water} strokeOpacity="0.5" strokeLinecap="round" />
          {dark && <path className="sky-shimmer" d="M-11 11h7M-10 15h5" stroke={LIGHT.lamp} strokeOpacity="0.6" strokeLinecap="round" />}
          <g data-touch="boat">
            <g className="sky-rock">
              <path d="M-13 0H13L9 6H-9ZM-1 0V-15L9-2H-1Z" fill={LAND.near} />
              {dark && (
                <>
                  <circle className="sky-flicker" cx="-8" cy="-5" r="13" fill="url(#lamp-glow)" />
                  <circle cx="-8" cy="-4" r="1.9" fill={LIGHT.lamp} />
                </>
              )}
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}

function Train({ w, h, dark }: { w: number; h: number; dark: boolean }) {
  const y = h * 0.615;
  return (
    <>
      <path d={`M0 ${y}H${w}`} stroke={LAND.near} strokeWidth="2.4" />
      <path
        d={Array.from({ length: Math.ceil(w / 34) }, (_, i) => `M${i * 34 + 10} ${y}V${h * 0.75}`).join("")}
        stroke={LAND.near}
        strokeWidth="2"
      />
      <g className="sky-train" style={{ "--train": `${w + 150}px` } as CSSProperties}>
        <g data-touch="train">
          {[0, 1, 2, 3].map((c) => (
            <g key={c} transform={`translate(${-c * 32} ${y - 11})`}>
              <path d={c === 0 ? "M0 0H22Q29 2 30 10H0Z" : "M0 0H30V10H0Z"} fill={LAND.near} />
              <path d="M4 3h4v3h-4zM11 3h4v3h-4zM18 3h4v3h-4z" fill={dark ? LIGHT.lamp : LIGHT.water} opacity={dark ? 0.95 : 0.6} />
            </g>
          ))}
        </g>
      </g>
    </>
  );
}

// A loose flock that flaps, glides and crosses the sky. Each bird beats in
// its own time, so they never move as one.
function Birds({ w, h, seed }: { w: number; h: number; seed: number }) {
  const random = seeded(seed + 4);
  const way = w + 160;
  const from = w * 0.28 + 60;
  return (
    <g className="sky-cross" style={crossing(-from, way - from, way / 15, from / way)}>
      <g data-touch="birds">
        {[[0, 0], [-17, 9], [-15, -9], [-33, 18], [-31, -16]].map(([x, y], i) => {
          const beat = 2.6 + random() * 0.9;
          const size = 1.15 - i * 0.06;
          return (
            <g key={i} transform={`translate(${w * 0.28 + x} ${h * 0.21 + y}) scale(${size})`}>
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
    </g>
  );
}

// One soft flash far away every quarter minute, never a strobe.
function Lightning({ w, h, seed }: { w: number; h: number; seed: number }) {
  const x = w * (0.2 + ((seed % 100) / 100) * 0.3);
  return (
    <g className="sky-flash">
      <rect width={w} height={h * 0.7} fill={STAR.soft} opacity="0.16" />
      <path
        d={`M${x} ${h * 0.12}l-9 ${h * 0.11}l8 3l-13 ${h * 0.12}l7 2l-9 ${h * 0.1}`}
        fill="none"
        stroke={STAR.bright}
        strokeWidth="1.7"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </g>
  );
}

function Paddies({ w, h }: { w: number; h: number }) {
  // Water standing in each step catches the sky.
  const steps = [0.2, 0.4, 0.6, 0.8];
  return (
    <g stroke={LIGHT.water} strokeOpacity="0.3" strokeWidth="1.3" strokeLinecap="round">
      {steps.map((s, i) => {
        const y = h * 0.69 - s * h * 0.19 + 5;
        return <path key={s} d={`M${w - 172 + i * 17} ${y}H${w - 24 + i * 5}`} />;
      })}
      <path d={`M0 ${h * 0.69 + 4}H${w - 190}`} />
    </g>
  );
}

function Roofs({ w, h, seed }: { w: number; h: number; seed: number }) {
  // Tanks, aerials and a washing line on the near roofs.
  const random = seeded(seed + 1);
  const y = h * 0.69;
  return (
    <g fill={LAND.near} stroke={LAND.near}>
      {Array.from({ length: Math.max(3, Math.floor((w - 130) / 64)) }, (_, i) => {
        const x = 14 + i * 64 + random() * 18;
        const kind = Math.floor(random() * 3);
        if (kind === 0) return <path key={i} d={`M${x} ${y}v-15h20v15M${x + 3} ${y}v6M${x + 10} ${y - 15}v-3`} strokeWidth="1.5" />;
        if (kind === 1) return <path key={i} d={`M${x + 8} ${y}v-28M${x + 1} ${y - 24}h14M${x + 3} ${y - 19}h10`} fill="none" strokeWidth="1.5" />;
        return <path key={i} d={`M${x} ${y}v-9h34v9Z`} strokeWidth="1" />;
      })}
    </g>
  );
}

function Fireflies({ w, h, seed }: { w: number; h: number; seed: number }) {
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

// A plane far up, right to left, with a trail that thins behind it.
function Plane({ w, h }: { w: number; h: number }) {
  const way = w + 260;
  return (
    <g className="sky-cross" style={crossing(w + 40, -220, way / 9, 0.3)}>
      <g transform={`translate(0 ${h * 0.29})`}>
        <defs>
          <linearGradient id="plane-trail">
            <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
        </defs>
        <rect x="5" y="-0.9" width="150" height="1.8" rx="0.9" fill="url(#plane-trail)" />
        <path data-touch="plane" d="M-7 0L5-1.2L5 1.2ZM-1 0L3-5H5L3.4 0L5 5H3Z" fill={LAND.near} opacity="0.85" />
      </g>
    </g>
  );
}

// A kite flown from just beyond the village, swaying on the wind. Its line
// fades out before the ground, clear of the words.
function Kite({ w, h }: { w: number; h: number }) {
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
          <path d="M0-10L7 0L0 8L-7 0Z" fill="#d9534f" />
          <path d="M0-10V8M-7 0H7" stroke={LAND.near} strokeOpacity="0.5" strokeWidth="0.6" />
          <path className="sky-tail" d="M0 8q-4 5 0 9t0 9q-4 5 0 9" fill="none" stroke={LAND.near} strokeOpacity="0.7" strokeWidth="0.9" strokeLinecap="round" />
        </g>
      </g>
    </g>
  );
}
