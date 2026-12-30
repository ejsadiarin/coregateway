import { createContext, useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

// The sheet's own breakpoint, Tailwind's sm: below it the sheet is a
// drawer across the bottom; from it up, a card in the middle.
const phoneQuery = typeof window === "undefined" ? null : window.matchMedia("(max-width: 639px)");
const subscribePhone = (onChange: () => void) => {
  phoneQuery?.addEventListener("change", onChange);
  return () => phoneQuery?.removeEventListener("change", onChange);
};
export const useSheetIsPhone = () =>
  useSyncExternalStore(
    subscribePhone,
    () => phoneQuery?.matches ?? false,
    () => false,
  );

// Inside this, a phone's Back closes a BottomSheet as a swipe down does
// (coregateway#238). The Feed keeps one history entry for all it opens, so
// it stays outside.
export const SheetsCloseOnBack = createContext(false);

// Past this share of its height, a released drag dismisses the sheet.
export const CLOSE_THRESHOLD = 0.25;

// How long the sheet takes to leave: vaul's slide on a phone, the card's
// fade (app.css, sheet-fade-out) from sm up.
const exitMs = (phone: boolean, own?: number) =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : (own ?? (phone ? 500 : 170));

// useSheetClose gives a sheet's own buttons (Cancel, Done, a finished save)
// a close that plays the sheet's exit before onClose unmounts it. Callers
// mount a sheet only while it is open, so closing it at once would cut the
// animation off. Pass `open` to the BottomSheet and call `close`. exit is
// how long another kind of window takes to leave (CARD_EXIT), in ms.
export function useSheetClose(onClose: () => void, exit?: number): { open: boolean; close: () => void } {
  const phone = useSheetIsPhone();
  const [closing, setClosing] = useState(false);
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  });
  useEffect(() => {
    if (!closing) return;
    const t = window.setTimeout(() => latest.current(), exitMs(phone, exit));
    return () => window.clearTimeout(t);
  }, [closing, phone, exit]);
  return { open: !closing, close: useCallback(() => setClosing(true), []) };
}
