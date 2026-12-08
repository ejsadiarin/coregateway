import { apiBaseUrl } from "@/lib/api";

// Conflict copies (coreban#61): when two edits of a note's text, made from
// the same text, changed the same lines, one became the text and the other
// was kept as a new note, its conflict copy. Archiving a copy is how it is
// dealt with: only copies still in the Feed are listed.

export interface NoteConflict {
  copy_id: string;
  of_id: string;
  made_at: string;
  first_line: string;
}

export const noteConflictsKey = ["coreban", "note-conflicts"];

export async function fetchNoteConflicts(): Promise<NoteConflict[]> {
  const res = await fetch(`${apiBaseUrl}/api/coreban/notes/conflicts`, { credentials: "include" });
  if (!res.ok) throw new Error("Couldn't load conflict copies");
  return res.json();
}
