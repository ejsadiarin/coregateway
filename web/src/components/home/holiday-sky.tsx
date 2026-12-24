import { type MouseEvent, useEffect, useRef, useState } from "react";
import { useReducedMotion } from "motion/react";
import type { Effect } from "@/lib/holiday";
import { FESTIVE, SNOW, STAR } from "@/lib/sky-colors";

// HolidaySky is what a holiday adds to Home's sky (coregateway#246): snow to
// stir and lights to tap, or fireworks to launch. It is drawn on a canvas
// over the scene and under the words. Nothing moves with reduced motion, off
// screen, in a hidden tab or behind a sheet.

const TAU = Math.PI * 2;
const between = (a: number, b: number) => a + Math.random() * (b - a);

interface Pointer { x: number; y: number; vx: number; vy: number }

// A drawing takes the sky's size, moves by dt seconds, and draws itself.
interface Drawing {
  frame(ctx: CanvasRenderingContext2D, w: number, h: number, dt: number): void;
  stir?(p: Pointer): void;
  launch?(x: number, y: number): void;
}

function snow(): Drawing {
  interface Flake { x: number; y: number; r: number; fall: number; sway: number; phase: number; vx: number; vy: number }
  let flakes: Flake[] = [];
  let time = 0;
  const flake = (w: number, h: number): Flake => {
    const r = between(0.9, 2.7);
    return { x: Math.random() * w, y: Math.random() * h, r, fall: 9 + r * 11, sway: between(5, 14), phase: Math.random() * TAU, vx: 0, vy: 0 };
  };
  return {
    // Flakes near the pointer are carried along with it, and pushed aside a
    // little, then settle back into their own fall.
    stir({ x, y, vx, vy }) {
      const reach = 95;
      for (const f of flakes) {
        const dx = f.x - x;
        const dy = f.y - y;
        const away = Math.hypot(dx, dy);
        if (away > reach) continue;
        const pull = (1 - away / reach) ** 2;
        f.vx += (vx * 0.35 + (dx / (away || 1)) * 90) * pull;
        f.vy += (vy * 0.35 + (dy / (away || 1)) * 90) * pull;
      }
    },
    frame(ctx, w, h, dt) {
      time += dt;
      const count = Math.round(Math.min(170, Math.max(55, w / 6)));
      while (flakes.length < count) flakes.push(flake(w, h));
      if (flakes.length > count) flakes = flakes.slice(0, count);
      const calm = Math.exp(-1.7 * dt);
      ctx.fillStyle = SNOW;
      for (const f of flakes) {
        f.vx *= calm;
        f.vy *= calm;
        f.x += (f.vx + Math.sin(time * 0.8 + f.phase) * f.sway) * dt;
        f.y += (f.vy + f.fall) * dt;
        if (f.y > h + 4) {
          f.y = -4;
          f.x = Math.random() * w;
          f.vx = f.vy = 0;
        } else if (f.y < -30) f.y = -30;
        if (f.x < -5) f.x = w + 4;
        else if (f.x > w + 5) f.x = -4;
        // Fainter over the land, where the words are.
        ctx.globalAlpha = f.y > h * 0.62 ? 0.28 : 0.55 + f.r * 0.14;
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, TAU);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    },
  };
}

