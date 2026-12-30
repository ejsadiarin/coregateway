import { type CSSProperties, useMemo } from "react";
import { hash, seeded } from "@/lib/daily";
import type { Critter, Detail } from "@/lib/sky";
import { FESTIVE, HIDE, METAL, LAND, LAVA, LIGHT, PAINT, SNOW, STAR } from "@/lib/sky-colors";
import { isWide } from "./sky-land";
import { climbOf, shoreOf } from "./village-land";
import { Crossing } from "./sky-aloft";

// What some villages have of their own in Home's sky, and what passes over the
// land or the water. sky-village.tsx puts the land itself together.

const place = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;

// Snow on the tops of a sharp ridge, its lower edge in points.
export function SnowCaps({ w, h, step, at, lights }: { w: number; h: number; step: number; at: (x: number) => number; lights: boolean }) {
  const d = useMemo(() => {
    let all = "";
    for (let i = 1; i * step < w + step; i += 2) {
      const x = i * step;
      const top = at(x);
      // Only the high ones keep snow.
      if (top > h * 0.4) continue;
      const deep = Math.min(0.42, 0.3 + (h * 0.4 - top) / h);
      const [a, b] = [x - step * deep, x + step * deep];
      const [ya, yb] = [at(a), at(b)];
      const edge = [0.2, 0.4, 0.55, 0.75].map((t, n) => place(b + (a - b) * t, yb + (ya - yb) * t + (n % 2 ? 7 : -9)));
      all += `M${place(a, ya)}L${place(x, top)}L${place(b, yb)}L${edge.join("L")}Z`;
    }
    return all;
  }, [w, h, step, at]);
  return <path d={d} fill={SNOW} opacity={lights ? 0.3 : 0.72} />;
}

// A volcano as even as Mayon, smoking. A tap wakes it a little.
export function Volcano({ w, h, seed, lights }: { w: number; h: number; seed: number; lights: boolean }) {
  const wide = isWide(w);
  const x = w * (wide ? 0.27 + ((seed % 7) / 7) * 0.12 : 0.34);
  const top = h * 0.23;
  const foot = h * 0.68;
  const half = wide ? Math.min(430, w * 0.3) : w * 0.52;
  // Each side falls steeply, then runs out flat.
  const side = (dir: 1 | -1) => Array.from({ length: 24 }, (_, i) => (i + 1) / 24).map((t) => place(x + dir * (11 + t * half), foot - (foot - top) * (1 - t) ** 2.1));
  const [left, right] = [side(-1), side(1)];
  const rim = `${place(x - 11, top)}L${place(x - 5, top + 3)}L${place(x + 2, top + 1)}L${place(x + 11, top)}`;
  return (
    <>
      {[0, 1, 2, 3].map((n) => (
        <g key={n} transform={`translate(${x} ${top}) scale(4.4)`}>
          <circle className="sky-smoke" r="2.2" fill={STAR.soft} opacity="0" style={{ animationDuration: "13s", animationDelay: `${-n * 3.25}s` }} />
        </g>
      ))}
      {lights && <circle className="sky-blink" cx={x} cy={top} r="30" fill="url(#lava-glow)" />}
      <defs>
        <radialGradient id="lava-glow">
          <stop offset="0" stopColor={LAVA[0]} stopOpacity="0.7" />
          <stop offset="1" stopColor={LAVA[0]} stopOpacity="0" />
        </radialGradient>
      </defs>
      <path d={`M${left.slice().reverse().join("L")}L${rim}L${right.join("L")}Z`} fill={LAND.far} opacity="0.56" />
      {/* Gullies down its sides. */}
      <path d={[-0.5, 0.1, 0.62].map((t) => `M${place(x + t * 14, top + 8)}Q${place(x + t * 40, top + h * 0.13)} ${place(x + t * 110, top + h * 0.27)}`).join("")} fill="none" stroke={STAR.line} strokeOpacity="0.16" strokeWidth="1.6" strokeLinecap="round" />
      {lights && <path className="sky-blink" d={`M${place(x - 2, top + 2)}q3 9-1 17t3 19`} fill="none" stroke={LAVA[0]} strokeWidth="1.8" strokeLinecap="round" />}
      <path data-touch="volcano" d={`M${place(x - 26, top + 40)}L${rim}L${place(x + 26, top + 40)}Z`} fill={LAND.far} fillOpacity="0.01" />
    </>
  );
}

