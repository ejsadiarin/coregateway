import { type ReactNode, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useInView } from "motion/react";
import { starfield } from "@/lib/constellation";
import { hash, seeded } from "@/lib/daily";
import { type Land, type Scene, type Sky, type TimeOfDay, HOUSES, isDark, isWet } from "@/lib/sky";
import { LAND, LIGHT, NEAR, SKY, SKY_TEXT, STAR } from "@/lib/sky-colors";

// SkyScene draws Home's sky: the hour, the weather, and the land the date
// picked, with a village whose windows light as quests are cleared. The
// land is worked out in pixels, so a wide screen shows more of it rather
// than a stretched one. Motion is CSS (app.css .sky-*), still off screen
// and with reduced motion.

const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

// ground is how high the near land stands at x: low on the left, under the
// words, and up to the village on the right.
function ground(land: Land, x: number, w: number, h: number): number {
  const village = smooth((x - (w - 210)) / 110);
  const low = h * 0.69;
  const high = h * 0.5;
  if (land === "rooftops") return low - (low - high) * (x > w - 118 ? 1 : 0);
  if (land === "terraces") return low - (Math.round(village * 5) / 5) * (low - high);
  const roll = land === "hills" ? Math.sin(x / 47) * 5 + Math.sin(x / 19) * 1.5 : 0;
  return low - village * (low - high) + roll * (1 - village);
}

const along = (w: number, step: number, y: (x: number) => number, h: number) => {
  let d = `M0 ${h}`;
  for (let x = 0; x <= w + step; x += step) d += `L${x} ${y(x).toFixed(1)}`;
  return `${d}L${w + step} ${h}Z`;
};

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
  sky,
  scene,
  lit,
  cleared,
  children,
}: {
  time: TimeOfDay;
  // Left out when the weather isn't known.
  sky?: Sky;
  scene: Scene;
  // How many of the village's windows are lit.
  lit: number;
  cleared: boolean;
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

  const dark = isDark(time);
  const grey = sky !== undefined && sky !== "clear";
  const { land, detail, seed } = scene;
  const [top, bottom] = SKY[time];
  const stars = useMemo(() => starfield(Math.round(w / 5), `home:${seed}`), [w, seed]);
  const far = useMemo(() => farLand(land, w, h, seed), [land, w, h, seed]);
  const near = useMemo(() => along(w, land === "rooftops" ? 1 : 3, (x) => ground(land, x, w, h), h), [land, w, h]);
  const houses = Array.from({ length: HOUSES }, (_, i) => {
    const x = w - 100 + i * 20;
    return { x, y: ground(land, x, w, h) + 2 + (land === "rooftops" ? 0 : [2, -2, 1, -3, 2][i]), tall: [0, 3, 1, 4, 0][i] };
  });
  const orb = { x: w * 0.74, y: h * { late: 0.27, night: 0.25, morning: 0.36, afternoon: 0.2, dusk: 0.45 }[time] };

  return (
    <div
      ref={box}
      data-testid="home-sky"
      data-land={land}
      data-lit={lit}
      data-sky={sky ?? "unknown"}
      data-still={!seen || undefined}
      className="sky relative isolate flex h-84 flex-col justify-end overflow-hidden md:h-92"
      style={{ color: SKY_TEXT, background: `linear-gradient(${top}, ${bottom} 72%)`, "--land": NEAR[time] } as React.CSSProperties}
    >
      <svg viewBox={`0 0 ${w} ${h}`} className="absolute inset-0 -z-10 size-full" aria-hidden>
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
          </g>
        )}

        {sky !== "storm" && (
          <g transform={`translate(${orb.x} ${orb.y})`} opacity={grey ? 0.6 : 1}>
            <circle r="78" fill="url(#orb-glow)" />
            {dark ? (
              <path d="M6-26a27 27 0 1 0 22 36A23 23 0 0 1 6-26Z" fill={LIGHT.moon} />
            ) : (
              <circle r="28" fill={LIGHT.sun} />
            )}
          </g>
        )}

        {grey && sky !== "fog" && <Clouds w={w} h={h} dark={dark} heavy={sky !== "cloud"} />}

        {cleared && dark && (
          <g className="sky-shooting">
            <path d={`M${w * 0.62} ${h * 0.12}l84 -32`} stroke={STAR.bright} strokeWidth="1.8" strokeLinecap="round" />
          </g>
        )}
        {detail === "lightning" && <Lightning w={w} h={h} seed={seed} />}
        {detail === "birds" && <Birds w={w} h={h} />}

        <path d={far} fill={LAND.far} opacity={land === "sea" ? 0.55 : 0.42} />
        {land === "sea" && <Sea w={w} h={h} orbX={orb.x} bright={!grey} />}
        {detail === "boat" && <Boat w={w} h={h} dark={dark || time === "dusk"} />}
        {detail === "train" && <Train w={w} h={h} dark={dark || time === "dusk"} />}

        <path d={near} fill={LAND.near} opacity="0.94" />
        {land === "terraces" && <Paddies w={w} h={h} />}
        {land === "rooftops" && <Roofs w={w} h={h} seed={seed} />}

        {sky === "fog" && (
          <g fill={STAR.soft}>
            <ellipse className="sky-drift" cx={w * 0.35} cy={h * 0.5} rx={w * 0.6} ry="20" opacity="0.2" />
            <ellipse className="sky-drift" style={{ animationDelay: "-14s" }} cx={w * 0.7} cy={h * 0.4} rx={w * 0.5} ry="15" opacity="0.15" />
            <ellipse className="sky-drift" style={{ animationDelay: "-7s" }} cx={w * 0.2} cy={h * 0.3} rx={w * 0.45} ry="12" opacity="0.1" />
          </g>
        )}
        {(isWet(sky) || sky === "snow") && <Falling w={w} h={h} sky={sky} rain={scene.rain} />}

        <rect width={w} height={h} fill="url(#sky-shade)" />

        {houses.map((house, i) => (
          <House key={i} {...house} lit={i < lit} late={i * 0.12} />
        ))}
        {detail === "fireflies" && <Fireflies w={w} h={h} seed={seed} />}
      </svg>
      {children}
    </div>
  );
}

