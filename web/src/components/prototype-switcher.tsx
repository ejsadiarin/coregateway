// PROTOTYPE (UI audit, 2026-12): a floating bar to flip between ?variant=
// keys on a prototype route. Throwaway: dev builds only.
import { useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";

export function PrototypeSwitcher({ variants }: { variants: { key: string; name: string }[] }) {
  const [params, setParams] = useSearchParams();
  const current = params.get("variant") ?? variants[0].key;
  const i = Math.max(0, variants.findIndex((v) => v.key === current));
  const go = (d: number) => {
    const next = new URLSearchParams(params);
    next.set("variant", variants[(i + d + variants.length) % variants.length].key);
    setParams(next, { replace: true });
  };
  const exit = () => {
    const next = new URLSearchParams(params);
    next.delete("variant");
    setParams(next, { replace: true });
  };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, [contenteditable=true]")) return;
      if (!e.shiftKey) return; // Shift+←/→: plain arrows belong to the variants
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
  if (!import.meta.env.DEV) return null;
  return (
    <div className="fixed bottom-20 left-1/2 z-50 md:top-2.5 md:bottom-auto flex -translate-x-1/2 items-center gap-1 rounded-full border border-dashed border-foreground/40 bg-foreground px-1.5 py-1 font-mono text-[11px] text-background shadow-xl">
      <button aria-label="Previous variant" onClick={() => go(-1)} className="grid h-7 w-7 place-items-center rounded-full hover:bg-background/15">
        <ChevronLeft className="h-4 w-4" aria-hidden />
      </button>
      <span className="px-2 whitespace-nowrap">
        PROTOTYPE {variants[i].key} · {variants[i].name}
        <span className="ml-2 hidden opacity-60 md:inline">⇧←/→</span>
      </span>
      <button aria-label="Next variant" onClick={() => go(1)} className="grid h-7 w-7 place-items-center rounded-full hover:bg-background/15">
        <ChevronRight className="h-4 w-4" aria-hidden />
      </button>
      <button aria-label="Back to the real page" onClick={exit} className="grid h-7 w-7 place-items-center rounded-full hover:bg-background/15">
        <X className="h-3.5 w-3.5" aria-hidden />
      </button>
    </div>
  );
}

// PrototypeBadge marks an in-variant note to the reviewer.
export function ProtoNote({ children }: { children: React.ReactNode }) {
  return (
    <p className="border-b border-dashed border-border bg-muted/30 px-4 py-1.5 font-mono text-[10px] tracking-[0.12em] text-muted-foreground uppercase md:px-6">
      {children}
    </p>
  );
}
