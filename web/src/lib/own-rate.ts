// The owner's own conversion of a record in another currency (corefinance
// ADR-0007): what a money changer gave, or what a card charged. They set the
// pesos or the rate, and the other follows.

// OwnConversion is what a write sends; empty goes back to CORE's rate.
export type OwnConversion = { amount_php: number } | { rate: number } | Record<string, never>;

// OwnDraft is the one the owner typed in the entry sheet, as typed.
export interface OwnDraft {
  by: "pesos" | "rate";
  text: string;
}

const round = (n: number, places: number) => Number(`${Math.round(Number(`${n}e${places}`))}e-${places}`);
const parse = (text: string) => Number(text.replace(/,/g, ""));

// ownConversionOf is a draft as a write sends it, or undefined for one that
// isn't a number above 0 (an emptied field is CORE's rate again).
export function ownConversionOf(draft: OwnDraft | null): OwnConversion | undefined {
  const n = draft ? parse(draft.text) : 0;
  if (!draft || !(n > 0) || !Number.isFinite(n)) return undefined;
  const value = round(n, draft.by === "pesos" ? 2 : 8);
  if (!(value > 0)) return undefined;
  return draft.by === "pesos" ? { amount_php: value } : { rate: value };
}

// ownAmounts is what amount comes to at an own conversion, worked out as
// corefinance does: given pesos stay exactly as they are.
export function ownAmounts(amount: number, own: OwnConversion | undefined | null): { pesos: number; rate: number } | undefined {
  if (!own || !(amount > 0)) return undefined;
  if ("amount_php" in own) return { pesos: own.amount_php, rate: round(own.amount_php / amount, 8) };
  if ("rate" in own) return { pesos: round(amount * own.rate, 2), rate: own.rate };
  return undefined;
}

// keepRate is a draft after the amount changes: pesos typed for the old
// amount become the rate they gave, as corefinance keeps it.
export function keepRate(draft: OwnDraft | null, oldAmount: number): OwnDraft | null {
  if (draft?.by !== "pesos") return draft;
  const was = ownAmounts(oldAmount, ownConversionOf(draft));
  return was ? { by: "rate", text: String(was.rate) } : draft;
}

// ownRecordFields are the fields a record with an own conversion will have
// once corefinance saves it, for showing it until then.
export function ownRecordFields(amount: number, date: string, own: unknown): Record<string, unknown> {
  const at = ownAmounts(amount, own as OwnConversion | undefined);
  return at ? { amount_php: at.pesos, exchange_rate: at.rate, rate_date: date, own_rate: true } : {};
}
