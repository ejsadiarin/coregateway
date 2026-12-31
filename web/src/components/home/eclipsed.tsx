import { useId } from "react";
import { Eclipse, Sparkles } from "lucide-react";
import type { Cover } from "@/lib/eclipse";
import { ECLIPSE } from "@/lib/sky-colors";

// An eclipse as it looks from the city (coregateway#302): the moon over the
// sun, or the earth's shadow over the moon, from Cover's discs.

// EclipsedSun is the sun, radius r, with the moon's bite out of it; wholly
// covered it is a dark disc in its corona.
export function EclipsedSun({ cover, r, colour }: { cover: Cover | null; r: number; colour: string }) {
  const id = useId();
  if (!cover) return <circle data-touch="sun" r={r} fill={colour} />;
  if (cover.amount > 0.9999 && !cover.ring)
    return (
      <>
        <radialGradient id={id}>
          <stop offset="0.45" stopColor={ECLIPSE.corona} stopOpacity="0.95" />
          <stop offset="0.6" stopColor={ECLIPSE.corona} stopOpacity="0.3" />
          <stop offset="1" stopColor={ECLIPSE.corona} stopOpacity="0" />
        </radialGradient>
        <circle r={r * 2.1} fill={`url(#${id})`} />
        <circle data-touch="sun" data-eclipse="total" r={r} fill={ECLIPSE.disc} />
      </>
    );
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={-r} y={-r} width={r * 2} height={r * 2}>
        <circle r={r} fill="#fff" />
        <circle cx={cover.x * r} cy={cover.y * r} r={cover.r * r} fill="#000" />
      </mask>
      <circle data-touch="sun" data-eclipse={cover.ring ? "ring" : "partial"} r={r} fill={colour} mask={`url(#${id})`} />
    </>
  );
}

// Umbra is the earth's shadow on a moon of radius r, to draw over it. The
// shadow is far wider than the moon, so it is the mask, not the shape: the
// moon's own box is what a tap and the flight to Today's sky measure.
export function Umbra({ cover, r }: { cover: Cover; r: number }) {
  const id = useId();
  return (
    <>
      <mask id={id} maskUnits="userSpaceOnUse" x={-r} y={-r} width={r * 2} height={r * 2}>
        <circle cx={cover.x * r} cy={cover.y * r} r={cover.r * r} fill="#fff" />
      </mask>
      <circle data-eclipse={cover.amount > 0.9999 ? "total" : "partial"} r={r} fill={ECLIPSE.copper} opacity="0.95" mask={`url(#${id})`} />
    </>
  );
}

// SkyNote says what is in the sky, an eclipse or a meteor shower, in a small
// pill at the top of Home's; taps go through it to the sky.
export function SkyNote({ of, text }: { of: "eclipse" | "meteor"; text: string }) {
  const Icon = of === "eclipse" ? Eclipse : Sparkles;
  return (
    <p
      data-testid={`${of}-note`}
      className="sky-fade-in pointer-events-none absolute top-3 left-3 flex max-w-[calc(100%-1.5rem)] items-center gap-1.5 rounded-full px-2.5 py-1 text-xs md:left-5"
      style={{ background: "color-mix(in srgb, var(--land) 72%, transparent)" }}
    >
      <Icon className="size-3.5 shrink-0 opacity-80" strokeWidth={1.75} aria-hidden />
      {text}
    </p>
  );
}