// A desert's far side: tables of rock, or pyramids.
export function Mesas({ w, h, seed }: { w: number; h: number; seed: number }) {
  const random = seeded(seed + 41);
  const k = isWide(w) ? 1 : 0.6;
  const y = h * 0.62;
  if (seed % 2)
    return [[0.2, 0.27], [0.33, 0.19], [0.44, 0.12]].map(([at, high]) => {
      const x = w * (at + (isWide(w) ? 0 : (at - 0.2) * 0.9));
      const up = h * high * (isWide(w) ? 1 : 0.82);
      return (
        <g key={at} fill={LAND.far}>
          <path d={`M${place(x - up * 1.15, y)}L${place(x, y - up)}L${place(x + up * 1.15, y)}Z`} opacity="0.4" />
          <path d={`M${place(x, y - up)}L${place(x + up * 1.15, y)}H${(x + up * 0.34).toFixed(1)}Z`} opacity="0.35" />
        </g>
      );
    });
  return [0.08, 0.27, 0.43, 0.64, 0.86].map((at, i) => {
    const x = w * at;
    const wide = (56 + random() * 70) * k;
    const top = y - h * (0.12 + random() * 0.17) * (isWide(w) ? 1 : 0.6);
    return (
      <g key={at}>
        <path d={`M${place(x - wide * 0.86, y)}L${place(x - wide * 0.56, top + 16)}L${place(x - wide * 0.5, top)}H${(x + wide * 0.5).toFixed(1)}L${place(x + wide * 0.55, top + 19)}L${place(x + wide * 0.86, y)}Z`} fill={LAND.far} opacity={i % 2 ? 0.3 : 0.44} />
        <path d={`M${place(x - wide * 0.53, top + 8)}H${(x + wide * 0.52).toFixed(1)}`} stroke={STAR.line} strokeOpacity="0.14" strokeWidth="2" />
      </g>
    );
  });
}

// A long bridge over the bay, cars' lights running along it.
export function Bridge({ w, h, lights }: { w: number; h: number; lights: boolean }) {
  const end = shoreOf(w) + 40;
  const deck = h * 0.55;
  const high = h * (isWide(w) ? 0.25 : 0.17);
  const [a, b] = [end * 0.24, end * 0.76];
  const top = deck - high;
  // The cable between the towers hangs in a curve, and runs straight outside.
  const cable = (x: number) => (x < a ? deck - (high * Math.max(0, x)) / a : x > b ? deck - (high * Math.max(0, end - x)) / (end - b) : top + (high - 5) * (1 - ((2 * (x - a)) / (b - a) - 1) ** 2));
  const xs = Array.from({ length: Math.floor(end / 11) }, (_, i) => i * 11 + 6);
  return (
    <>
      <g fill="none" stroke={LAND.far} strokeOpacity="0.85">
        <path d={xs.map((x) => `M${place(x, cable(x))}V${deck}`).join("")} strokeWidth="0.6" />
        <path d={`M0 ${deck}L${xs.map((x) => place(x, cable(x))).join("L")}`} strokeWidth="1.6" />
        <path d={`M0 ${deck}H${end}`} strokeWidth="3.4" />
        {[a, b].map((x) => (
          <path key={x} d={`M${x - 4} ${h * 0.6}V${top - 5}M${x + 4} ${h * 0.6}V${top - 5}M${x - 4} ${top + 6}H${x + 4}M${x - 4} ${top + high * 0.5}H${x + 4}`} strokeWidth="2.2" />
        ))}
      </g>
      {[a, b].map((x, i) => (
        <circle key={x} className="sky-blink" style={{ animationDuration: "3s", animationDelay: `${-i * 1.5}s` }} cx={x} cy={top - 7} r="1.7" fill={FESTIVE[0]} />
      ))}
      {[0.1, 0.38, 0.8].map((at, i) => {
        const [from, to] = i === 1 ? [end + 6, -10] : [-10, end + 6];
        return (
          <g key={at} className="sky-cross" style={{ "--from": `${from}px`, "--to": `${to}px`, animationDuration: `${(end / 15).toFixed(1)}s`, animationDelay: `${(-at * end) / 15}s` } as CSSProperties}>
            <path d={`M0 ${deck - 3.4}h5`} stroke={lights ? (i === 1 ? LIGHT.lamp : FESTIVE[0]) : LAND.near} strokeWidth="2.2" strokeLinecap="round" />
          </g>
        );
      })}
    </>
  );
}

