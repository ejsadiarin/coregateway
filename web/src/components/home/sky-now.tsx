import { Droplets, Wind } from "lucide-react";
import { useSize } from "@/hooks/use-size";
import type { EclipseNow } from "@/lib/eclipse";
import { type MoonLook, moonShown } from "@/lib/moon";
import { SKY_WORDS, type Sky, isWet } from "@/lib/sky";
import { moonColour } from "@/lib/sky-colors";
import type { SunDay } from "@/lib/sun";
import type { City, Weather } from "@/lib/weather";
import { cn } from "@/lib/utils";
import { EclipsedSun } from "./eclipsed";
import { BigMoon } from "./moon-phase";

// SkyNow is the weather now, as a small drawn sky in the theme's colours
// (.today-sky in app.css): the sun, or the moon as it looks from the city, with what is
// falling or passing over it, and the figures on the ground below. It fills
// the place it is given, and the drawing grows with it.
export function SkyNow({ weather, city, now, sun, haze = 0, eclipse, className }: { weather: Weather; city: City; now: number; sun: SunDay | null; haze?: number; eclipse?: EclipseNow | null; className?: string }) {
  const [box, { w, h }] = useSize<HTMLElement>(358, 176);
  const ground = h * 0.67;
  const scale = Math.min(1.8, Math.max(1, Math.min(h / 176, w / 230)));
  const dark = sun ? now < sun.rise.getTime() || now >= sun.set.getTime() : false;
  const { sky } = weather;
  const facts = [
    { icon: Droplets, name: "Humidity", value: weather.humidity, unit: "%" },
    { icon: Wind, name: "Wind", value: weather.wind, unit: " km/h" },
  ].filter((f): f is typeof f & { value: number } => typeof f.value === "number");

  return (
    <section ref={box} aria-label="Now" className={cn("relative overflow-hidden rounded-2xl bg-[var(--sky-ground)]", className)}>
      <svg width={w} height={h} className="absolute inset-0" aria-hidden>
        <defs>
          <linearGradient id="now-sky" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="0" y2={ground}>
            <stop stopColor="var(--sky-top)" />
            <stop offset="1" stopColor="var(--sky-low)" />
          </linearGradient>
        </defs>
        <rect width={w} height={h} fill="url(#now-sky)" />
        {dark && sky === "clear" && STARS.map(([x, y, r]) => <circle key={x} cx={x * w} cy={(y / 118) * ground} r={r} fill="var(--sky-light)" opacity="0.7" />)}
        <g transform={`translate(${w - 76 * scale} ${ground * 0.52}) scale(${scale})`}>
          <Picture sky={sky} dark={dark} moon={moonShown(new Date(now), city.latitude, city.longitude, haze)} eclipse={eclipse} />
        </g>
        <path d={`M0 ${ground + 6}C${w * 0.2} ${ground - 8} ${w * 0.38} ${ground + 8} ${w * 0.6} ${ground}S${w * 0.88} ${ground - 10} ${w} ${ground - 2}V${h}H0Z`} fill="var(--sky-ground)" />
      </svg>
      <div className="relative flex h-full flex-col px-4 pt-3 pb-3 lg:px-5 lg:pt-5 lg:pb-4">
        <p className="sr-only">
          {Math.round(weather.temperature)}° and {SKY_WORDS[sky]} in {city.name}
        </p>
        <p aria-hidden className="text-[4rem] leading-none lg:text-[5.5rem] font-medium tracking-tighter tabular-nums">
          {Math.round(weather.temperature)}°
        </p>
        <p className="mt-1 text-base lg:mt-2 lg:text-lg">
          <span aria-hidden className="inline-block first-letter:uppercase">
            {SKY_WORDS[sky]}
          </span>
          {weather.feels !== undefined && <span className="ml-2 text-sm opacity-80 max-lg:max-[400px]:block max-lg:max-[400px]:ml-0 md:max-lg:block md:max-lg:ml-0">Feels like {Math.round(weather.feels)}°</span>}
        </p>
        {facts.length > 0 && (
          <ul className="mt-auto flex gap-5 text-sm lg:text-base tabular-nums">
            {facts.map((f) => (
              <li key={f.name} aria-label={`${f.name} ${Math.round(f.value)}${f.unit}`} title={f.name} className="flex items-center gap-1.5">
                <f.icon className="size-4 opacity-70" strokeWidth={1.75} aria-hidden />
                <span aria-hidden>
                  {Math.round(f.value)}
                  {f.unit}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const STARS = [
  [0.4, 22, 1.1], [0.48, 58, 0.8], [0.55, 30, 1.3], [0.62, 78, 0.9], [0.69, 18, 0.8], [0.93, 24, 1.2], [0.96, 82, 0.9], [0.35, 84, 0.8],
] as const;

const CLOUD = "M-30 18a14 14 0 0 1 1-28a21 21 0 0 1 39-7a16 16 0 0 1 20 35Z";

// Picture is the sky in one drawing, about 100px across from its middle.
function Picture({ sky, dark, moon, eclipse }: { sky: Sky; dark: boolean; moon: MoonLook; eclipse?: EclipseNow | null }) {
  const wet = isWet(sky);
  const clouded = sky !== "clear" && sky !== "fog";
  // Under a full cloud the sun or moon only looks out from behind it.
  const body = (
    <g transform={clouded ? "translate(20 -16) scale(0.8)" : undefined} opacity={wet || sky === "snow" ? 0.45 : sky === "fog" ? 0.6 : 1}>
      {dark ? (
        <BigMoon phase={moon.phase} facing={moon.facing} colour={moonColour(moon.red, "var(--sky-light)")} shade={eclipse?.body === "moon" ? eclipse.here : null} />
      ) : (
        <>
          <circle r="46" fill="var(--primary)" opacity="0.12" />
          <circle r="34" fill="var(--primary)" opacity="0.2" />
          <g data-orb="sun">
            <EclipsedSun cover={eclipse?.body === "sun" ? eclipse.here : null} r={24} colour="var(--primary)" />
          </g>
        </>
      )}
    </g>
  );
  return (
    <>
      {body}
      {clouded && (
        <>
          <path d={CLOUD} transform="translate(12 -4) scale(0.8)" fill="var(--sky-light)" opacity="0.35" />
          {/* The sky shows a little through the near cloud, more in the rain. */}
          <path d={CLOUD} transform="translate(-4 6)" fill="var(--sky-top)" />
          <path d={CLOUD} transform="translate(-4 6)" fill="var(--sky-light)" opacity={wet ? 0.55 : 0.82} />
        </>
      )}
      {wet && (
        <g stroke="var(--foreground)" strokeWidth="2" strokeLinecap="round" opacity="0.9">
          {(sky === "drizzle" ? [-20, 2, 22] : [-26, -12, 2, 16, 28]).map((x, i) => (
            <path key={x} d={`M${x} ${31 + (i % 2) * 5}l${sky === "drizzle" ? "-1.5 5" : "-3 10"}`} />
          ))}
        </g>
      )}
      {sky === "storm" && <path d="M4 14L-8 32H1L-4 48L14 26H5L10 14Z" fill="var(--primary)" />}
      {sky === "snow" && [-24, -10, 4, 18, 28].map((x, i) => <circle key={x} cx={x} cy={33 + (i % 2) * 8} r="2.2" fill="var(--foreground)" />)}
      {sky === "fog" && (
        <g stroke="var(--sky-light)" strokeWidth="5" strokeLinecap="round" opacity="0.6">
          <path d="M-34 -4H22M-22 10H36M-38 24H14" />
        </g>
      )}
    </>
  );
}
