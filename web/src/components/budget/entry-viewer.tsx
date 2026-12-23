import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTags } from "@/hooks/use-budget";
import { tagsOf, useEntries, useEntryTags, useKindCategories, useRules } from "@/hooks/use-ledger";
import type { Entry, LedgerKind } from "@/lib/ledger";
import { EntryDetails } from "./ledger/entry-details";
import { EntrySheet } from "./ledger/entry-sheet";

// EntryViewer opens one expense or income in the app's own sheets: its
// details, then its form if Edit is picked.
export function EntryViewer({ kind, id, onClose }: { kind: LedgerKind; id: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: entries = [] } = useEntries(kind);
  const { data: categories = [] } = useKindCategories(kind);
  const { data: rules = [] } = useRules(kind);
  const { data: tags = [] } = useTags();
  const tagIds = useEntryTags(kind);
  const [editing, setEditing] = useState<Entry | null>(null);
  const entry = entries.find((e) => e.id === id);
  if (editing) return <EntrySheet kind={kind} target={{ mode: "edit", entry: editing }} onClose={onClose} />;
  if (!entry) return null;
  return (
    <EntryDetails
      entry={entry}
      category={categories.find((c) => c.id === entry.categoryId)}
      tags={tagsOf(tagIds.get(entry.id), tags)}
      rule={rules.find((r) => r.id === entry.ruleId)}
      onClose={onClose}
      onEdit={() => setEditing(entry)}
      onOpenRule={(r) => navigate(`/dashboard/budget/${kind}s`, { state: { rule: r.id } })}
    />
  );
}
