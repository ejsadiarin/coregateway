import { type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useInView } from "motion/react";
import { starfield } from "@/lib/constellation";
import { hash, seeded } from "@/lib/daily";
import { type Land, type Outing, type Room, type Scene, type Sky, type TimeOfDay, hasWater, isAfloat, isDark, isRoom, isVillage, isWet, isWild, orbAt } from "@/lib/sky";
import type { Holiday } from "@/lib/holiday";
import type { Cover } from "@/lib/eclipse";
import { CAKE, ECLIPSE, FESTIVE, LAND, LIGHT, SKY_TEXT, SPACE, SPOOKY, STAR, inkOf, moonColour, skyAt, tonesOf } from "@/lib/sky-colors";
import { Garland } from "./garland";
import { EclipsedSun } from "./eclipsed";
import { BigMoon } from "./moon-phase";
import { RAIL, along, isWide, sizeOf } from "./sky-land";
import { groundOf, openTo, spotsOf } from "./sky-stage";
import type { Orb } from "./orb-flight";
import { SkyPlay } from "./sky-play";
import { Aloft } from "./sky-aloft";
import { House, homesOf } from "./sky-houses";
import { LandScene, MilkyWay, OnWater } from "./sky-lands";
import { Passing } from "./sky-places";
import { Traffic } from "./sky-traffic";
import { FarLand, Lighthouse, NearLand, VillageSea } from "./sky-village";
import { stageOf } from "./story-land";
import { Lines, StoryLight } from "./story-lights";
import { KiteStrings, OutingScene, StoryBack } from "./story-outings";
import { RoomScene } from "./story-rooms";

// SkyScene draws Home's sky: the hour, the weather, and the scene this visit
// was dealt (sceneOf), with five lights that come on as quests are cleared.
// The colours and the sun or moon follow the minute, so an open page moves
// through the day by itself. There are three kinds of scene (lib/sky.ts):
// the wilds (sky-lands.tsx), the villages (sky-village.tsx) and the stories
// (story-rooms.tsx, story-outings.tsx), each worked out in pixels, so a wide
// screen shows more of it rather than a stretched one. A room is drawn over
// the weather and what a tap sets off; those are outside its window. Motion
// is CSS (app.css .sky-*), still off screen and with reduced motion. What
// answers a tap by name carries data-touch (sky-play.tsx).

// Drops are laid over one screen's height and drawn twice, so the fall
// repeats without a seam while only two groups move.
function drops(count: number, w: number, h: number, slant: number, name: string) {
  const random = seeded(hash(name));
  return Array.from({ length: count }, () => ({ x: random() * (w + Math.abs(slant)), y: random() * h, size: random() }));
}

// Where a shower's meteors start, across and down, and their beat and first
// wait in seconds.
const METEORS = [[0.86, 0.1, 17, 2], [0.55, 0.06, 23, 9], [0.95, 0.24, 29, 15]] as const;

