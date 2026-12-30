import { type CSSProperties, type ReactNode, useMemo } from "react";
import { hash, seeded } from "@/lib/daily";
import type { Vehicle } from "@/lib/sky";
import { FESTIVE, METAL, LAND, LIGHT, PAINT, STAR, TAXI } from "@/lib/sky-colors";
import { isWide } from "./sky-land";
import { roadOf, shoreOf } from "./village-land";

// What goes by on a village's road in Home's sky. Each is drawn driving left, its
// wheels on y = 2, and answers a tap (sky-play.tsx).

const Wheels = ({ at, r = 4 }: { at: number[]; r?: number }) =>
  at.map((x) => (
    <g key={x}>
      <circle cx={x} cy={2 - r} r={r} fill={LAND.far} />
      <circle cx={x} cy={2 - r} r={r * 0.38} fill={METAL.roof} />
    </g>
  ));

function Beam({ x, y = -6 }: { x: number; y?: number }) {
  return <path d={`M${x} ${y - 2}L${x - 62} ${y - 9}V${y + 9}L${x} ${y + 2}Z`} fill="url(#headlight)" />;
}

function Rider({ x, y, colour }: { x: number; y: number; colour: string }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path d="M1.5 0Q3-6-.5-9.5L-5-6" fill="none" stroke={colour} strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="-1.6" cy="-12.6" r="2.4" fill={STAR.soft} />
    </g>
  );
}

function drawn(kind: Vehicle, paint: string, lights: boolean): ReactNode {
  const glass = { fill: lights ? LIGHT.lamp : LIGHT.water, opacity: lights ? 0.9 : 0.65 };
  const ends = (front: number, back: number, y = -6) => (
    <>
      <circle cx={front} cy={y} r="1.5" fill={LIGHT.lamp} />
      <circle cx={back} cy={y} r="1.3" fill={FESTIVE[0]} />
    </>
  );
  switch (kind) {
    case "jeepney":
      return (
        <>
          {lights && <Beam x={-22} />}
          <path d="M-23-3V-9Q-22-11-13-11.5L-9-19H25V-3Z" fill={METAL.body} />
          <path d="M-11-20.5H27V-18.5H-11Z" fill={METAL.roof} />
          <path d="M-21-8.4H25V-5.6H-21Z" fill={paint} />
          <path d="M-10-12L-7.4-17H-3V-12ZM0-17H6V-12H0ZM8.5-17H14.5V-12H8.5ZM17-17H23V-12H17Z" {...glass} />
          {ends(-22, 25, -7)}
          <Wheels at={[-13, 16]} />
        </>
      );
    case "car":
    case "taxi":
      return (
        <>
          {lights && <Beam x={-18} />}
          <path d="M-19-2V-7Q-18-9-10-9.5L-5-15Q-4-16-2-16H7Q9-16 10-15L14-9.5Q19-9 19-7V-2Z" fill={kind === "taxi" ? TAXI : paint} />
          <path d="M-7.5-9.6L-3.6-14H1.4V-9.6ZM3.4-14H7.4L11-9.6H3.4Z" {...glass} />
          {kind === "taxi" && <path d="M-1-18.6H5V-16H-1Z" fill={lights ? LIGHT.lamp : STAR.soft} />}
          {ends(-18.4, 18.4)}
          <Wheels at={[-11, 11]} r={3.6} />
        </>
      );
    case "bus":
      return (
        <>
          {lights && <Beam x={-32} />}
          <path d="M-33-2V-20Q-33-23-30-23H31Q33-23 33-21V-2Z" fill={paint} />
          <path d="M-33-9H33V-6.4H-33Z" fill={STAR.soft} opacity="0.55" />
          <path d={`M-31-19H-26V-10H-31Z${[0, 1, 2, 3, 4].map((i) => `M${-22 + i * 10.6}-19h8v7h-8Z`).join("")}`} {...glass} />
          {ends(-32.4, 32.4, -5)}
          <Wheels at={[-20, 20]} r={4.4} />
        </>
      );
    case "van":
      return (
        <>
          {lights && <Beam x={-20} />}
          <path d="M-21-2V-8L-17-10L-12-19H20Q21-19 21-17V-2Z" fill={paint} />
          <path d="M-14.6-10.6L-11-17H-5V-10.6ZM-2-17H7V-11H-2ZM10-17H18V-11H10Z" {...glass} />
          {ends(-20.4, 20.6)}
          <Wheels at={[-12, 13]} />
        </>
      );
    case "truck":
      return (
        <>
          {lights && <Beam x={-28} />}
          <path d="M-29-2V-10L-25-17H-15V-2Z" fill={paint} />
          <path d="M-26-10.6L-23.4-15H-18V-10.6Z" {...glass} />
          <path d="M-13-24H29V-3H-13Z" fill={STAR.soft} opacity="0.8" />
          <path d="M-13-16H29V-12H-13Z" fill={paint} />
          <path d="M-15-4H29V-2H-15Z" fill={LAND.far} />
          {ends(-28.4, 29)}
          <Wheels at={[-21, 11, 21]} r={4.2} />
        </>
      );
    case "tricycle":
      return (
        <>
          {lights && <Beam x={-15} y={-9} />}
          <path d="M-13-3L-8-10H1L5-3M-8-10L-10-14" fill="none" stroke={METAL.roof} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          <Rider x={0} y={-9} colour={STAR.line} />
          {/* The sidecar. */}
          <path d="M3-3V-9Q4-10 6-10V-18H20V-3Z" fill={paint} />
          <path d="M1-20H22V-17.6H1Z" fill={METAL.roof} />
          <path d="M8.4-16H17.4V-10.6H8.4Z" {...glass} />
          {ends(-13.4, 20, -8)}
          <Wheels at={[-13, 5, 16]} r={3.6} />
        </>
      );
    case "motorbike":
      return (
        <>
          {lights && <Beam x={-13} y={-9} />}
          <path d="M-11-3L-6-10H4L10-3M-6-10L-8.6-14H-6" fill="none" stroke={paint} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <Rider x={2} y={-10} colour={STAR.line} />
          {ends(-10.6, 10, -9)}
          <Wheels at={[-11, 10]} r={3.8} />
        </>
      );
    case "bicycle":
      return (
        <>
          <g fill="none" stroke={STAR.line} strokeWidth="1">
            <circle cx="-8.4" cy="-3" r="5" />
            <circle cx="8.4" cy="-3" r="5" />
          </g>
          <path d="M-8.4-3L-5-11H4L0-3H8.4L4-11M-5-11L0-3M-5-11L-6-14H-8" fill="none" stroke={paint} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
          <Rider x={3} y={-11.6} colour={paint} />
          {lights && <circle className="sky-flicker" cx="-8" cy="-12" r="7" fill="url(#lamp-glow)" />}
        </>
      );
  }
}

