import type { CardDates } from "@/lib/card-dates";

// What was typed into New card and not created (coregateway#296): closing
// the composer, by Escape or a tap outside, keeps it for the next time it
// opens. It lasts until the page is loaded again or the account signs out.
export interface CardDraft {
  title: string;
  description: string;
  dates: CardDates | null;
  labelIds: string[];
}

const drafts = new Map<string, CardDraft>();

export const readCardDraft = (key: string | undefined): CardDraft | undefined => (key ? drafts.get(key) : undefined);

// saveCardDraft keeps a draft, or drops it once there are no words in it:
// a date alone is nothing to come back to.
export function saveCardDraft(key: string | undefined, draft: CardDraft) {
  if (!key) return;
  if (draft.title.trim() || draft.description.trim()) drafts.set(key, draft);
  else drafts.delete(key);
}

export const clearCardDrafts = () => drafts.clear();