export function SkyScene({
  time,
  minute,
  day,
  below,
  moon,
  cover = null,
  noted = false,
  meteors = 0,
  sky,
  scene,
  lit,
  cleared,
  date,
  holiday,
  onOrb,
  away = false,
  children,
}: {
  time: TimeOfDay;
  // The minute of the day, 0 to 1439, in the same time as time.
  minute: number;
  // The minutes the sun rises and sets, when the place is known.
  day?: { rise: number; set: number };
  // A strip on the same ground under the sky.
  below?: ReactNode;
  // The moon as it looks now.
  moon: { phase: number; facing?: number; red: number; shade?: Cover | null };
  // The moon over the sun, in an eclipse seen from here.
  cover?: Cover | null;
  // A note stands at the top of the sky (SkyNote).
  noted?: boolean;
  // Meteors an hour from a shower, now.
  meteors?: number;
  // Left out when the weather isn't known.
  sky?: Sky;
  scene: Scene;
  // How many of the five lights are lit.
  lit: number;
  cleared: boolean;
  date: string;
  // Dresses the sky up.
  holiday?: Holiday;
  // A tap on the sun or moon; left out, they only play.
  onOrb?: (orb: Orb) => void;
  // The sun or moon has gone to Today's sky.
  away?: boolean;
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
  const moonlight = (moon.shade?.amount ?? 0) > 0.9999 ? ECLIPSE.copper : moonColour(moon.red, LIGHT.moon);
  // The day hardly dims until most of the sun is gone.
  const dusk = dark || !cover ? 0 : Math.max(0, (cover.amount - 0.6) / 0.4) ** 2 * 0.78;
  const grey = sky !== undefined && sky !== "clear";
  const { land, seed } = scene;
  const wide = isWide(w);
  const village = isVillage(land);
  const wild = isWild(land) ? land : undefined;
  const story = village || wild ? undefined : (land as Room | Outing);
  const room = isRoom(land);
  const homes = useMemo(() => homesOf(land, seed), [land, seed]);
  const lights = dark || time === "dusk";
  const stars = useMemo(() => starfield(Math.round(w / 5), `home:${seed}`), [w, seed]);
  // Houses a tap turned the other way. The windows count quests, so clearing
  // one puts them right again.
  const [turned, setTurned] = useState<{ lit: number; houses: number[] }>({ lit, houses: [] });
  const flipped = turned.lit === lit ? turned.houses : [];
  const [wished, setWished] = useState(false);
  const touch = (what: "house" | "cake", i: number) => {
    if (what === "cake") return setWished((was) => !was);
    setTurned({ lit, houses: flipped.includes(i) ? flipped.filter((n) => n !== i) : [...flipped, i] });
  };
  const floor = useCallback((x: number) => groundOf(land, x, w, h), [land, w, h]);
  const houses = useMemo(() => spotsOf(land, w, h), [land, w, h]);
  const stage = stageOf(land, w, h);
  const cakeX = story ? stage.x + 150 * stage.k : (houses[2].x + houses[3].x) / 2;
  // On what ground there is, clear of the words.
  const cakeY = story ? stage.y + 3 : Math.min(floor(cakeX), h * (wide ? 0.72 : 0.6)) + 2;
  const effect = holiday?.effect;
  const snowy = sky === "snow" || effect === "snow";
  const plain = skyAt(minute);
  const nearColour = plain.near;
  // A village stands in the plain light of the hour; a wild, or what a story
  // looks out on, in its own.
  const from = wild ?? scene.view;
  const tones = useMemo(() => (from ? tonesOf(from, minute, { snowy, grey }) : undefined), [from, minute, snowy, grey]);
  const outside = useMemo(() => inkOf(minute, land === "orbit" ? 0.35 : 0.72), [minute, land]);
  const ink = useMemo(() => (room || land === "ramen" ? inkOf(minute, 0.46) : outside), [minute, land, room, outside]);
  const near = useMemo(() => (village ? along(w, land === "rooftops" ? 1 : 3, floor, h) : ""), [village, land, w, h, floor]);
  const { top, bottom } = land === "orbit" ? { top: outside(SPACE.top), bottom: outside(SPACE.bottom) } : (tones ?? plain);
  const on = houses.map((_, i) => i < lit !== flipped.includes(i));
  const telling = { w, h, seed, time, sky, lights, wet: isWet(sky) || sky === "snow", ...stage };
  const at = orbAt(minute, day);
  // Clear of the note, when there is one.
  const orb = { x: wide ? RAIL + at.through * (w - RAIL * 2) : w * at.x, y: Math.max(h * at.y, noted ? 74 : 0) };
  // Rays turn round a high sun in a clear sky.
  const rays = !at.moon && !grey && !cover && (time === "midday" || time === "afternoon");

  // What stands before the weather: for a room, the room.
  const front = (
    <>
      {land === "rider" && <KiteStrings spots={houses} {...stage} />}
      {story && !room && <OutingScene story={story as Outing} {...telling} p={ink} />}
      {room && <RoomScene story={land} {...telling} p={ink} />}
      <rect width={w} height={h} fill="url(#sky-shade)" mask={wide && !village ? "url(#sky-words)" : undefined} />
      {wide && !village && <rect width={w} height={h} fill="url(#sky-foot)" />}
      {village && (
        <>
          <NearLand land={land} critter={scene.critter} w={w} h={h} lights={lights} snowy={snowy} />
          <Traffic traffic={scene.traffic} seed={seed} w={w} h={h} lights={lights} />
        </>
      )}

      {story && <Lines story={story} spots={houses} on={on} w={w} h={h} p={ink} />}
      {houses.map((house, i) => {
        const late = flipped.includes(i) ? 0 : i * 0.12;
        if (story) return <StoryLight key={i} story={story} index={i} {...house} lit={on[i]} late={late} p={ink} floats={land === "orbit" || land === "rider"} />;
        return (
          <g key={i} className={land === "clouds" || land === "islets" ? "sky-bob" : land === "sea" ? "sky-rock" : undefined} style={{ animationDuration: `${7 + i}s`, animationDelay: `${-i * 1.9}s` }}>
            <House land={land} tones={tones} home={homes[i]} {...house} index={i} snowy={snowy} lit={on[i]} late={late} smokes={i < lit && i % 2 === 0} festive={effect === "snow"} />
            {on[i] && lights && wild && (hasWater(land) || land === "city" || land === "peaks") && <OnWater x={house.x} y={house.y + 14 * house.size} late={-i} />}
          </g>
        );
      })}
      {effect === "spooky" &&
        [1, 3].map((i) => {
          if (story) return <Pumpkin key={i} x={stage.x + (i - 2) * 158 * stage.k} y={stage.y + 4} size={stage.k * 1.7} />;
          // On the ground beside a house; with none, at its door.
          const x = houses[i].x - (isAfloat(land) ? 12 : 24) * houses[i].size;
          return <Pumpkin key={i} x={x} y={land === "terraces" || isAfloat(land) ? houses[i].y + 2 : floor(x) + 2} size={sizeOf(w) * (isAfloat(land) ? 0.7 : 1)} />;
        })}
      {effect === "birthday" && <Cake x={cakeX} y={cakeY} size={sizeOf(w) * 0.85} out={wished} />}
      {/* These come in as the day turns, so they fade in. */}
      {village && (
        <g key={`near-${scene.details.join()}`} className="sky-fade-in">
          <Aloft scene={scene} w={w} h={h} lights={lights} near />
        </g>
      )}
    </>
  );

  return (
    <>
      <div
        ref={box}
        data-testid="home-sky"
        data-land={land}
        data-seed={seed}
        data-lit={lit}
        data-sky={sky ?? "unknown"}
        data-time={time}
        data-still={!seen || undefined}
        className="sky relative isolate flex h-84 flex-col justify-end overflow-hidden md:h-92"
        style={{ color: SKY_TEXT, background: `linear-gradient(${top}, ${bottom} ${village ? 72 : 60}%)`, "--land": nearColour } as CSSProperties}
      >
        <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 -z-10 size-full" aria-hidden>
          <defs>
            <radialGradient id="lamp-glow">
              <stop offset="0" stopColor={LIGHT.lampGlow} stopOpacity="0.6" />
              <stop offset="1" stopColor={LIGHT.lampGlow} stopOpacity="0" />
            </radialGradient>
            <radialGradient id="orb-glow">
              <stop offset="0.2" stopColor={dark ? moonlight : LIGHT.sun} stopOpacity={dark ? 0.2 : 0.45} />
              <stop offset="1" stopColor={dark ? moonlight : LIGHT.sun} stopOpacity="0" />
            </radialGradient>
            {/* The words stand on a dark ground at every hour: across a phone,
                and on a wide screen on the left, so the scene keeps its
                colours on the right. */}
            <linearGradient id="sky-shade" x2="0" y2="1">
              <stop offset={village ? 0.4 : wide ? 0.42 : 0.5} stopColor={LAND.near} stopOpacity="0" />
              <stop offset={village || wide ? 0.72 : 0.68} stopColor={LAND.near} stopOpacity={village ? 0.72 : 0.74} />
              <stop offset="1" stopColor={LAND.near} stopOpacity={village ? 0.86 : 0.94} />
            </linearGradient>
            <linearGradient id="sky-side">
              <stop offset="0.3" stopColor="#fff" />
              <stop offset="0.62" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <mask id="sky-words" maskUnits="userSpaceOnUse" width={w} height={h}>
              <rect width={w} height={h} fill="url(#sky-side)" />
            </mask>
            {/* Into the day line's ground under it. */}
            <linearGradient id="sky-foot" x2="0" y2="1">
              <stop offset="0.74" stopColor={LAND.near} stopOpacity="0" />
              <stop offset="1" stopColor={LAND.near} stopOpacity="0.94" />
            </linearGradient>
          </defs>

          {dark && (sky === undefined || sky === "clear") && <MilkyWay w={w} h={h} />}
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
              <circle className="sky-breathe" r="78" fill="url(#orb-glow)" opacity={dusk ? 1 - dusk : undefined} />
              <g className="sky-away" data-away={away || undefined}>
              {rays && (
                <g className="sky-rays" stroke={LIGHT.sun} strokeLinecap="round" strokeWidth="2" opacity="0.32">
                  {Array.from({ length: 12 }, (_, i) => (
                    <path key={i} d="M0-38V-50" transform={`rotate(${i * 30})`} />
                  ))}
                </g>
              )}
              {at.moon ? (
                <BigMoon phase={moon.phase} facing={moon.facing} colour={moonColour(moon.red, LIGHT.moon)} shade={moon.shade} />
              ) : (
                <EclipsedSun cover={cover} r={28} colour={LIGHT.sun} />
              )}
              </g>
            </g>
          )}

          {grey && sky !== "fog" && <Clouds w={w} h={h} dark={dark} heavy={sky !== "cloud"} />}

          {cleared && dark && (
            <g className="sky-shooting">
              <path d={`M${w * 0.62} ${h * 0.12}l84 -32`} stroke={STAR.bright} strokeWidth="1.8" strokeLinecap="round" />
            </g>
          )}
          {/* A shower's come from one side of the sky, the more the richer it is. */}
          {dark && meteors >= 1 && (sky === undefined || sky === "clear") &&
            METEORS.slice(0, meteors >= 20 ? 3 : meteors >= 5 ? 2 : 1).map(([x, y, lasts, late]) => (
              <g key={x} data-testid="meteor" className="sky-shooting" style={{ animationDuration: `${lasts}s`, animationDelay: `${late}s` }}>
                <path d={`M${w * x} ${h * y}l58 -22`} stroke={STAR.bright} strokeWidth="1.5" strokeLinecap="round" />
              </g>
            ))}
          {scene.details.includes("lightning") && <Lightning w={w} h={h} seed={seed} />}
          {/* A detail that comes in as the day turns fades in. */}
          <g key={`far-${scene.details.join()}`} className="sky-fade-in">
            <Aloft scene={scene} w={w} h={h} lights={lights} />
          </g>

          {village && (
            <>
              <FarLand land={land} w={w} h={h} seed={seed} lights={lights} />
              {hasWater(land) && <VillageSea w={w} h={h} orbX={orb.x} bright={!grey} />}
              {land === "harbour" && <Lighthouse w={w} h={h} lights={lights} />}
              <Passing details={scene.details} w={w} h={h} seed={seed} dark={lights} />
              <path d={near} fill={LAND.near} opacity="0.94" />
            </>
          )}
          {from && tones && (
            <LandScene land={from} w={w} h={h} seed={seed} tones={tones} lights={lights} orbX={orb.x} bright={!grey} starry={dark && (sky === undefined || sky === "clear")} />
          )}
          {(land === "carriage" || land === "orbit" || land === "rider") && <StoryBack story={land} {...telling} p={outside} />}

          {sky === "fog" && (
            <g fill={STAR.soft}>
              <ellipse className="sky-drift" cx={w * 0.35} cy={h * 0.5} rx={w * 0.6} ry="20" opacity="0.2" />
              <ellipse className="sky-drift" style={{ animationDelay: "-14s" }} cx={w * 0.7} cy={h * 0.4} rx={w * 0.5} ry="15" opacity="0.15" />
              <ellipse className="sky-drift" style={{ animationDelay: "-7s" }} cx={w * 0.2} cy={h * 0.3} rx={w * 0.45} ry="12" opacity="0.1" />
            </g>
          )}
          {(isWet(sky) || sky === "snow") && <Falling w={w} h={h} sky={sky} rain={scene.rain} />}
          {isWet(sky) && !room && <Splashes land={land} w={w} h={h} seed={seed} />}

          {!room && front}
        </svg>
        {room && (
          <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="absolute inset-0 -z-[5] size-full" aria-hidden>
            {front}
          </svg>
        )}
        {dusk > 0 && (
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 -z-[4]"
            style={{ background: `radial-gradient(circle at ${orb.x}px ${orb.y}px, transparent 40px, ${ECLIPSE.disc} 260px)`, opacity: dusk, maskImage: "linear-gradient(#000 62%, transparent)" }}
          />
        )}
        <SkyPlay
          setting={{ effect, time, dark, sky, land, year: Number(date.slice(0, 4)) + (date.slice(5, 7) === "12" ? 1 : 0), opening: date.endsWith("-01-01"), ground: floor }}
          behind={room}
          onTouch={touch}
          onOrb={onOrb}
        />
        {effect === "snow" && <Garland />}
        {effect === "birthday" && <Garland flags />}
        {children}
      </div>
      {below && <div style={{ background: nearColour, "--ground": nearColour } as CSSProperties}>{below}</div>}
    </>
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
  const count = Math.round((w / 390) * (snow ? 28 : rain === "drizzle" ? 26 : sky === "storm" ? 62 : 44));
  const length = rain === "drizzle" ? 8 : rain === "slanting" ? 20 : 16;
  const layers = [
    { name: "far", share: 0.6, seconds: snow ? 14 : 1.5, opacity: 0.22 },
    { name: "near", share: 0.4, seconds: snow ? 9 : 0.95, opacity: snow ? 0.5 : 0.42 },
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
        const floor = groundOf(land, x, w, h);
        const y = hasWater(land) && x < openTo(land, w) ? h * (0.6 + random() * 0.08) : floor + 3 + random() * 7;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <ellipse className="sky-splash" rx="6" ry="1.8" opacity="0" style={{ animationDelay: `${-random() * 2.4}s`, animationDuration: `${1.6 + random()}s` }} />
          </g>
        );
      })}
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