function fireworks(): Drawing {
  interface Rocket { x: number; y: number; from: number; to: number; t: number; colour: string }
  interface Spark { x: number; y: number; vx: number; vy: number; life: number; lasts: number; colour: string }
  const rockets: Rocket[] = [];
  let sparks: Spark[] = [];
  let next = 0.6;
  const launch = (x: number, to: number) => {
    if (rockets.length < 8) rockets.push({ x, y: Infinity, from: 0, to, t: 0, colour: FESTIVE[Math.floor(Math.random() * FESTIVE.length)] });
  };
  const burst = (r: Rocket) => {
    const count = 46;
    const speed = between(70, 105);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * TAU + between(-0.06, 0.06);
      const v = speed * (i % 3 === 0 ? 0.55 : between(0.88, 1.05));
      sparks.push({ x: r.x, y: r.to, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, life: 0, lasts: between(1.1, 1.8), colour: i % 3 === 0 ? STAR.bright : r.colour });
    }
  };
  return {
    launch,
    frame(ctx, w, h, dt) {
      next -= dt;
      if (next <= 0) {
        launch(between(w * 0.12, w * 0.88), between(h * 0.14, h * 0.36));
        next = between(2.6, 5);
      }
      ctx.lineCap = "round";
      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i];
        if (r.y === Infinity) r.from = h * 0.66;
        r.t = Math.min(1, r.t + dt / 0.75);
        r.y = r.from + (r.to - r.from) * (1 - (1 - r.t) ** 2);
        ctx.globalAlpha = 0.85;
        ctx.strokeStyle = STAR.glow;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(r.x, r.y);
        ctx.lineTo(r.x, r.y + 14 * (1 - r.t) + 3);
        ctx.stroke();
        if (r.t === 1) {
          burst(r);
          rockets.splice(i, 1);
        }
      }
      const drag = Math.exp(-1.5 * dt);
      sparks = sparks.filter((s) => (s.life += dt) < s.lasts);
      for (const s of sparks) {
        s.vx *= drag;
        s.vy = s.vy * drag + 34 * dt;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
        ctx.globalAlpha = (1 - s.life / s.lasts) ** 0.8 * (s.y > h * 0.62 ? 0.35 : 1);
        ctx.strokeStyle = s.colour;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x - s.vx * 0.07, s.y - s.vy * 0.07);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    },
  };
}

export function HolidaySky({ effect }: { effect: Effect }) {
  const still = useReducedMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<Drawing>(null);

  useEffect(() => {
    const el = canvas.current;
    const sky = el?.parentElement;
    const ctx = el?.getContext("2d");
    if (still || !el || !sky || !ctx) return;
    const d = (drawing.current = effect === "snow" ? snow() : fireworks());

    let w = 0;
    let h = 0;
    const measure = () => {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      w = sky.clientWidth;
      h = sky.clientHeight;
      el.width = Math.round(w * scale);
      el.height = Math.round(h * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
    };
    measure();
    const sized = new ResizeObserver(measure);
    sized.observe(sky);

    let frame = 0;
    let last = 0;
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      // Behind a sheet, its opening needs the frames.
      if (document.body.hasAttribute("data-scroll-locked")) return;
      ctx.clearRect(0, 0, w, h);
      d.frame(ctx, w, h, dt);
    };
    // A hidden tab gets no frames by itself; off screen it stops here.
    const seen = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (!entry.isIntersecting) return;
      last = performance.now();
      frame = requestAnimationFrame(draw);
    });
    seen.observe(sky);

    // The pointer is read on the whole sky, so its buttons still work.
    let from: { x: number; y: number; t: number } | null = null;
    const place = (e: PointerEvent) => {
      const box = sky.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top, t: e.timeStamp };
    };
    const moved = (e: PointerEvent) => {
      const at = place(e);
      if (from) {
        const dt = Math.max(8, at.t - from.t) / 1000;
        const fastest = (v: number) => Math.max(-900, Math.min(900, v));
        d.stir?.({ x: at.x, y: at.y, vx: fastest((at.x - from.x) / dt), vy: fastest((at.y - from.y) / dt) });
      }
      from = at;
    };
    const pressed = (e: PointerEvent) => {
      from = place(e);
      d.stir?.({ x: from.x, y: from.y, vx: 0, vy: 0 });
    };
    const left = () => (from = null);
    // Stirring with the mouse held down ends on the sky's button: that is
    // not a tap on it.
    let down = { x: 0, y: 0 };
    const held = (e: PointerEvent) => (down = { x: e.clientX, y: e.clientY });
    const clicked = (e: globalThis.MouseEvent) => {
      if (e.detail > 0 && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) e.stopPropagation();
    };
    const on = new AbortController();
    const passive = { passive: true, signal: on.signal };
    sky.addEventListener("pointermove", moved, passive);
    sky.addEventListener("pointerdown", pressed, passive);
    sky.addEventListener("pointerdown", held, passive);
    sky.addEventListener("pointerleave", left, passive);
    sky.addEventListener("pointercancel", left, passive);
    sky.addEventListener("click", clicked, { capture: true, signal: on.signal });
    return () => {
      on.abort();
      seen.disconnect();
      sized.disconnect();
      cancelAnimationFrame(frame);
      drawing.current = null;
    };
  }, [effect, still]);

  const launch = (e: MouseEvent<HTMLButtonElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    // From the keyboard there is no place: anywhere will do.
    const x = e.detail > 0 ? e.clientX - box.left : between(0.15, 0.85) * box.width;
    const y = e.detail > 0 ? e.clientY - box.top : between(0.3, 0.7) * box.height;
    drawing.current?.launch?.(x, Math.max(24, y));
  };

  return (
    <>
      <canvas ref={canvas} data-testid="holiday-sky" data-effect={effect} className="pointer-events-none absolute inset-0 size-full" aria-hidden />
      {effect === "snow" && <Lights />}
      {effect === "fireworks" && !still && (
        <button
          type="button"
          aria-label="Launch a firework"
          onClick={launch}
          className="absolute inset-x-0 top-0 z-10 h-[46%] cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
        />
      )}
    </>
  );
}

