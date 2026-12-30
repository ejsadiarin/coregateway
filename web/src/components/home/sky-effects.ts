import type { Effect } from "@/lib/holiday";
import { type Land, type Sky, type TimeOfDay, hasWater } from "@/lib/sky";
import { FESTIVE, HEARTS, LAVA, LEAVES, LIGHT, NEAR, SNOW, SPOOKY, STAR } from "@/lib/sky-colors";

// What moves over Home's sky (coregateway#246, #248): what a holiday brings
// by itself, and what a tap sets off. Drawn on one canvas by sky-play.tsx.
// Everything is a Bit, or a Piece that moves and draws itself.

const TAU = Math.PI * 2;
const between = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(from: readonly T[]): T => from[Math.floor(Math.random() * from.length)];
const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));
const times = (n: number, make: (i: number) => void) => {
  for (let i = 0; i < n; i++) make(i);
};

type Shape = "dot" | "streak" | "heart" | "paper" | "leaf" | "bat" | "bird" | "puff" | "seed" | "glint";

interface Bit {
  shape: Shape;
  x: number;
  y: number;
  // Its push, which dies away by drag; gravity adds to it.
  vx: number;
  vy: number;
  drag: number;
  gravity: number;
  // Its own steady way: up or down, and side to side.
  fall: number;
  sway: number;
  phase: number;
  size: number;
  grow: number;
  turn: number;
  spin: number;
  colour: string;
  alpha: number;
  // Seconds before it shows, lived, and to live.
  wait: number;
  age: number;
  lasts: number;
  // Light enough for a passing finger to stir.
  light: boolean;
  // Falls for ever: it comes in again at the top.
  round: boolean;
  // Keeps its strength over the land.
  bold: boolean;
}

// A Piece says whether it is still going.
type Piece = (ctx: CanvasRenderingContext2D, dt: number) => boolean;

export interface Setting {
  effect?: Effect;
  time: TimeOfDay;
  dark: boolean;
  sky?: Sky;
  land: Land;
  // The year fireworks spell.
  year: number;
  // Opens with a volley.
  opening: boolean;
  // How high the near land stands at x.
  ground: (x: number) => number;
}

const MOST = 900;
const ONCE = Infinity;

const heartPath = (ctx: CanvasRenderingContext2D, s: number) => {
  ctx.beginPath();
  ctx.moveTo(0, s);
  ctx.bezierCurveTo(-s * 1.6, -s * 0.1, -s * 0.9, -s * 1.15, 0, -s * 0.4);
  ctx.bezierCurveTo(s * 0.9, -s * 1.15, s * 1.6, -s * 0.1, 0, s);
};

function drawBit(ctx: CanvasRenderingContext2D, b: Bit) {
  const s = b.size;
  ctx.fillStyle = b.colour;
  ctx.strokeStyle = b.colour;
  if (b.shape === "puff") {
    // Soft at its edge, so puffs melt into one another.
    const soft = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, s);
    soft.addColorStop(0, b.colour);
    soft.addColorStop(1, `${b.colour}00`);
    ctx.fillStyle = soft;
    ctx.fillRect(b.x - s, b.y - s, s * 2, s * 2);
    return;
  }
  if (b.shape === "dot") {
    ctx.beginPath();
    ctx.arc(b.x, b.y, s, 0, TAU);
    ctx.fill();
    return;
  }
  if (b.shape === "streak") {
    ctx.lineWidth = s;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y);
    ctx.lineTo(b.x - b.vx * 0.07, b.y - b.vy * 0.07);
    ctx.stroke();
    return;
  }
  ctx.save();
  ctx.translate(b.x, b.y);
  if (b.shape === "bird" || b.shape === "bat") {
    const flap = Math.sin(b.age * (b.shape === "bat" ? 21 : 15) + b.phase);
    if (b.shape === "bird") {
      ctx.lineWidth = Math.max(1.3, s * 0.24);
      ctx.beginPath();
      ctx.moveTo(-s, -flap * s * 0.6);
      ctx.quadraticCurveTo(-s * 0.45, -flap * s * 0.75, 0, 0);
      ctx.quadraticCurveTo(s * 0.45, -flap * s * 0.75, s, -flap * s * 0.6);
      ctx.stroke();
    } else {
      ctx.scale(s / 10, s / 10);
      const tip = flap * 5;
      ctx.beginPath();
      ctx.moveTo(-1.8, -4.2);
      ctx.lineTo(-0.9, -2.4);
      ctx.lineTo(0.9, -2.4);
      ctx.lineTo(1.8, -4.2);
      ctx.lineTo(2.2, -1);
      ctx.quadraticCurveTo(6, -5 - tip, 12, -2 - tip);
      ctx.quadraticCurveTo(9, 0 - tip * 0.5, 8.4, 3 - tip * 0.5);
      ctx.quadraticCurveTo(5.4, 0.6, 2.6, 3);
      ctx.lineTo(0, 5);
      ctx.lineTo(-2.6, 3);
      ctx.quadraticCurveTo(-5.4, 0.6, -8.4, 3 - tip * 0.5);
      ctx.quadraticCurveTo(-9, 0 - tip * 0.5, -12, -2 - tip);
      ctx.quadraticCurveTo(-6, -5 - tip, -2.2, -1);
      ctx.fill();
    }
    ctx.restore();
    return;
  }
  ctx.rotate(b.turn);
  if (b.shape === "heart") {
    heartPath(ctx, s);
    ctx.fill();
  } else if (b.shape === "paper") {
    // Turns over as it falls.
    ctx.scale(1, Math.cos(b.age * 5 + b.phase));
    ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2);
  } else if (b.shape === "leaf") {
    ctx.beginPath();
    ctx.moveTo(-s, 0);
    ctx.quadraticCurveTo(0, -s * 0.9, s, 0);
    ctx.quadraticCurveTo(0, s * 0.9, -s, 0);
    ctx.fill();
  } else if (b.shape === "seed") {
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, s * 1.7);
    ctx.lineTo(0, 0);
    for (const a of [-1.1, -0.55, 0, 0.55, 1.1]) {
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.sin(a) * s, -Math.cos(a) * s);
    }
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, s * 1.7, 1.1, 0, TAU);
    ctx.fill();
  } else {
    // A glint: a thin four-pointed star.
    ctx.beginPath();
    times(8, (i) => {
      const r = i % 2 ? s * 0.18 : s;
      ctx.lineTo(Math.cos((i * TAU) / 8) * r, Math.sin((i * TAU) / 8) * r);
    });
    ctx.fill();
  }
  ctx.restore();
}