// A Ferris wheel on the bay's shore. A tap gives it a spin.
export function Wheel({ w, floor, size, lights }: { w: number; floor: (x: number) => number; size: number; lights: boolean }) {
  const x = shoreOf(w) + climbOf(w) * 0.4;
  const spokes = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2);
  const [r, up] = [27, 34];
  return (
    <g transform={`translate(${x} ${floor(x) + 3}) scale(${size * 0.86})`}>
      <path d={`M-13 2L0 ${-up}L13 2`} fill="none" stroke={METAL.roof} strokeWidth="1.8" />
      <g transform={`translate(0 ${-up})`}>
        {lights && <circle r="42" fill="url(#lamp-glow)" opacity="0.5" />}
        <g data-touch="wheel">
          <g className="sky-rays" style={{ animationDuration: "48s" }}>
            <g fill="none" stroke={STAR.line} strokeOpacity="0.75">
              <circle r={r} strokeWidth="1.5" />
              <circle r={r * 0.6} strokeWidth="0.7" />
              <path d={spokes.map((a) => `M0 0L${place(Math.cos(a) * r, Math.sin(a) * r)}`).join("")} strokeWidth="0.6" />
            </g>
            {spokes.map((a, i) => (
              <circle key={i} className={lights ? "sky-blink" : undefined} style={{ animationDuration: "3s", animationDelay: `${-i * 0.3}s` }} cx={Math.cos(a) * r} cy={Math.sin(a) * r} r="2.9" fill={FESTIVE[i % FESTIVE.length]} />
            ))}
          </g>
        </g>
        <circle r="2.6" fill={METAL.roof} />
      </g>
    </g>
  );
}