const GAP = 40;
const SWAG = 4;

// Lights is a string of bulbs across the top of the sky. A tap moves every
// colour one bulb along, in a wave from where it was tapped.
function Lights() {
  const box = useRef<HTMLButtonElement>(null);
  const [w, setW] = useState(390);
  const [wave, setWave] = useState({ from: 0, taps: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setW(el.clientWidth || 390));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const count = Math.ceil(w / GAP);
  const gap = w / count;
  // The wire hangs in swags of a few bulbs each.
  const hang = (i: number) => 5 + Math.sin((((i % SWAG) + SWAG) % SWAG / SWAG) * Math.PI) * 13;
  let wire = `M0 ${hang(0)}`;
  for (let i = 0.25; i <= count; i += 0.25) wire += `L${(i * gap).toFixed(1)} ${hang(i).toFixed(1)}`;
  return (
    <button
      ref={box}
      type="button"
      aria-label="Christmas lights"
      onClick={(e) => {
        const x = e.detail > 0 ? e.clientX - e.currentTarget.getBoundingClientRect().left : w / 2;
        setWave((was) => ({ from: Math.floor(x / gap), taps: was.taps + 1 }));
      }}
      className="absolute inset-x-0 top-0 z-10 h-12 cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <svg width={w} height="48" className="block overflow-visible" aria-hidden>
        <path d={wire} fill="none" stroke={STAR.line} strokeOpacity="0.45" strokeWidth="1" />
        {Array.from({ length: count }, (_, i) => {
          const at = i + 0.5;
          const colour = FESTIVE[(i + wave.taps) % FESTIVE.length];
          return (
            <g key={i} transform={`translate(${at * gap} ${hang(at)})`}>
              <rect x="-2" y="-1" width="4" height="4" rx="1" fill={STAR.line} opacity="0.7" />
              {/* A new key a tap, so the wave runs again. */}
              <g key={wave.taps} className={wave.taps > 0 ? "sky-bulb-lit" : undefined} style={{ animationDelay: `${Math.abs(i - wave.from) * 45}ms` }}>
                <g className="sky-bulb" style={{ animationDelay: `${-((i * 1.7) % 4.2)}s` }}>
                  <circle cy="8" r="11" fill={colour} opacity="0.22" />
                  <path d="M-3 3.5h6c2.6 3.4 1.2 9.5-3 11.5c-4.2-2-5.6-8.1-3-11.5Z" fill={colour} />
                </g>
              </g>
            </g>
          );
        })}
      </svg>
    </button>
  );
}