// The digits, each five rows of three.
const DIGITS = [
  ["111", "101", "101", "101", "111"],
  ["010", "110", "010", "010", "111"],
  ["111", "001", "111", "100", "111"],
  ["111", "001", "111", "001", "111"],
  ["101", "101", "111", "001", "001"],
  ["111", "100", "111", "001", "111"],
  ["111", "100", "111", "101", "111"],
  ["111", "001", "010", "010", "010"],
  ["111", "101", "111", "101", "111"],
  ["111", "101", "111", "001", "111"],
];

export class SkyEffects {
  private bits: Bit[] = [];
  private pieces: Piece[] = [];
  private balloons: { x: number; y: number; popped: boolean }[] = [];
  private taps = 0;
  private clock = 0;
  private next = 0.6;
  private lastBolt = -1;
  private w = 390;
  private h = 336;

  constructor(private readonly at: Setting) {}

  resize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  // Nothing is moving and nothing will by itself, so no frames are needed.
  get idle(): boolean {
    return !this.at.effect && this.bits.length === 0 && this.pieces.length === 0;
  }

  frame(ctx: CanvasRenderingContext2D, dt: number) {
    this.clock += dt;
    this.ambient(dt);
    ctx.clearRect(0, 0, this.w, this.h);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    this.pieces = this.pieces.filter((p) => {
      ctx.save();
      const going = p(ctx, dt);
      ctx.restore();
      return going;
    });
    const { w, h } = this;
    this.bits = this.bits.filter((b) => {
      if (b.wait > 0) {
        b.wait -= dt;
        return true;
      }
      b.age += dt;
      if (b.age >= b.lasts) return false;
      const slow = Math.exp(-b.drag * dt);
      b.vx *= slow;
      b.vy = b.vy * slow + b.gravity * dt;
      b.x += (b.vx + Math.sin(this.clock * 0.8 + b.phase) * b.sway) * dt;
      b.y += (b.vy + b.fall) * dt;
      b.turn += b.spin * dt;
      b.size += b.grow * dt;
      if (b.round) {
        if (b.y > h + 6) {
          b.y = -6;
          b.x = Math.random() * w;
          b.vx = b.vy = 0;
        } else if (b.y < -30) b.y = -30;
        if (b.x < -6) b.x = w + 5;
        else if (b.x > w + 6) b.x = -5;
      } else if (b.y > h + 30 || b.y < -60 || b.x < -60 || b.x > w + 60) return false;
      // Fades in, out, and over the land, where the words are.
      const life = b.lasts === ONCE ? 1 : Math.min(1, b.age * 8) * Math.min(1, ((1 - b.age / b.lasts) * 1.6) ** 0.8);
      ctx.globalAlpha = clamp(b.alpha * life * (!b.bold && b.y > h * 0.62 ? 0.35 : 1), 0, 1);
      drawBit(ctx, b);
      return true;
    });
    ctx.globalAlpha = 1;
  }

  // stir carries what is light along with a finger or the mouse, and pushes
  // it aside a little.
  stir(x: number, y: number, vx: number, vy: number) {
    const reach = 95;
    for (const b of this.bits) {
      if (!b.light) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const away = Math.hypot(dx, dy);
      if (away > reach) continue;
      const pull = (1 - away / reach) ** 2;
      b.vx += (vx * 0.35 + (dx / (away || 1)) * 90) * pull;
      b.vy += (vy * 0.35 + (dy / (away || 1)) * 90) * pull;
    }
  }