function Train({ w, h, dark, steam, paint }: { w: number; h: number; dark: boolean; steam: boolean; paint: string }) {
  const y = h * 0.615;
  const glass = { fill: dark ? LIGHT.lamp : LIGHT.water, opacity: dark ? 0.95 : 0.6 };
  return (
    <>
      <path d={`M0 ${y}H${w}`} stroke={LAND.near} strokeWidth="2.4" />
      <path d={Array.from({ length: Math.ceil(w / 34) }, (_, i) => `M${i * 34 + 10} ${y}V${h * 0.75}`).join("")} stroke={LAND.near} strokeWidth="2" />
      <g className="sky-train" style={{ "--train": `${w + 190}px` } as CSSProperties}>
        <g data-touch="train">
          {steam ? (
            <g transform={`translate(0 ${y - 1.4})`}>
              {[0, 1, 2].map((n) => (
                <g key={n} transform="translate(22 -17)">
                  <circle className="sky-smoke" r="3" fill={STAR.soft} opacity="0" style={{ animationDuration: "2.7s", animationDelay: `${-n * 0.9}s` }} />
                </g>
              ))}
              <path d="M0-2V-15H-1V-17H11V-15H10V-11H20V-16H19V-18H25V-16H24V-11H27Q29-11 29-8V-2Z" fill={LAND.near} />
              <path d="M2.4-13H7.6V-9H2.4Z" {...glass} />
              <path d="M10-8H28" stroke={paint} strokeWidth="1.6" />
              {[4, 12, 20, 26].map((x) => (
                <circle key={x} cx={x} cy="-1.6" r="2.4" fill={LAND.near} stroke={METAL.roof} strokeWidth="0.6" />
              ))}
              {[1, 2, 3, 4].map((c) => (
                <g key={c} transform={`translate(${-c * 27} 0)`}>
                  <path d="M0-2V-11H24V-2Z" fill={c === 1 ? LAND.near : PAINT[c % PAINT.length]} />
                  <path d="M24-3H27M4-1.6h4M16-1.6h4" stroke={LAND.near} strokeWidth="2.6" />
                  {c > 1 && <path d="M3-9H7V-5.6H3ZM10-9H14V-5.6H10ZM17-9H21V-5.6H17Z" {...glass} />}
                </g>
              ))}
            </g>
          ) : (
            [0, 1, 2, 3].map((c) => (
              <g key={c} transform={`translate(${-c * 32} ${y - 11})`}>
                <path d={c === 0 ? "M0 0H22Q29 2 30 10H0Z" : "M0 0H30V10H0Z"} fill={LAND.near} />
                <path d="M0 7.6H30V9.2H0Z" fill={paint} />
                <path d="M4 2.6h4v3h-4zM11 2.6h4v3h-4zM18 2.6h4v3h-4z" {...glass} />
              </g>
            ))
          )}
        </g>
      </g>
    </>
  );
}

// A cable car over the valley, one car each way.
function CableCar({ w, h, paint, dark }: { w: number; h: number; paint: string; dark: boolean }) {
  const wide = isWide(w);
  const [x0, y0, x1, y1] = [w * 0.02, h * 0.53, w * (wide ? 0.47 : 0.6), h * 0.21];
  return (
    <>
      <path d={`M${x0} ${y0}L${x1} ${y1}M${x0} ${y0 + 5}L${x1} ${y1 + 5}`} stroke={LAND.near} strokeWidth="0.9" opacity="0.8" />
      {[[x0, y0], [x1, y1]].map(([x, y]) => (
        <path key={x} d={`M${x - 5} ${y + h * 0.13}L${x - 1.4} ${y - 4}H${x + 1.4}L${x + 5} ${y + h * 0.13}M${x - 8} ${y - 2}H${x + 8}`} fill="none" stroke={LAND.near} strokeWidth="2" />
      ))}
      {[0, 1].map((i) => (
        <g key={i} className="sky-lift" style={{ "--x0": `${x0}px`, "--y0": `${y0 + i * 5}px`, "--x1": `${x1}px`, "--y1": `${y1 + i * 5}px`, animationDelay: i ? "-43s" : "-9s" } as CSSProperties}>
          <g data-touch="cablecar" transform={wide ? undefined : "scale(0.8)"}>
            <path d="M0 0V8" stroke={METAL.roof} strokeWidth="1.2" />
            <path d="M-9 8H9L10 12V20Q10 22 8 22H-8Q-10 22-10 20V12Z" fill={i ? METAL.roof : paint} />
            <path d="M-8 11.4H-1V17H-8ZM1 11.4H8V17H1Z" fill={dark ? LIGHT.lamp : LIGHT.water} opacity={dark ? 0.95 : 0.7} />
          </g>
        </g>
      ))}
    </>
  );
}

const CAMEL = "M-13 0V-9Q-14-13-10-14Q-7-20-4-14Q-2-20 2-14L6-13Q9-14 9-20Q9-23 12-23L16-22V-20L12-19.4Q12.6-12 8-9V0H6V-7H-10.6V0Z";

