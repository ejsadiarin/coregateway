import { createContext } from "react";

// What the bar's + is adding, for the sheets that arrive after it.
export type Adding = "expense" | "card" | null;
export const AddingContext = createContext<{ adding: Adding; done: () => void }>({ adding: null, done: () => {} });