  // tap sets something off at a place, and says what.
  tap(x: number, y: number): string {
    if (this.popBalloon(x, y)) return "pop";
    const n = this.taps++;
    const { effect, sky, dark, time, land } = this.at;
    switch (effect) {
      case "snow":
        this.flurry(x, y);
        if (n % 6 === 3) {
          this.sleigh(clamp(y, 60, this.h * 0.4));
          return "sleigh";
        }
        return "flurry";
      case "fireworks":
        if (n % 5 === 3) {
          this.spell(x, y);
          return "year";
        }
        this.firework(x, y, n);
        return "firework";
      case "hearts":
        if (n % 3 === 1) this.heartOfHearts(x, y);
        else this.hearts(x, y);
        return "hearts";
      case "spooky":
        if (n % 3 === 1) {
          this.ghost(x, y);
          return "ghost";
        }
        this.bats(x, y);
        return "bats";
      case "birthday":
        if (n % 3 === 1) {
          times(3, (i) => this.balloon(x + (i - 1) * 24, y + Math.abs(i - 1) * 12));
          return "balloons";
        }
        if (n % 3 === 2) this.firework(x, y, n);
        else this.confetti(x, y);
        return "confetti";
    }
    const floor = this.at.ground(x);
    if (hasWater(land) && floor > this.h * 0.585 && y > this.h * 0.585 && y < Math.max(floor, this.h * 0.69) + 4) {
      this.fish(x, clamp(y, this.h * 0.6, this.h * 0.67));
      return "fish";
    }
    if (y > floor) {
      if (dark || time === "dusk") {
        this.fireflies(x, y);
        return "fireflies";
      }
      this.leaves(x, y);
      return "leaves";
    }
    if (sky === "storm") {
      this.splash(x, y);
      // One soft flash at a time: never a strobe, however fast the taps.
      if (this.clock - this.lastBolt < 0.8 && this.lastBolt >= 0) return "splash";
      this.lastBolt = this.clock;
      this.bolt(x, Math.max(y, 50));
      return "bolt";
    }
    if (sky === "rain" || sky === "drizzle") {
      this.splash(x, y);
      return "splash";
    }
    if (sky === "snow") {
      this.flurry(x, y);
      return "flurry";
    }
    if (sky === "fog") {
      this.mist(x, y);
      return "mist";
    }
    if (dark) {
      if (n % 5 === 4) times(6, (i) => this.meteor(x + between(-0.4, 0.4) * this.w, y + between(-40, 40), i * 0.16));
      else this.meteor(x, y);
      return "meteor";
    }
    if (time === "dusk") {
      times(3, (i) => this.lantern(x + (i - 1) * 26 + between(-5, 5), y + between(-6, 14), i * 0.25));
      return "lanterns";
    }
    if (n % 3 === 0) {
      this.birds(x, y);
      return "birds";
    }
    if (n % 3 === 1) {
      this.seeds(x, y);
      return "seeds";
    }
    this.airBalloon(x, y);
    return "balloon";
  }

  // What the drawn things on the sky give off when they are tapped.
  poof(x: number, y: number, wide: number) {
    times(22, () => {
      const a = Math.random() * TAU;
      const out = Math.random();
      this.bit({
        shape: "puff", x: x + Math.cos(a) * wide * 0.36 * out, y: y + Math.sin(a) * 9 * out, vx: Math.cos(a) * between(25, 85), vy: Math.sin(a) * between(16, 46),
        drag: 2.4, size: between(12, 24), grow: 16, colour: SNOW, alpha: this.at.dark ? 0.14 : 0.3, lasts: between(0.7, 1.3),
      });
    });
  }

  shine(x: number, y: number, sun: boolean) {
    times(sun ? 18 : 12, (i) => {
      const a = (i / (sun ? 18 : 12)) * TAU;
      if (sun) this.bit({ shape: "streak", x: x + Math.cos(a) * 34, y: y + Math.sin(a) * 34, vx: Math.cos(a) * 170, vy: Math.sin(a) * 170, drag: 2.4, size: 2.2, colour: LIGHT.sun, lasts: 0.9 });
      else this.bit({ shape: "glint", x: x + Math.cos(a) * between(34, 78), y: y + Math.sin(a) * between(30, 62), size: between(3, 6.5), spin: 1.4, colour: STAR.bright, wait: i * 0.05, lasts: between(0.6, 1.1) });
    });
  }

  steam(x: number, y: number) {
    times(9, (i) =>
      this.bit({ shape: "puff", x: x + between(-2, 2), y, vy: -26, vx: -8 - i, drag: 0.5, size: between(2.5, 4), grow: 7, colour: STAR.soft, alpha: 0.7, wait: i * 0.13, lasts: 1.5 }),
    );
  }

  // A volcano coughs: a few sparks and a cloud, nothing more.
  erupt(x: number, y: number) {
    times(34, (i) => {
      const a = between(-Math.PI * 0.78, -Math.PI * 0.22);
      const v = between(70, 190);
      this.bit({ shape: "streak", x: x + between(-6, 6), y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.7, gravity: 130, size: between(1.4, 2.6), colour: pick(LAVA), wait: i * 0.03, lasts: between(1.1, 2), bold: true });
    });
    times(12, (i) =>
      this.bit({ shape: "puff", x: x + between(-7, 7), y: y - 4, vx: between(4, 20), vy: between(-46, -24), drag: 0.6, size: between(8, 14), grow: 11, colour: STAR.soft, alpha: 0.3, wait: i * 0.1, lasts: between(1.8, 2.8) }),
    );
  }