function Caravan({ w, h, seed }: { w: number; h: number; seed: number }) {
  const k = isWide(w) ? 0.95 : 0.62;
  return (
    <Crossing w={w} x={w * (0.1 + (seed % 5) * 0.05)} y={h * 0.632} pace={5} room={110}>
      <g data-touch="caravan">
        {[0, 1, 2, 3].map((i) => (
          <g key={i} transform={`translate(${-i * 32 * k} 0) scale(${k})`}>
            <g className="sky-bob" style={{ animationDuration: "2.4s", animationDelay: `${-i * 0.6}s` }}>
              <path d={CAMEL} fill={LAND.near} />
              {i % 2 === 0 && <path d="M-9-14.6Q-4-21 1-14.6L-1-10H-8Z" fill={PAINT[i % PAINT.length]} />}
            </g>
          </g>
        ))}
      </g>
    </Crossing>
  );
}

const HULLS: Record<"boat" | "sailboat" | "ferry", (dark: boolean, paint: string) => React.ReactNode> = {
  boat: () => <path d="M-13 0H13L9 6H-9ZM-1 0V-15L9-2H-1Z" fill={LAND.near} />,
  sailboat: (dark, paint) => (
    <>
      <path d="M-14 0H15L10 6H-10Z" fill={dark ? METAL.roof : STAR.soft} />
      <path d="M0 0V-31" stroke={LAND.near} strokeWidth="1.2" />
      <path d="M1.2-30Q15-14 14-2H1.2Z" fill={STAR.soft} opacity={dark ? 0.62 : 0.95} />
      <path d="M-1-26Q-10-12-12-2H-1Z" fill={paint} opacity={dark ? 0.75 : 0.95} />
    </>
  ),
  ferry: (dark, paint) => (
    <>
      <path d="M-34 0H36L30 8H-29Z" fill={paint} />
      <path d="M-27 0V-8H25L28 0ZM-20-8V-15H15L18-8Z" fill={STAR.soft} opacity={dark ? 0.7 : 0.95} />
      <path d="M-13-15V-23H-6V-15Z" fill={FESTIVE[0]} />
      <path d={[-23, -16, -9, -2, 5, 12, 19].map((x) => `M${x}-5.8h3.6v3h-3.6Z`).join("") + [-16, -9, -2, 5].map((x) => `M${x}-13h3.6v3h-3.6Z`).join("")} fill={dark ? LIGHT.lamp : METAL.body} />
    </>
  ),
};

function Afloat({ kind, w, h, dark, paint }: { kind: keyof typeof HULLS; w: number; h: number; dark: boolean; paint: string }) {
  // Open water, short of the headland.
  const sea = shoreOf(w) - 20;
  const k = kind === "ferry" && !isWide(w) ? 0.66 : 1;
  return (
    <g transform={`translate(${sea * 0.5} ${h * 0.61})`}>
      {/* Out and back, turning at each end; the hull rocks on the swell. */}
      <g className="sky-sail" style={{ "--sail": `${Math.min(sea * 0.32, 190)}px` } as CSSProperties}>
        <g className="sky-turn">
          <path className="sky-shimmer" d="M-34 7H-17" stroke={LIGHT.water} strokeOpacity="0.5" strokeLinecap="round" />
          {dark && <path className="sky-shimmer" d="M-11 11h7M-10 15h5" stroke={LIGHT.lamp} strokeOpacity="0.6" strokeLinecap="round" />}
          <g data-touch="boat" transform={`scale(${k})`}>
            <g className="sky-rock">
              {dark && <circle className="sky-flicker" cx="-8" cy="-5" r="13" fill="url(#lamp-glow)" />}
              {HULLS[kind](dark, paint)}
              {dark && <circle cx="-8" cy="-4" r="1.9" fill={LIGHT.lamp} />}
            </g>
          </g>
        </g>
      </g>
    </g>
  );
}