export function Traffic({ traffic, seed, w, h, lights }: { traffic: Vehicle[]; seed: number; w: number; h: number; lights: boolean }) {
  const wide = isWide(w);
  const from = shoreOf(w) + 24;
  const way = w + 70 - (from + (wide ? 60 : 30));
  const road = roadOf(w, h);
  const seconds = Math.max(18, way / 22);
  // A phone's road is short: two at a time are enough.
  const going = traffic.slice(0, wide ? 3 : 2);
  const paints = useMemo(() => {
    const random = seeded(hash(`paint:${seed}`));
    return traffic.map((_, i) => PAINT[(Math.floor(random() * PAINT.length) + i) % PAINT.length]);
  }, [traffic, seed]);
  return going.map((kind, i) => {
    // The last one comes the other way, in the far lane.
    const back = i === going.length - 1;
    return (
      <g
        key={kind}
        className="sky-drive"
        style={
          {
            "--from": `${w + 70}px`,
            "--to": `${w + 70 - way}px`,
            animationDuration: `${seconds}s`,
            // The first is already on its way.
            animationDelay: `${(-seconds * (i + 0.42)) / going.length}s`,
            animationDirection: back ? "reverse" : undefined,
          } as CSSProperties
        }
      >
        <g transform={`translate(0 ${road + (wide ? 7 : 5) - (back ? 2.5 : 0)}) scale(${(wide ? 1 : 0.62) * (back ? -1 : 1)} ${wide ? 1 : 0.62})`}>
          <g data-touch={kind} data-vehicle>
            {drawn(kind, paints[i], lights)}
          </g>
        </g>
      </g>
    );
  }).reverse();
}
