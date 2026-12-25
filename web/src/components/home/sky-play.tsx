import { type MouseEvent, useEffect, useRef } from "react";
import { useReducedMotion } from "motion/react";
import { type Setting, SkyEffects } from "./sky-effects";

// SkyPlay makes Home's sky answer a tap (coregateway#248). What is drawn
// there is found by its data-touch: a house or the cake is handed to
// onTouch, and the rest moves by itself. Anywhere else, the sky or the
// ground gives something of its own (sky-effects.ts). Frames are drawn only
// while something moves, and none off screen, in a hidden tab or behind the
// Status window; behind a sheet the sky goes on. With reduced motion only the houses and the cake answer.

// How far from a drawn thing a tap still means it: they are small.
const NEAR = 9;

const MOVES: Record<string, [Keyframe[], KeyframeAnimationOptions]> = {
  // Gone in a puff, and back when the sky has forgotten.
  cloud: [
    [
      { opacity: 1, transform: "scale(1)" },
      { opacity: 0, transform: "scale(1.35)", offset: 0.02 },
      { opacity: 0, transform: "scale(0.8)", offset: 0.8 },
      { opacity: 1, transform: "scale(1)" },
    ],
    { duration: 18_000 },
  ],
  sun: [[{ transform: "scale(1)" }, { transform: "scale(1.22)", offset: 0.25 }, { transform: "scale(0.97)", offset: 0.6 }, { transform: "scale(1)" }], { duration: 800, easing: "ease-out" }],
  moon: [[{ transform: "rotate(0)" }, { transform: "rotate(-16deg) scale(1.08)" }, { transform: "rotate(9deg)" }, { transform: "rotate(0)" }], { duration: 1300, easing: "ease-in-out" }],
  // Loops the loop.
  kite: [[{ transform: "rotate(0)" }, { transform: "rotate(-360deg)" }], { duration: 1500, easing: "cubic-bezier(0.45, 0, 0.3, 1)" }],
  plane: [[{ transform: "rotate(0)" }, { transform: "rotate(360deg)" }], { duration: 1700, easing: "cubic-bezier(0.4, 0, 0.4, 1)" }],
  // Startled off, and back later.
  birds: [
    [
      { opacity: 1, transform: "translate(0, 0)" },
      { opacity: 0, transform: "translate(90px, -90px) scale(0.6)", offset: 0.12 },
      { opacity: 0, transform: "translate(-60px, -30px) scale(0.8)", offset: 0.75 },
      { opacity: 1, transform: "translate(0, 0)" },
    ],
    { duration: 11_000 },
  ],
  boat: [
    [{ transform: "rotate(0)" }, { transform: "rotate(-13deg)" }, { transform: "rotate(11deg)" }, { transform: "rotate(-6deg)" }, { transform: "rotate(0)" }],
    { duration: 1900, easing: "ease-in-out" },
  ],
  // Hops over a bump.
  jeepney: [[{ transform: "translateY(0)" }, { transform: "translateY(-9px) rotate(5deg)" }, { transform: "translateY(0) rotate(-2deg)" }, { transform: "translateY(-3px)" }, { transform: "translateY(0)" }], { duration: 620, easing: "ease-out" }],
  train: [[{ transform: "translateY(0)" }, { transform: "translateY(-3px)" }, { transform: "translateY(0)" }, { transform: "translateY(-2px)" }, { transform: "translateY(0)" }], { duration: 520 }],
};

// touched is the drawn thing at a place on the screen, the nearest if a few
// are close.
function touched(sky: Element, x: number, y: number): SVGElement | null {
  let best: SVGElement | null = null;
  let least = NEAR;
  for (const el of sky.querySelectorAll<SVGElement>("[data-touch]")) {
    // A cloud that has poofed isn't there, nor a jeepney that has driven off.
    if (el.checkVisibility?.({ checkOpacity: true }) === false || Number(getComputedStyle(el).opacity) < 0.3) continue;
    const r = el.getBoundingClientRect();
    const away = Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    if (away <= least) {
      best = el;
      least = away;
    }
  }
  return best;
}