// A whale comes up now and then, blows, and goes under.
function Whale({ w, h, seed }: { w: number; h: number; seed: number }) {
  const x = shoreOf(w) * (0.3 + (seed % 5) * 0.08);
  const y = h * 0.635;
  return (
    <>
      <clipPath id="over-water">
        <rect x={x - 70} y={y - 70} width="140" height="70" />
      </clipPath>
      <g clipPath="url(#over-water)">
        <g transform={`translate(${x} ${y}) scale(${isWide(w) ? 1 : 0.68})`}>
          <g className="sky-whale">
            <g data-touch="whale">
              <path d="M-30 12Q-32-13-8-14Q14-14 25-1Q30-3 30-12Q34-10 36-7Q40-11 44-11Q43-1 32 5Q24 12 10 13Z" fill={METAL.body} />
              <path d="M-30 9Q-20 5-9 7Q0 9 8 13H-28Z" fill={STAR.soft} opacity="0.55" />
              <circle cx="-19" cy="-1" r="1.3" fill={STAR.bright} />
              <path d="M-13-16Q-13-26-20-28M-13-16Q-13-27-6-29M-13-16V-30" fill="none" stroke={LIGHT.water} strokeWidth="1.6" strokeLinecap="round" opacity="0.85" />
            </g>
          </g>
        </g>
      </g>
      <g transform={`translate(${x} ${y})`}>
        <ellipse className="sky-splash" style={{ animationDuration: "4s" }} rx="34" ry="4" fill="none" stroke={LIGHT.water} opacity="0" />
      </g>
    </>
  );
}

export function Passing({ details, w, h, seed, dark }: { details: Detail[]; w: number; h: number; seed: number; dark: boolean }) {
  const paint = PAINT[Math.floor(seeded(hash(`passing:${seed}`))() * PAINT.length)];
  return details.map((what) => {
    switch (what) {
      case "train":
      case "steam":
        return <Train key={what} w={w} h={h} dark={dark} steam={what === "steam"} paint={paint} />;
      case "cablecar":
        return <CableCar key={what} w={w} h={h} paint={paint} dark={dark} />;
      case "caravan":
        return <Caravan key={what} w={w} h={h} seed={seed} />;
      case "boat":
      case "sailboat":
      case "ferry":
        return <Afloat key={what} kind={what} w={w} h={h} dark={dark} paint={paint} />;
      case "whale":
        return <Whale key={what} w={w} h={h} seed={seed} />;
    }
  });
}

