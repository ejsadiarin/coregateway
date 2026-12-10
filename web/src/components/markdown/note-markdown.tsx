import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { keepLineBreaks } from "@/lib/note-page";
import { noteProseClass } from "@/lib/markdown";
import { cn } from "@/lib/utils";

// NoteMarkdown is a note's text as it reads (#136): markdown with GitHub's
// additions (task lists, tables, strikethrough, bare links), each line kept
// on its own line as it was written. Raw HTML stays text. Links open in a
// new tab.

// A link or image into the page vault's own folder (attachments/x.webp,
// coregateway#166) points at no web address: the note shows those files
// with its attachments, so here a link is its words and an image is left
// out, never a broken picture or a link to nowhere.
const inVault = (url?: string) => !!url && !/^([a-z][a-z0-9+.-]*:|#|\/\/)/i.test(url);

const components: Components = {
  a: ({ href, children }) =>
    inVault(href) ? (
      <span>{children}</span>
    ) : (
      <a href={href} target="_blank" rel="noopener noreferrer nofollow">
        {children}
      </a>
    ),
  img: ({ src, alt }) => (typeof src === "string" && !inVault(src) ? <img src={src} alt={alt ?? ""} /> : null),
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
