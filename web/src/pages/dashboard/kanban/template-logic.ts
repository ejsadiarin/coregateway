import { useQuery } from "@tanstack/react-query";

import { fetchKanbanTemplates } from "@/lib/kanban";
import type { KanbanTemplate } from "@/types/kanban";

export const templatesKey = (boardId: string) => ["kanban", "board", boardId, "templates"] as const;

// useBoardTemplates is the board's card templates (coreban#58), by name.
export function useBoardTemplates(boardId: string, enabled = true) {
  return useQuery({
    queryKey: templatesKey(boardId),
    queryFn: () => fetchKanbanTemplates(boardId),
    enabled: enabled && !!boardId,
  });
}

// applyTemplate is what a composer holds once a template is picked: an
// empty title or description takes the template's; a typed title gets the
// template's in front (once), a typed description its text after; its
// labels join those already picked.
export function applyTemplate(
  t: Pick<KanbanTemplate, "title" | "description" | "labels">,
  current: { title: string; description: string; labelIds: string[] },
): { title: string; description: string; labelIds: string[] } {
  const title =
    current.title.trim() === ""
      ? t.title
      : t.title.trim() !== "" && !current.title.startsWith(t.title.trimEnd())
        ? t.title + current.title
        : current.title;
  const description =
    current.description.trim() === ""
      ? t.description
      : t.description.trim() !== "" && !current.description.includes(t.description.trim())
        ? `${current.description.trimEnd()}\n\n${t.description}`
        : current.description;
  const labelIds = [...current.labelIds];
  for (const l of t.labels) if (!labelIds.includes(l.id)) labelIds.push(l.id);
  return { title, description, labelIds };
}
