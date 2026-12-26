import { useLayoutEffect, useRef, useState } from "react";

// useSize is an element's width and height in pixels, kept as they change,
// for a drawing whose strokes and letters mustn't stretch with it.
export function useSize<T extends HTMLElement>(firstWidth: number, firstHeight: number) {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: firstWidth, h: firstHeight });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => setSize({ w: el.clientWidth || firstWidth, h: el.clientHeight || firstHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [firstWidth, firstHeight]);
  return [ref, size] as const;
}
