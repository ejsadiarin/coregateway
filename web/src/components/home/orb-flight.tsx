import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import type { Cover } from "@/lib/eclipse";
import { LIGHT, moonColour } from "@/lib/sky-colors";
import { BigMoon } from "./moon-phase";

// Tapping the sun or moon in Home's sky opens Today's sky, and the sun or
// moon itself flies there: from where it hung to where the sheet draws it.

export interface Orb {
  what: "sun" | "moon";
  // Where it hung, on the screen.
  from: { x: number; y: number; size: number };
}

const LASTS = 760;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

const middleOf = (el: Element) => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, size: r.width };
};

// OrbFlight follows its landing place frame by frame, because the sheet is
// still sliding in while it flies. The place is marked data-orb in the
// sheet; its drawing waits, unseen, until the flight lands on it.
export function OrbFlight({ orb, moon, onLanded }: { orb: Orb; moon: { phase: number; facing?: number; red: number; shade?: Cover | null }; onLanded: () => void }) {
  const flyer = useRef<HTMLDivElement>(null);
  const landed = useRef(onLanded);
  useEffect(() => {
    landed.current = onLanded;
  });
  const { what, from } = orb;
  const { red } = moon;
  useEffect(() => {
    let frame = 0;
    let began = 0;
    let place: SVGElement | null = null;
    const step = (now: number) => {
      began ||= now;
      const t = Math.min(1, (now - began) / LASTS);
      place ??= document.querySelector<SVGElement>(`[role="dialog"] [data-orb="${what}"]`);
      const el = flyer.current;
      if (el && place) {
        el.style.color = what === "moon" ? moonColour(red, "var(--sky-light)") : "var(--primary)";
        place.style.opacity = "0";
        const to = middleOf(place);
        const k = ease(t);
        const at = (a: number, b: number) => a + (b - a) * k;
        // It rises a little on the way, as a thing thrown does.
        const lift = Math.sin(Math.PI * k) * 26;
        el.style.transform = `translate(${at(from.x, to.x)}px, ${at(from.y, to.y) - lift}px) scale(${at(from.size, to.size) / 56})`;
      }
      if (t < 1) frame = requestAnimationFrame(step);
      else landed.current();
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      if (place) place.style.opacity = "";
    };
  }, [what, from, red]);

  return createPortal(
    <div
      ref={flyer}
      data-testid="orb-flight"
      // Its colour turns into the sheet's own on the way.
      className="today-sky pointer-events-none fixed top-0 left-0 z-60 size-0 transition-[color] duration-700 ease-in"
      style={{ color: what === "moon" ? moonColour(red, LIGHT.moon) : LIGHT.sun, transform: `translate(${from.x}px, ${from.y}px) scale(${from.size / 56})` }}
      aria-hidden
    >
      <svg viewBox="-28 -28 56 56" className="absolute -top-7 -left-7 size-14 overflow-visible">
        {what === "moon" ? <BigMoon phase={moon.phase} facing={moon.facing} colour="currentColor" shade={moon.shade} /> : <circle r="28" fill="currentColor" />}
      </svg>
    </div>,
    document.body,
  );
}
