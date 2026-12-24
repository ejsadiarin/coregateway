import { useEffect, useRef, useState } from "react";
import { FESTIVE, STAR } from "@/lib/sky-colors";

const GAP = 40;
const SWAG = 4;

// Garland is what hangs across the top of the sky: a string of bulbs, or
// bunting. A tap moves every colour one along, in a wave from where it was
// tapped.
export function Garland({ flags = false }: { flags?: boolean }) {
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
      aria-label={flags ? "Bunting" : "Christmas lights"}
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
              {!flags && <rect x="-2" y="-1" width="4" height="4" rx="1" fill={STAR.line} opacity="0.7" />}
              {/* A new key a tap, so the wave runs again. */}
              <g key={wave.taps} className={wave.taps > 0 ? "sky-bulb-lit" : undefined} style={{ animationDelay: `${Math.abs(i - wave.from) * 45}ms` }}>
                {flags ? (
                  <path className="sky-flag" d="M-11 0H11L0 20Z" fill={colour} opacity="0.92" style={{ animationDelay: `${-((i * 1.3) % 3.4)}s` }} />
                ) : (
                  <g className="sky-bulb" style={{ animationDelay: `${-((i * 1.7) % 4.2)}s` }}>
                    <circle cy="8" r="11" fill={colour} opacity="0.22" />
                    <path d="M-3 3.5h6c2.6 3.4 1.2 9.5-3 11.5c-4.2-2-5.6-8.1-3-11.5Z" fill={colour} />
                  </g>
                )}
              </g>
            </g>
          );
        })}
      </svg>
    </button>
  );
}