  // Water thrown up, by a whale.
  spout(x: number, y: number) {
    times(26, () => {
      const a = between(-Math.PI * 0.68, -Math.PI * 0.32);
      const v = between(60, 170);
      this.bit({ shape: "dot", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.5, gravity: 190, size: between(0.9, 2.1), colour: LIGHT.water, lasts: between(0.9, 1.5), bold: true });
    });
  }

  ripple(x: number, y: number, wait = 0) {
    let t = -wait;
    this.add((ctx, dt) => {
      t += dt;
      if (t < 0) return true;
      ctx.strokeStyle = LIGHT.water;
      ctx.lineWidth = 1.2;
      for (const late of [0, 0.22]) {
        const s = clamp((t - late) / 0.9, 0, 1);
        if (s === 0 || s === 1) continue;
        ctx.globalAlpha = (1 - s) * 0.7;
        ctx.beginPath();
        ctx.ellipse(x, y, 4 + s * 24, (4 + s * 24) * 0.26, 0, 0, TAU);
        ctx.stroke();
      }
      return t < 1.2;
    });
  }

  confetti(x: number, y: number, count = 46) {
    times(count, () => {
      const a = between(-Math.PI * 0.95, -Math.PI * 0.05);
      const v = between(90, 330);
      this.bit({
        shape: "paper", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.4, gravity: 60, fall: 26, sway: between(4, 16),
        size: between(2.2, 3.8), turn: between(0, TAU), spin: between(-4, 4), colour: pick(FESTIVE), light: true, lasts: between(2.2, 3.6),
      });
    });
  }

  private add(piece: Piece) {
    if (this.pieces.length < 40) this.pieces.push(piece);
  }

  private bit(b: Partial<Bit> & Pick<Bit, "shape" | "x" | "y" | "colour">) {
    if (this.bits.length >= MOST) this.bits.splice(this.bits.findIndex((old) => !old.round), 1);
    this.bits.push({
      vx: 0, vy: 0, drag: 0, gravity: 0, fall: 0, sway: 0, phase: Math.random() * TAU, size: 2, grow: 0, turn: 0, spin: 0,
      alpha: 1, wait: 0, age: 0, lasts: ONCE, light: false, round: false, bold: false, ...b,
    });
  }

  // What a holiday brings by itself.
  private ambient(dt: number) {
    const { effect, opening } = this.at;
    if (!effect) return;
    const { w, h } = this;
    const settle = (count: number, make: () => void) => {
      const falling = this.bits.filter((b) => b.round).length;
      if (falling < count) times(count - falling, make);
    };
    if (effect === "snow") {
      settle(Math.round(clamp(w / 11, 28, 90)), () => this.flake(Math.random() * w, Math.random() * h, true));
      return;
    }
    if (effect === "birthday") {
      settle(Math.round(clamp(w / 14, 24, 70)), () =>
        this.bit({
          shape: "paper", x: Math.random() * w, y: Math.random() * h, drag: 1.7, fall: between(16, 34), sway: between(5, 16), size: between(1.8, 3.2),
          turn: between(0, TAU), spin: between(-1.5, 1.5), colour: pick(FESTIVE), alpha: 0.85, light: true, round: true,
        }),
      );
    }
    this.next -= dt;
    if (this.next > 0) return;
    if (effect === "fireworks") {
      if (opening && this.clock < 3.5) {
        this.rocket(between(w * 0.12, w * 0.88), between(h * 0.12, h * 0.36));
        this.next = 0.42;
        return;
      }
      this.rocket(between(w * 0.12, w * 0.88), between(h * 0.14, h * 0.36));
      this.next = between(2.6, 5);
    } else if (effect === "hearts") {
      this.heart(Math.random() * w, h * 0.7, 0);
      this.next = clamp(280 / w, 0.22, 0.75);
    } else if (effect === "spooky") {
      this.bit({
        shape: "bat", x: -20, y: between(h * 0.1, h * 0.42), vx: between(55, 95), sway: 22, fall: between(-5, 5), size: between(7, 12),
        colour: this.batColour(), lasts: ONCE,
      });
      this.next = clamp(900 / w, 0.7, 2.4);
    } else {
      this.balloon(between(w * 0.06, w * 0.94), h * 0.72);
      this.next = clamp(1200 / w, 1, 3.2);
    }
  }

  private flake(x: number, y: number, round: boolean, vx = 0, vy = 0) {
    // What falls by itself stays small and faint, so the sky and the words on
    // it read through (coregateway#251); a flurry from a tap is brighter.
    const r = round ? between(0.8, 2.1) : between(0.9, 2.5);
    this.bit({
      shape: "dot", x, y, vx, vy, drag: 1.7, fall: 9 + r * 11, sway: between(5, 14), size: r, colour: SNOW, alpha: round ? 0.32 + r * 0.14 : 0.5 + r * 0.14,
      light: true, round, lasts: round ? ONCE : between(7, 11),
    });
  }

  private flurry(x: number, y: number) {
    times(22, () => {
      const a = Math.random() * TAU;
      const v = between(30, 230);
      this.flake(x, y, false, Math.cos(a) * v, Math.sin(a) * v - 30);
    });
  }