function House({ x, y, tall, lit, late }: { x: number; y: number; tall: number; lit: boolean; late: number }) {
  const up = 12 + tall;
  return (
    <g data-house transform={`translate(${x} ${y})`}>
      <path d={`M-8 0V${-up}L0 ${-up - 8}L8 ${-up}V0`} fill={LAND.near} stroke={STAR.line} strokeOpacity="0.16" strokeWidth="0.8" />
      {lit ? (
        <g className="sky-lamp" style={{ animationDelay: `${late}s` }}>
          <circle cy={-up + 5} r="15" fill="url(#lamp-glow)" />
          <rect x="-2.6" y={-up + 1.5} width="5.2" height="6.5" rx="0.6" fill={LIGHT.lamp} />
        </g>
      ) : (
        <rect x="-2.6" y={-up + 1.5} width="5.2" height="6.5" rx="0.6" fill={STAR.soft} opacity="0.12" />
      )}
    </g>
  );
}

function Clouds({ w, h, dark, heavy }: { w: number; h: number; dark: boolean; heavy: boolean }) {
  const puffs = [
    { x: 0.6, y: 0.31, wide: 150 },
    { x: 0.08, y: 0.22, wide: 124 },
    { x: 0.36, y: 0.13, wide: 104 },
    ...(w > 700 ? [{ x: 0.84, y: 0.17, wide: 140 }, { x: 0.22, y: 0.36, wide: 132 }] : []),
  ];
  return (
    <g fill={heavy && !dark ? STAR.soft : "#fff"}>
      {puffs.map((p, i) => (
        <g key={i} className="sky-drift" style={{ animationDelay: `${-i * 9}s` }}>
          {/* One opacity for the whole cloud, so its parts don't show through each other. */}
          <g opacity={dark ? (heavy ? 0.15 : 0.12) : heavy ? 0.34 : 0.42} transform={`translate(${p.x * w} ${p.y * h})`}>
            <path
              d={`M11 0H${p.wide - 11}a11 11 0 0 0 0-22H${p.wide * 0.74}a${p.wide * 0.2} 18 0 0 0-${p.wide * 0.4} 0H11a11 11 0 0 0 0 22Z`}
            />
          </g>
        </g>
      ))}
    </g>
  );
}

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
          <g
            key={l.name}
            className="sky-fall"
            fill={snow ? "#fff" : "none"}
            stroke={snow ? "none" : "#fff"}
            strokeWidth="1.2"
            strokeLinecap="round"
            opacity={l.opacity}
            style={{ "--fall-x": `${slant}px`, "--fall-y": `${h}px`, animationDuration: `${l.seconds}s` } as React.CSSProperties}
          >
            <g>{tile}</g>
            <g transform={`translate(${-slant} ${-h})`}>{tile}</g>
          </g>
        );
      })}
    </>
  );
}