export function SkyPlay({ setting, onTouch }: { setting: Setting; onTouch: (what: "house" | "cake", index: number) => void }) {
  const still = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const effects = useRef<SkyEffects>(null);
  const wake = useRef<() => void>(null);
  const { effect, time, dark, sky: weather, land, year, opening, ground } = setting;

  useEffect(() => {
    const el = canvas.current;
    const sky = el?.parentElement;
    const ctx = el?.getContext("2d");
    if (still || !el || !sky || !ctx) return;
    const fx = (effects.current = new SkyEffects({ effect, time, dark, sky: weather, land, year, opening, ground }));

    const measure = () => {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      el.width = Math.round(sky.clientWidth * scale);
      el.height = Math.round(sky.clientHeight * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      fx.resize(sky.clientWidth, sky.clientHeight);
    };
    measure();
    const sized = new ResizeObserver(measure);
    sized.observe(sky);

    let frame = 0;
    let last = 0;
    let onScreen = false;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
      last = now;
      // Behind the Status window, its opening needs the frames (app.css).
      if (document.querySelector('.status-window[data-state="open"]')) return;
      fx.frame(ctx, dt);
      if (fx.idle) {
        cancelAnimationFrame(frame);
        frame = 0;
      }
    };
    const start = () => {
      if (frame || !onScreen || fx.idle) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    };
    wake.current = start;
    const seen = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      if (onScreen) return start();
      cancelAnimationFrame(frame);
      frame = 0;
    });
    seen.observe(sky);

    let from: { x: number; y: number; t: number } | null = null;
    const place = (e: PointerEvent) => {
      const box = sky.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top, t: e.timeStamp };
    };
    const moved = (e: PointerEvent) => {
      const at = place(e);
      if (from) {
        const dt = Math.max(8, at.t - from.t) / 1000;
        const speed = (v: number) => Math.max(-900, Math.min(900, v / dt));
        fx.stir(at.x, at.y, speed(at.x - from.x), speed(at.y - from.y));
      }
      from = at;
    };
    const pressed = (e: PointerEvent) => (from = place(e));
    const left = () => (from = null);
    const on = new AbortController();
    const passive = { passive: true, signal: on.signal };
    sky.addEventListener("pointermove", moved, passive);
    sky.addEventListener("pointerdown", pressed, passive);
    sky.addEventListener("pointerleave", left, passive);
    sky.addEventListener("pointercancel", left, passive);
    return () => {
      on.abort();
      seen.disconnect();
      sized.disconnect();
      cancelAnimationFrame(frame);
      effects.current = wake.current = null;
    };
  }, [still, effect, time, dark, weather, land, year, opening, ground]);

  const down = useRef({ x: 0, y: 0 });
  const tapped = (e: MouseEvent<HTMLButtonElement>) => {
    const el = canvas.current!;
    const sky = el.parentElement!;
    const box = sky.getBoundingClientRect();
    const byHand = e.detail > 0;
    // A stir with the mouse held down is not a tap.
    if (byHand && Math.hypot(e.clientX - down.current.x, e.clientY - down.current.y) > 12) return;
    const fx = effects.current;
    // From the keyboard there is no place: a house with reduced motion, or
    // anywhere up in the sky.
    if (!byHand && !fx) return onTouch("house", Math.floor(Math.random() * sky.querySelectorAll('[data-touch="house"]').length));
    const x = byHand ? e.clientX - box.left : (0.15 + Math.random() * 0.7) * box.width;
    const y = byHand ? e.clientY - box.top : (0.18 + Math.random() * 0.22) * box.height;

    const thing = byHand ? touched(sky, e.clientX, e.clientY) : null;
    const what = thing?.dataset.touch;
    let did = what;
    if (what === "house" || what === "cake") {
      onTouch(what, Number(thing!.dataset.index ?? 0));
    }
    if (fx) {
      if (what === "cake") {
        fx.steam(x, y - 14);
        fx.confetti(x, y - 10, 60);
      } else if (thing && what && what !== "house") {
        const r = thing.getBoundingClientRect();
        const [cx, cy] = [r.left + r.width / 2 - box.left, r.top + r.height / 2 - box.top];
        if (thing.getAnimations().length === 0) {
          const [keyframes, options] = MOVES[what];
          thing.animate(keyframes, options);
          if (what === "cloud") fx.poof(cx, cy, r.width);
          if (what === "sun" || what === "moon") fx.shine(cx, cy, what === "sun");
          if (what === "boat") [-16, 14].forEach((dx, i) => fx.ripple(cx + dx, cy + 12, i * 0.3));
          if (what === "train") fx.steam(r.right - box.left - 8, r.top - box.top - 2);
        }
        // On a holiday the sky gives its own as well.
        if (effect) did = `${what} ${fx.tap(x, y)}`;
      } else if (!what) did = fx.tap(x, y);
      wake.current?.();
    }
    if (did) el.dataset.did = did;
  };

  return (
    <>
      <canvas ref={canvas} data-testid="sky-play" data-effect={effect} className="pointer-events-none absolute inset-0 size-full" aria-hidden />
      <button
        type="button"
        aria-label="Play with the sky"
        onPointerDown={(e) => (down.current = { x: e.clientX, y: e.clientY })}
        onClick={tapped}
        className="absolute inset-0 touch-pan-y cursor-pointer select-none outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
      />
    </>
  );
}
