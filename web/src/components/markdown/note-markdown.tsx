import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { keepLineBreaks } from "@/lib/note-page";
import { noteProseClass } from "@/lib/markdown";
import { cn } from "@/lib/utils";

// NoteMarkdown is a note's text as it reads (#136): markdown with GitHub's
// additions (task lists, tables, strikethrough, bare links), each line kept
// on its own line as it was written. Raw HTML stays text. Links open in a
// new tab.

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow">
      {children}
    </a>
  ),
};

export function NoteMarkdown({ text, className }: { text: string; className?: string }) {
  return (
    <div className={cn(noteProseClass, className)}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
        {keepLineBreaks(text)}
      </ReactMarkdown>
    </div>
  );
}