export function Cactus({ x, y, size, lean }: { x: number; y: number; size: number; lean: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size * lean} ${size})`} fill="none" stroke={LAND.near} strokeLinecap="round" strokeLinejoin="round">
      <path d="M0 3V-27" strokeWidth="6" />
      <path d="M0-9H-9V-18M0-13H9V-23" strokeWidth="4.2" />
      <path d="M-1.4-1V-25M1.4-1V-25" stroke={STAR.line} strokeOpacity="0.16" strokeWidth="0.6" />
    </g>
  );
}

const DOG = "M-9 0V-6L-10-10L-13-12L-12-13L-8-11H3L5-15L6-17L8-15H12L11.6-12.6H8.6L7-8V0H5V-5H-6V0Z";

// An animal on the near land. A carabao has an egret on its back, which
// flies off at a tap.
export function Animal({ kind, x, y, size }: { kind: Critter; x: number; y: number; size: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      {kind === "carabao" && (
        <>
          <g data-touch="carabao">
            <path d="M-14-13Q-6-17 6-15Q11-17 14-14L20-11Q21-8 18-7.5L13-8Q11-6 9-5V1H6.6V-4H-7V1H-9.4V-4Q-13-5-14-13Z" fill={HIDE.carabao} />
            <path d="M13-14Q9-21 3-20M15-14Q18-20 23-19" fill="none" stroke={HIDE.horn} strokeWidth="1.5" strokeLinecap="round" />
            <path className="sky-tail" d="M-13.5-12Q-17-8-15.5-3" fill="none" stroke={HIDE.carabao} strokeWidth="1.1" strokeLinecap="round" />
            <circle cx="16" cy="-11.6" r="0.8" fill={STAR.bright} />
          </g>
          <g data-touch="egret">
            <path d="M-5-16v-3M-3.6-16v-3" stroke={LIGHT.lamp} strokeWidth="0.6" />
            <path d="M-9-18.6Q-4-23.5-2-21Q-.6-23-1.6-26Q-1.2-28 .4-27.2L4-25.8L.4-25.4Q1-21-2-18.6Q-5-17.6-9-18.6Z" fill={STAR.soft} />
            <path d="M.6-26.8L4-25.8L.6-25.6Z" fill={LIGHT.lampGlow} />
          </g>
        </>
      )}
      {kind === "sheep" &&
        [[0, 1], [24, 0.8], [-25, 0.7]].map(([dx, k], i) => (
          <g key={dx} transform={`translate(${dx} ${i}) scale(${i === 1 ? -k : k} ${k})`}>
            <g data-touch="sheep">
              <path d="M-6 0V-5M5 0V-5" stroke={METAL.body} strokeWidth="2" />
              <path d="M-9-5A4 4 0 0 1-8-11A4.6 4.6 0 0 1-1-14A4.6 4.6 0 0 1 7-11.6A4 4 0 0 1 8-5Q0-2-9-5Z" fill={HIDE.wool} opacity="0.9" />
              <path d="M7-13Q13-13 13-9Q12-7 8-8Z" fill={METAL.body} />
            </g>
          </g>
        ))}
      {kind === "deer" && (
        <g data-touch="deer">
          <path d="M-12-14Q-4-17 5-15L9-23L10-26H12L13-24L18-22L17-20.4L13-20L10-10V0H8.4V-8H-8.4L-9 0H-10.6V-9Q-13-11-12-14Z" fill={HIDE.deer} />
          <path d="M11-26Q8-31 10-36M9.4-31L5-34M12-26Q15-30 14-35M14-31L18-33" fill="none" stroke={HIDE.horn} strokeWidth="1.1" strokeLinecap="round" />
          <path className="sky-tail" d="M-12-13.6L-14.6-11" stroke={STAR.soft} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="13.4" cy="-23" r="0.7" fill={LAND.near} />
        </g>
      )}
      {kind === "camel" && (
        <g data-touch="camel">
          <path d={CAMEL} fill={HIDE.camel} />
          <path d="M-9-14.6Q-4-21 1-14.6L-1-9H-8Z" fill={PAINT[0]} />
          <circle cx="12.6" cy="-21.4" r="0.7" fill={LAND.near} />
        </g>
      )}
      {kind === "cat" && (
        <g data-touch="cat">
          <path d="M-6 0Q-8-9-2-13V-19L0-17H4L6-19V-13Q5-10 5-8L6 0Z" fill={HIDE.cat} />
          <path className="sky-tail" d="M-6-1Q-12-1-11-9" fill="none" stroke={HIDE.cat} strokeWidth="1.9" strokeLinecap="round" />
          <path d="M.6-15.4h.1M3.6-15.4h.1" stroke={LIGHT.firefly} strokeWidth="1.3" strokeLinecap="round" />
        </g>
      )}
      {kind === "dog" && (
        <g data-touch="dog">
          <path d={DOG} fill={HIDE.dog} />
          <path className="sky-tail" d="M-9-9Q-13-12-12-16" fill="none" stroke={HIDE.dog} strokeWidth="1.8" strokeLinecap="round" />
          <circle cx="8.4" cy="-13.8" r="0.7" fill={LAND.near} />
        </g>
      )}
    </g>
  );
}