function Sea({ w, h, orbX, bright }: { w: number; h: number; orbX: number; bright: boolean }) {
  const y = h * 0.585;
  return (
    <>
      <rect y={y} width={w} height={h - y} fill={LAND.far} opacity="0.5" />
      <g stroke={LIGHT.water} strokeLinecap="round" opacity={bright ? 0.5 : 0.24}>
        {[0, 1, 2, 3, 4].map((i) => (
          <path
            key={i}
            className="sky-twinkle"
            style={{ animationDelay: `${-i * 0.9}s`, animationDuration: `${3 + (i % 3)}s` }}
            d={`M${orbX - 64 + (i % 2) * 12} ${y + 5 + i * 6}h${46 - i * 6}`}
            strokeWidth="1.3"
          />
        ))}
      </g>
    </>
  );
}

function Boat({ w, h, dark }: { w: number; h: number; dark: boolean }) {
  return (
    <g className="sky-sail">
      <g transform={`translate(${w * 0.4} ${h * 0.6})`}>
        <path d="M-13 0H13L9 6H-9ZM-1 0V-15L9-2H-1Z" fill={LAND.near} />
        {dark && (
          <g className="sky-twinkle">
            <circle cx="-8" cy="-5" r="13" fill="url(#lamp-glow)" />
            <circle cx="-8" cy="-4" r="1.9" fill={LIGHT.lamp} />
          </g>
        )}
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
      <g className="sky-train" style={{ "--train": `${w + 150}px` } as React.CSSProperties}>
        {[0, 1, 2, 3].map((c) => (
          <g key={c} transform={`translate(${-c * 32} ${y - 11})`}>
            <path d={c === 0 ? "M0 0H22Q29 2 30 10H0Z" : "M0 0H30V10H0Z"} fill={LAND.near} />
            <path d="M4 3h4v3h-4zM11 3h4v3h-4zM18 3h4v3h-4z" fill={dark ? LIGHT.lamp : LIGHT.water} opacity={dark ? 0.95 : 0.6} />
          </g>
        ))}
      </g>
    </>
  );
}

function Birds({ w, h }: { w: number; h: number }) {
  return (
    <g className="sky-birds" style={{ "--birds": `${w * 0.5}px` } as React.CSSProperties} fill="none" stroke={LAND.near} strokeOpacity="0.7" strokeWidth="1.6" strokeLinecap="round">
      {[[0, 0], [16, 8], [-15, 9], [31, 17], [-29, 19]].map(([x, y], i) => (
        <path key={i} transform={`translate(${w * 0.28 + x} ${h * 0.2 + y})`} d="M-6-3Q-2-4 0 0Q2-4 6-3" />
      ))}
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
      {Array.from({ length: 10 }, (_, i) => {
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