  private rocket(x: number, to: number) {
    const from = this.h * 0.66;
    let t = 0;
    this.add((ctx, dt) => {
      t = Math.min(1, t + dt / 0.75);
      const y = from + (to - from) * (1 - (1 - t) ** 2);
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = STAR.glow;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 14 * (1 - t) + 3);
      ctx.stroke();
      if (t < 1) return true;
      this.firework(x, to, Math.floor(Math.random() * 4));
      return false;
    });
  }

  private firework(x: number, y: number, kind: number) {
    const colour = pick(FESTIVE);
    const spark = (angle: number, v: number, more: Partial<Bit> = {}) =>
      this.bit({ shape: "streak", x, y, vx: Math.cos(angle) * v, vy: Math.sin(angle) * v, drag: 1.5, gravity: 34, size: 2.4, colour, lasts: between(1.1, 1.8), ...more });
    if (kind % 4 === 1) {
      // A willow: gold, hanging long.
      times(38, (i) => spark((i / 38) * TAU, between(30, 105), { colour: STAR.glow, gravity: 52, drag: 1.1, lasts: between(1.9, 2.8), size: 1.8 }));
    } else if (kind % 4 === 2) {
      // Two rings, tilted.
      for (const [v, c, lean] of [[112, colour, 0.5], [62, pick(FESTIVE), -0.7]] as const) {
        times(30, (i) => {
          const a = (i / 30) * TAU;
          const [ax, ay] = [Math.cos(a) * v, Math.sin(a) * v * 0.45];
          spark(0, 0, { vx: ax * Math.cos(lean) - ay * Math.sin(lean), vy: ax * Math.sin(lean) + ay * Math.cos(lean), colour: c });
        });
      }
    } else if (kind % 4 === 3) {
      // Bursts, then crackles.
      times(26, (i) => spark((i / 26) * TAU, between(55, 100)));
      times(26, () => {
        const a = Math.random() * TAU;
        const r = between(14, 64);
        this.bit({ shape: "glint", x: x + Math.cos(a) * r, y: y + Math.sin(a) * r + 6, size: between(2.5, 5), colour: STAR.bright, wait: between(0.6, 1.2), lasts: between(0.25, 0.5) });
      });
    } else {
      times(46, (i) => spark((i / 46) * TAU + between(-0.06, 0.06), i % 3 ? between(80, 110) : 50, i % 3 ? {} : { colour: STAR.bright }));
    }
  }

  // Sparks that fly out from one place into a picture, hold, and fade.
  private form(x: number, y: number, points: [number, number][], shape: Shape, size: number, colour: (i: number) => string, lasts: number) {
    const drag = 4;
    points.forEach(([dx, dy], i) =>
      this.bit({ shape, x, y, vx: dx * drag, vy: dy * drag, drag, fall: 3, size, colour: colour(i), lasts: lasts + between(0, 0.5) }),
    );
  }

  private spell(x: number, y: number) {
    const cell = 6.5;
    const text = String(this.at.year);
    const points: [number, number][] = [];
    [...text].forEach((d, n) =>
      DIGITS[Number(d)].forEach((row, r) =>
        [...row].forEach((on, c) => {
          if (on === "1") points.push([(n * 4 + c - (text.length * 4 - 2) / 2) * cell, (r - 2) * cell]);
        }),
      ),
    );
    const half = text.length * 2 * cell + 6;
    this.form(clamp(x, half, this.w - half), clamp(y, 30, this.h * 0.5), points, "dot", 2.3, (i) => (i % 4 ? STAR.glow : STAR.bright), 2.6);
    this.firework(x, y, 0);
  }

  private heart(x: number, y: number, wait: number) {
    this.bit({
      shape: "heart", x, y, fall: between(-34, -18), sway: between(8, 20), drag: 1.7, size: between(4, 8.5), turn: between(-0.3, 0.3),
      colour: pick(HEARTS), alpha: 0.85, light: true, wait, lasts: between(6, 9),
    });
  }

  private hearts(x: number, y: number) {
    times(18, () => {
      const a = Math.random() * TAU;
      const v = between(50, 210);
      this.bit({
        shape: "heart", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.4, fall: -20, sway: 12, size: between(3.5, 8), turn: between(-0.5, 0.5),
        colour: pick(HEARTS), light: true, lasts: between(1.6, 3),
      });
    });
  }

  private heartOfHearts(x: number, y: number) {
    // Evenly along the outline: the curve itself crowds at its two points.
    const outline = Array.from({ length: 361 }, (_, i): [number, number] => {
      const a = (i / 360) * TAU;
      return [16 * Math.sin(a) ** 3 * 2.9, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) * 2.9];
    });
    const points = [outline[0]];
    for (const p of outline) {
      const [lx, ly] = points[points.length - 1];
      if (Math.hypot(p[0] - lx, p[1] - ly) >= 13.5 && points.length < 24) points.push(p);
    }
    this.form(clamp(x, 56, this.w - 56), clamp(y, 54, this.h * 0.45), points, "heart", 5, (i) => HEARTS[i % HEARTS.length], 2.2);
  }

  private batColour = () => (this.at.dark || this.at.time === "dusk" ? SPOOKY.batByNight : SPOOKY.batByDay);

  private bats(x: number, y: number) {
    times(9, () => {
      const a = between(-Math.PI, 0) + between(-0.3, 0.3);
      const v = between(80, 170);
      this.bit({ shape: "bat", x: x + between(-6, 6), y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, drag: 0.15, sway: 40, size: between(6, 12), colour: this.batColour(), lasts: between(2, 3.2) });
    });
  }

  private ghost(x: number, y: number) {
    let t = 0;
    const side = clamp(x, 26, this.w - 26);
    this.add((ctx, dt) => {
      t += dt;
      const up = Math.min(1, t * 4);
      ctx.globalAlpha = 0.88 * up * clamp((2.6 - t) * 1.4, 0, 1);
      ctx.translate(side + Math.sin(t * 3) * 7, y - t * 22);
      ctx.rotate(Math.sin(t * 3 + 1) * 0.12);
      const s = 0.5 + 0.5 * up;
      ctx.scale(s, s);
      ctx.fillStyle = SPOOKY.ghost;
      ctx.beginPath();
      ctx.moveTo(-15, 20);
      ctx.lineTo(-15, -4);
      ctx.arc(0, -4, 15, Math.PI, 0);
      ctx.lineTo(15, 20);
      times(3, (i) => {
        const right = 15 - i * 10;
        ctx.quadraticCurveTo(right - 2.5, 13 + Math.sin(t * 8 + i) * 2, right - 5, 19);
        ctx.quadraticCurveTo(right - 7.5, 25, right - 10, 20);
      });
      ctx.fill();
      ctx.fillStyle = SPOOKY.batByDay;
      ctx.beginPath();
      ctx.ellipse(-5, -5, 2.2, 3.2, 0, 0, TAU);
      ctx.ellipse(5, -5, 2.2, 3.2, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, 3.5, 3, 4, 0, 0, TAU);
      ctx.fill();
      return t < 2.6;
    });
  }

  private balloon(x: number, y: number) {
    const b = { x, y, popped: false };
    const colour = pick(FESTIVE);
    const phase = Math.random() * TAU;
    const rise = between(24, 38);
    let t = 0;
    this.balloons.push(b);
    this.add((ctx, dt) => {
      t += dt;
      b.y -= rise * dt;
      b.x += Math.sin(t * 1.1 + phase) * 9 * dt;
      if (b.popped || b.y < -40) {
        this.balloons = this.balloons.filter((o) => o !== b);
        return false;
      }
      ctx.globalAlpha = Math.min(1, t * 3) * (b.y > this.h * 0.62 ? 0.45 : 0.95);
      ctx.translate(b.x, b.y);
      ctx.rotate(Math.sin(t * 1.1 + phase) * 0.09);
      ctx.strokeStyle = SNOW;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(0, 15);
      ctx.quadraticCurveTo(Math.sin(t * 2) * 4, 24, 0, 34);
      ctx.stroke();
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.moveTo(0, 13);
      ctx.bezierCurveTo(-7, 9, -11, 3, -11, -3);
      ctx.bezierCurveTo(-11, -18, 11, -18, 11, -3);
      ctx.bezierCurveTo(11, 3, 7, 9, 0, 13);
      ctx.lineTo(2.5, 16);
      ctx.lineTo(-2.5, 16);
      ctx.fill();
      ctx.fillStyle = SNOW;
      ctx.globalAlpha *= 0.5;
      ctx.beginPath();
      ctx.ellipse(-4.5, -7, 1.8, 3.4, 0.5, 0, TAU);
      ctx.fill();
      return true;
    });
  }

  private popBalloon(x: number, y: number): boolean {
    const hit = this.balloons.find((b) => Math.hypot(b.x - x, b.y - y) < 24);
    if (!hit) return false;
    hit.popped = true;
    this.confetti(hit.x, hit.y, 22);
    return true;
  }

  // One that carries a basket, by day.
  private airBalloon(x: number, y: number) {
    let t = 0;
    let up = y;
    const [a, b] = [pick(FESTIVE), SNOW];
    this.add((ctx, dt) => {
      t += dt;
      up -= (10 + Math.min(16, t * 5)) * dt;
      ctx.globalAlpha = Math.min(1, t * 2.5) * 0.95;
      ctx.translate(x + t * 5, up);
      ctx.rotate(Math.sin(t * 0.9) * 0.05);
      const s = Math.min(1, 0.4 + t * 1.5);
      ctx.scale(s, s);
      // Gores, the widest at the back.
      [[20, a], [13, b], [6, a]].forEach(([wide, colour]) => {
        const r = wide as number;
        ctx.fillStyle = colour as string;
        ctx.beginPath();
        ctx.moveTo(0, 20);
        ctx.bezierCurveTo(-r * 0.7, 12, -r, 4, -r, -4);
        ctx.bezierCurveTo(-r, -26, r, -26, r, -4);
        ctx.bezierCurveTo(r, 4, r * 0.7, 12, 0, 20);
        ctx.fill();
      });
      ctx.strokeStyle = ctx.fillStyle = NEAR.dusk;
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.moveTo(-3.5, 17);
      ctx.lineTo(-3, 25);
      ctx.moveTo(3.5, 17);
      ctx.lineTo(3, 25);
      ctx.stroke();
      ctx.fillRect(-4, 25, 8, 6);
      return up > -50;
    });
  }

  private lantern(x: number, y: number, wait: number) {
    let t = -wait;
    let up = y;
    const phase = Math.random() * TAU;
    this.add((ctx, dt) => {
      t += dt;
      if (t < 0) return true;
      up -= 20 * dt;
      ctx.globalAlpha = Math.min(1, t * 2) * (0.86 + Math.sin(t * 7 + phase) * 0.08);
      ctx.translate(x + Math.sin(t * 0.8 + phase) * 8, up);
      const glow = ctx.createRadialGradient(0, 2, 2, 0, 2, 26);
      glow.addColorStop(0, `${LIGHT.lampGlow}88`);
      glow.addColorStop(1, `${LIGHT.lampGlow}00`);
      ctx.fillStyle = glow;
      ctx.fillRect(-26, -24, 52, 52);
      ctx.fillStyle = LIGHT.lamp;
      ctx.beginPath();
      ctx.moveTo(-5, 8);
      ctx.quadraticCurveTo(-9, -2, -6.5, -8);
      ctx.quadraticCurveTo(0, -12, 6.5, -8);
      ctx.quadraticCurveTo(9, -2, 5, 8);
      ctx.fill();
      return up > -30;
    });
  }

  private meteor(x: number, y: number, wait = 0) {
    // From the upper right, through the tap, and out.
    const [dx, dy] = [-0.92, 0.39];
    const speed = 560;
    let t = -wait;
    this.add((ctx, dt) => {
      t += dt;
      if (t < 0) return true;
      const gone = (t - 0.28) * speed;
      const [hx, hy] = [x + dx * gone, y + dy * gone];
      const alpha = Math.min(1, t * 7) * clamp((0.85 - t) * 2.4, 0, 1) * (hy > this.h * 0.56 ? 0.25 : 1);
      const tail = 120;
      const line = ctx.createLinearGradient(hx, hy, hx - dx * tail, hy - dy * tail);
      line.addColorStop(0, STAR.bright);
      line.addColorStop(1, `${STAR.soft}00`);
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = line;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(hx, hy);
      ctx.lineTo(hx - dx * tail, hy - dy * tail);
      ctx.stroke();
      ctx.fillStyle = STAR.bright;
      ctx.beginPath();
      ctx.arc(hx, hy, 2.4, 0, TAU);
      ctx.fill();
      if (Math.random() < dt * 16 && alpha > 0.4) {
        this.bit({ shape: "glint", x: hx + between(-5, 5), y: hy + between(-5, 5), vx: -30, vy: 18, size: between(2, 4), colour: STAR.bright, drag: 2, lasts: between(0.4, 0.9) });
      }
      return t < 0.85;
    });
  }

  private birds(x: number, y: number) {
    const way = x < this.w / 2 ? 1 : -1;
    times(7, () =>
      this.bit({
        shape: "bird", x: x + between(-12, 12), y: y + between(-8, 8), vx: way * between(38, 92), vy: between(-70, -30), sway: 8, size: between(5, 8.5),
        colour: NEAR.midday, wait: between(0, 0.25), lasts: between(3, 4.5),
      }),
    );
  }

  private seeds(x: number, y: number) {
    times(16, () => {
      const a = Math.random() * TAU;
      const v = between(20, 120);
      this.bit({
        shape: "seed", x, y, vx: Math.cos(a) * v + 24, vy: Math.sin(a) * v - 20, drag: 1.4, fall: between(-9, 7), sway: between(10, 24), size: between(3.5, 5.5),
        turn: between(-0.5, 0.5), spin: between(-0.3, 0.3), colour: SNOW, alpha: 0.95, light: true, lasts: between(3, 5),
      });
    });
  }

  private leaves(x: number, y: number) {
    times(14, () =>
      this.bit({
        shape: "leaf", x: x + between(-10, 10), y, vx: between(-90, 90), vy: between(-190, -70), drag: 1.6, gravity: 50, fall: 14, sway: 26, size: between(3.5, 6),
        turn: between(0, TAU), spin: between(-3, 3), colour: pick(LEAVES), light: true, bold: true, alpha: 0.9, lasts: between(1.8, 3),
      }),
    );
  }

  private fireflies(x: number, y: number) {
    times(12, () => {
      const [px, vx, vy] = [x + between(-8, 8), between(-46, 46), between(-60, -8)];
      const [phase, lasts, sway] = [Math.random() * TAU, between(2.4, 4), between(10, 26)];
      const same = { x: px, y, vx, vy, drag: 0.9, fall: -6, sway, phase, lasts, colour: LIGHT.firefly, light: true, bold: true };
      this.bit({ ...same, shape: "dot", size: 5, alpha: 0.18 });
      this.bit({ ...same, shape: "dot", size: 1.5, alpha: 0.95 });
    });
  }

  private splash(x: number, y: number) {
    this.ripple(x, y);
    times(14, () => {
      const a = between(-Math.PI * 0.95, -Math.PI * 0.05);
      const v = between(60, 170);
      this.bit({ shape: "streak", x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, gravity: 330, drag: 0.6, size: 1.7, colour: LIGHT.water, alpha: 0.85, lasts: between(0.5, 0.9) });
    });
  }

  private mist(x: number, y: number) {
    times(9, () =>
      this.bit({ shape: "puff", x: x + between(-14, 14), y: y + between(-8, 8), vx: between(-46, 46), vy: between(-12, 12), drag: 0.9, size: between(20, 34), grow: 16, colour: STAR.soft, alpha: 0.3, lasts: between(1.8, 3) }),
    );
  }

  private bolt(x: number, y: number) {
    let t = 0;
    const steps = Math.max(4, Math.round(y / 22));
    const path = Array.from({ length: steps + 1 }, (_, i): [number, number] => [x + (i === steps ? 0 : between(-13, 13)), (y * i) / steps]);
    this.add((ctx, dt) => {
      t += dt;
      const left = clamp(1 - t / 0.5, 0, 1);
      ctx.globalAlpha = 0.13 * left;
      ctx.fillStyle = STAR.soft;
      ctx.fillRect(0, 0, this.w, this.h * 0.7);
      ctx.globalAlpha = left;
      ctx.strokeStyle = STAR.bright;
      ctx.lineWidth = 2;
      ctx.beginPath();
      path.forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.stroke();
      return left > 0;
    });
  }

  private fish(x: number, y: number) {
    const way = Math.random() < 0.5 ? -1 : 1;
    let t = 0;
    this.ripple(x - way * 20, y);
    this.ripple(x + way * 20, y, 0.75);
    this.add((ctx, dt) => {
      t += dt / 0.8;
      if (t > 1) return false;
      ctx.translate(x + way * (t * 40 - 20), y - Math.sin(Math.PI * t) * 34);
      ctx.scale(way, 1);
      ctx.rotate(Math.atan2(-Math.cos(Math.PI * t) * 34 * Math.PI, 40));
      ctx.fillStyle = STAR.soft;
      ctx.beginPath();
      ctx.ellipse(0, 0, 7.5, 3.2, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-6, 0);
      ctx.lineTo(-11.5, -3.8);
      ctx.lineTo(-11.5, 3.8);
      ctx.fill();
      return true;
    });
  }

  private sleigh(y: number) {
    let x = -90;
    this.add((ctx, dt) => {
      x += 150 * dt;
      const bob = Math.sin(x / 42) * 6;
      if (Math.random() < dt * 26) {
        this.bit({ shape: "glint", x: x - 30, y: y + bob + 6, vx: -20, fall: 12, size: between(2, 4.5), colour: STAR.glow, drag: 1, lasts: between(0.7, 1.5) });
      }
      ctx.translate(x, y + bob);
      ctx.rotate(Math.cos(x / 42) * 0.08);
      ctx.fillStyle = ctx.strokeStyle = SNOW;
      ctx.lineWidth = 1.5;
      // The sleigh, its sack and who drives it.
      ctx.beginPath();
      ctx.moveTo(-28, -7);
      ctx.quadraticCurveTo(-27, 4, -18, 4);
      ctx.lineTo(-4, 4);
      ctx.quadraticCurveTo(1, 3, 1, -4);
      ctx.lineTo(-6, -1);
      ctx.lineTo(-19, -1);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-19, -4, 5.5, 0, TAU);
      ctx.fill();
      ctx.fillStyle = FESTIVE[0];
      ctx.beginPath();
      ctx.ellipse(-9, -5, 4, 5.5, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-12, -11);
      ctx.lineTo(-6, -11);
      ctx.lineTo(-12.5, -17);
      ctx.fill();
      ctx.fillStyle = SNOW;
      ctx.beginPath();
      ctx.arc(-9, -10, 2.4, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-26, 8);
      ctx.lineTo(0, 8);
      ctx.quadraticCurveTo(5, 8, 5, 3);
      ctx.moveTo(-20, 4);
      ctx.lineTo(-20, 8);
      ctx.moveTo(-6, 4);
      ctx.lineTo(-6, 8);
      ctx.stroke();
      // Two reindeer, the first with a red nose.
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(-5, -4);
      ctx.lineTo(48, -4);
      ctx.stroke();
      [24, 46].forEach((at, i) => {
        const run = Math.sin(x / 9 + i * 1.6) * 3;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.ellipse(at, -2, 7, 3.2, 0, 0, TAU);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(at + 5, -3);
        ctx.lineTo(at + 9, -9);
        ctx.lineTo(at + 13, -8);
        ctx.moveTo(at + 8.5, -10);
        ctx.lineTo(at + 6, -15);
        ctx.moveTo(at + 7.5, -12);
        ctx.lineTo(at + 10, -14.5);
        ctx.moveTo(at - 5, 0);
        ctx.lineTo(at - 7 - run, 7);
        ctx.moveTo(at + 5, 0);
        ctx.lineTo(at + 7 + run, 7);
        ctx.stroke();
        if (i === 1) {
          ctx.fillStyle = FESTIVE[0];
          ctx.beginPath();
          ctx.arc(at + 14, -8, 1.7, 0, TAU);
          ctx.fill();
          ctx.fillStyle = SNOW;
        }
      });
      return x < this.w + 90;
    });
  }
}
