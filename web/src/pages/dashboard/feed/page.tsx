import { InPesos } from "@/components/budget/in-pesos";
import { type DragEvent, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useEntries, useEntryTags, useKindCategories, useRules, useToggleSkip } from "@/hooks/use-ledger";
import { canSkip, entryOf, paidShareIncomes, sharesOf, shareTotals } from "@/lib/ledger";
import { SharesChecklist } from "@/components/budget/ledger/shares-checklist";
import { withQueuedShares } from "@/lib/outbox-shares";
import { budgetChips } from "@/lib/feed-rail";
import { CategoryChip, RuleChip, StatusChip, TagChip } from "@/components/budget/ledger/chips";
import { FeedRail } from "./feed-rail";
import { LinkPreviews } from "./link-previews";
import { useDictation } from "@/hooks/use-dictation";
import { flushSync } from "react-dom";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { onComposeNote } from "@/lib/compose-note";
import { useInfiniteQuery, useIsRestoring, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Archive,
  ArrowLeftRight,
  BanknoteArrowUp,
  BellRing,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileMinus,
  FilePlus2,
  FileText,
  MessageSquareText,
  Mic,
  MoreHorizontal,
  Clock,
  Paperclip,
  Camera,
  Images,
  Pencil,
  Pin,
  PinOff,
  Plus,
  ReceiptText,
  Reply,
  Search,
  SendHorizontal,
  SquareKanban,
  SkipForward,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import {
  appendNote,
  archivePrompt,
  canErase,
  copyText,
  dayKey,
  dayNet,
  recordStatus,
  deleteRecordPrompt,
  feedDays,
  deleteNote,
  editNoteText,
  enterSends,
  feedNotes,
  fetchFeed,
  isFeedData,
  linkKindName,
  linkSummary,
  MAX_NOTE_LENGTH,
  noteLimit,
  MAX_PAGE_LENGTH,
  noteCopyText,
  notePreview,
  noteTime,
  feedKey,
  noteKey,
  postNote,
  removeNote,
  replaceNote,
  saveSnapshot,
  searchFeed,
  setNoteArchived,
  setNotePage,
  setNotePinned,
  withPinnedNote,
  type FeedData,
} from "@/lib/feed";
import { budgetRecordOf, deleteBudgetRecord, forgetBudgetRecord, isBudgetLink } from "@/lib/feed-records";
import type { Expense, Income } from "@/types/api";
import { budgetKeys, useTags } from "@/hooks/use-budget";
import type { FeedFilter, Note, NoteLink } from "@/types/feed";
import { syncAllBudgetNotes } from "@/lib/budget-sync";
import { formatBytes, formatPeso } from "@/lib/format";
import { useBudgetRecords, type CategoryName } from "./use-budget-records";
import { useBudgetSearch } from "./use-budget-search";
import { MAX_SEARCH_LENGTH, MAX_SEARCH_RECORDS, searchSavedNotes } from "@/lib/feed-search";
import { useOnline } from "@/hooks/use-online";
import { useIsDesktop } from "@/hooks/use-is-desktop";
import { useIsPhone } from "@/hooks/use-is-phone";
import { useTouchDevice } from "@/hooks/use-touch-device";
import { useAuth } from "@/contexts/auth-context";
import { useOutbox } from "@/contexts/outbox-context";
import { primary, type OutboxItem } from "@/lib/outbox";
import {
  NOTE_EDIT_KINDS,
  nextSeq,
  noteBody,
  noteItem,
  queuedNote,
  queuedNotes,
  reworded,
  withQueued,
} from "@/lib/outbox-notes";
import { waitingRecordNotes } from "@/lib/outbox-records";
import { uploadProgress } from "@/lib/outbox-files";
import {
  noteArchivedItem,
  noteDeletedItem,
  notePageItem,
  notePinnedItem,
  noteSnapshotItem,
  noteTextItem,
  recordDeletedItem,
  type EditShows,
} from "@/lib/outbox-edits";
import { OutboxCount, RefusedActions, type QueueActions } from "./outbox-list";
import { ExchangeDialog } from "@/components/exchange/exchange-compare";
import { AttachmentGrid, AttachmentViewer, UploadTray } from "./attachments";
import { useUploads } from "./use-uploads";
import { useFileUrls } from "./use-file-urls";
import { QuoteBlock, ReplyBar, SwipeToReply } from "./reply";
import { ATTACH_ACCEPT, ATTACH_MEDIA_ACCEPT, MAX_ATTACHMENTS } from "@/lib/attachments";
import { takeSharedFiles } from "@/lib/shared-files";
import { cn } from "@/lib/utils";
import { feedExcerpt, pageTitle } from "@/lib/note-page";
import { SelectionPill } from "@/components/ui/selection-pill";
import { AnimatePresence, motion } from "motion/react";
import { EnterItem } from "@/components/ui/enter-item";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MarkdownEditor, type MarkdownEditorHandle } from "@/components/markdown/markdown-editor";
import { NoteMarkdown } from "@/components/markdown/note-markdown";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  BudgetDialog,
  CardDialog,
  type BudgetDialogState,
  type CardDialogState,
} from "./record-dialogs";
import { ReminderDialog, type ReminderDialogState } from "@/pages/dashboard/kanban/reminders";
import { CardOpener, type CardRef } from "@/pages/dashboard/kanban/card-opener";
import { useBackCloses } from "@/hooks/use-back-closes";
import { DueChip, LabelPill } from "@/pages/dashboard/kanban/kanban-ui";
import { formatDue, isOverdue, wallNowIn } from "@/lib/kanban-schedule";
import { useUserTimezone } from "@/hooks/use-user-timezone";
import { newId } from "@/lib/new-id";


// hasFocus is whether that note editor is the one being written in. Focus on
// the page itself counts: it rests there as the note's menu closes.
const hasFocus = (editor: Element) =>
  editor.contains(document.activeElement) || document.activeElement === document.body;

// useKeepInView scrolls a note's editor into view as it opens, and again
// as the phone's keyboard comes up and shrinks the Feed under it
// (coregateway#237): the page is laid out with interactive-widget=
// resizes-content, so the keyboard is a resize. It stops once focus leaves
// the editor, so a scroll of the owner's own isn't undone.
function useKeepInView(ref: React.RefObject<HTMLElement | null>, active: boolean) {
  useEffect(() => {
    if (!active) return;
    const show = () => {
      const el = ref.current;
      if (!el || !hasFocus(el)) return;
      // Whole if it fits where the Feed scrolls; else its start at the top,
      // where the text begins ("nearest" does nothing for a taller one).
      let box: Element | null = el.parentElement;
      while (box && !/(auto|scroll)/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
      const room = box ? box.getBoundingClientRect().height : window.innerHeight;
      el.scrollIntoView({ block: el.getBoundingClientRect().height > room ? "start" : "nearest", behavior: "smooth" });
    };
    const frame = requestAnimationFrame(show);
    const vv = window.visualViewport;
    window.addEventListener("resize", show);
    vv?.addEventListener("resize", show);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", show);
      vv?.removeEventListener("resize", show);
    };
  }, [ref, active]);
}

// A note's text as it reads: its markdown rendered, links opening in a
// new tab, never fetched to preview them (#136).
function NoteText({ text, className }: { text: string; className?: string }) {
  return <NoteMarkdown text={text} className={className} />;
}

// PageCard is a note made a page (#134) as the Feed shows it: what it says,
// as a note would, up to 4,000 characters (an admin's too: a page has its
// own screen), a longer page cut there with "…"; then the way to open it.
// Its one column is held to the bubble's width (grid-cols-1), so wide code
// or a wide table scrolls in place, not the whole Feed (#284).
function PageCard({ note, className }: { note: Note; className?: string }) {
  const excerpt = feedExcerpt(note.text, MAX_NOTE_LENGTH);
  const title = pageTitle(note.text.slice(0, 2000));
  return (
    <div className={cn("grid grid-cols-1 gap-1", className)}>
      <NoteText text={excerpt.text} />
      <Link
        to={`/dashboard/feed/pages/${note.id}`}
        state={{ back: "Feed" }}
        aria-label={`${excerpt.cut ? "Continue reading" : "Open page"}: ${title}`}
        className="inline-flex min-h-11 w-fit items-center gap-1.5 rounded-lg text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <FileText className="h-4 w-4" aria-hidden />
        {excerpt.cut ? "Continue reading" : "Open page"}
        <ChevronRight className="h-4 w-4" aria-hidden />
      </Link>
    </div>
  );
}

const linkIcons = { reminder: BellRing, card: SquareKanban, expense: ReceiptText, income: BanknoteArrowUp };

// Each kind of linked note has its own colour, down the bubble's left edge
// and on its icon, so a card, a reminder, money out and money in tell apart
// at a glance; a plain note has none. The same colours as elsewhere: a
// reminder's on the Calendar, money's on its amount.
const kindColor: Record<NoteLink["kind"], string> = {
  card: "var(--primary)",
  reminder: "var(--chart-4)",
  // Theme colours, so each scheme keeps them readable on its canvas.
  expense: "var(--chart-5)",
  income: "var(--chart-2)",
};
const edge = (link: NoteLink) => ({
  className: "border-l-[3px]",
  style: { borderLeftColor: kindColor[link.kind] },
});

// A linked note's record on one line: its icon, what it is, and when or
// where. A deleted record is muted and marked "(deleted)".
function LinkLine({ link, categoryName, className }: { link: NoteLink; categoryName?: CategoryName; className?: string }) {
  const { title, detail } = linkSummary(link, new Date().getFullYear(), categoryName);
  const Icon = linkIcons[link.kind];
  return (
    <span className={cn("flex min-w-0 items-start gap-2 text-left text-sm leading-relaxed", className)}>
      <Icon
        className="mt-0.5 h-4 w-4 shrink-0"
        style={link.deleted ? undefined : { color: kindColor[link.kind] }}
        aria-label={linkKindName[link.kind]}
      />
      <span className="min-w-0">
        <span className={cn("block break-words", link.deleted && "text-muted-foreground")}>{title}</span>
        {detail && (
          <span className="block font-mono text-[11px] tabular-nums tracking-wide text-muted-foreground">{detail}</span>
        )}
      </span>
    </span>
  );
}

// A live card on its note: where it is, then its labels, due and the
// first line of its description, as it shows on its board.
function CardLine({ link, categoryName }: { link: NoteLink; categoryName?: CategoryName }) {
  const zone = useUserTimezone().data?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const c = link.kind === "card" && !link.deleted ? link.card : undefined;
  const labels = c?.labels ?? [];
  // A timed due comes in UTC: shown on the owner's wall clock.
  const due = c?.due && ("at" in c.due ? { at: wallNowIn(new Date(c.due.at), zone), start: c.due.start } : c.due);
  const now = new Date();
  const dueLabel =
    c?.due && due
      ? {
          text: due.start ? formatDue(due, now.getFullYear()) : `Due ${formatDue(due, now.getFullYear())}`,
          overdue: c.status !== "done" && isOverdue(c.due, now, zone),
        }
      : null;
  const firstLine = c?.description?.trim().split("\n")[0];
  return (
    <span className="grid min-w-0 gap-1.5">
      <LinkLine link={link} categoryName={categoryName} />
      {(labels.length > 0 || dueLabel) && (
        <span className="flex flex-wrap items-center gap-1 pl-6" aria-hidden>
          {labels.map((l) => (
            <LabelPill key={l.id} label={l} />
          ))}
          {dueLabel && <DueChip text={dueLabel.text} overdue={dueLabel.overdue} />}
        </span>
      )}
      {firstLine && <span className="line-clamp-2 pl-6 text-left text-xs text-muted-foreground">{firstLine}</span>}
    </span>
  );
}

// A live expense or income on its note: what it was, the signed amount,
// and its category, whether a rule made it, and a status other than
// posted.
function BudgetLine({ link, categoryName }: { link: NoteLink; categoryName?: CategoryName }) {
  const r = isBudgetLink(link) ? budgetRecordOf(link) : undefined;
  const kind = link.kind === "income" ? "income" : "expense";
  // The same queries as the Expenses and Incomes pages, so a record's chips
  // match its ledger row and are rarely fetched again.
  const rules = useRules(kind).data;
  const categories = useKindCategories(kind).data;
  const tagIds = useEntryTags(kind);
  const tags = useTags().data;
  const outboxItems = useOutbox().items;
  const ctx = useMemo(
    () => ({
      ruleById: new Map((rules ?? []).map((x) => [x.id, x])),
      categoryById: new Map((categories ?? []).map((c) => [c.id, c])),
      tagById: new Map((tags ?? []).map((t) => [t.id, t])),
      tagIds,
    }),
    [rules, categories, tags, tagIds],
  );
  if (!r) return <LinkLine link={link} categoryName={categoryName} />;
  const status = recordStatus(r);
  const chips = budgetChips({ ...r, status }, ctx);
  const income = link.kind === "income";
  const Icon = linkIcons[link.kind];
  const muted = status !== "posted";
  // A fronted bill reads as what it cost the owner: the bill less the
  // shares paid back, with the bill beside it once any are (corefinance#35).
  const served = !income && "expense_date" in r ? (sharesOf(r) ?? []) : [];
  // Ticks still waiting to send count already.
  const shares = withQueuedShares(served, outboxItems, r.id);
  const { paidBack, ownerCost } = shareTotals(Number(r.amount), shares);
  return (
    <span className={cn("block min-w-0 text-left", muted && "opacity-60")}>
      <span className="flex min-w-0 items-start gap-2 text-sm leading-relaxed">
        <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: kindColor[link.kind] }} aria-label={linkKindName[link.kind]} />
        <span className="min-w-0 break-words">{r.description || linkKindName[link.kind]}</span>
        <span
          className={cn(
            "ml-auto shrink-0 pl-3 font-mono tabular-nums",
            // Money in green, money out a soft red, so either reads at a glance.
            income ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-300",
            muted && "line-through",
          )}
        >
          {paidBack > 0 && (
            <span className="block text-right text-[11px] text-muted-foreground line-through">
              {formatPeso(r.amount, r.currency)}
            </span>
          )}
          {income ? "+" : "−"}
          {formatPeso(paidBack > 0 ? ownerCost : r.amount, r.currency)}
          {paidBack === 0 && <InPesos currency={r.currency} php={r.amount_php} />}
        </span>
      </span>
      {(chips.category || chips.rule || chips.tags.length > 0 || chips.status) && (
        <span className="mt-2 flex flex-wrap items-center justify-end gap-1.5">
          <CategoryChip category={chips.category} icon />
          {chips.rule && <RuleChip>{chips.rule}</RuleChip>}
          {chips.tags.map((t) => (
            <TagChip key={t.id} tag={t} />
          ))}
          {chips.status && <StatusChip status={chips.status} />}
        </span>
      )}
    </span>
  );
}

// The composer's slash commands, each opening what its quick action does.
type SlashCommand = { name: "card" | "remind" | "budget" | "fx"; hint: string; icon: typeof Plus; color: string };
const slashCommands: SlashCommand[] = [
  { name: "card", hint: "Make a card", icon: SquareKanban, color: "var(--primary)" },
  { name: "remind", hint: "Set a reminder", icon: BellRing, color: "var(--chart-4)" },
  { name: "budget", hint: "Log an expense or income", icon: Wallet, color: "var(--chart-5)" },
  { name: "fx", hint: "Exchange rates", icon: ArrowLeftRight, color: "var(--muted-foreground)" },
];

// useEnterToSend gives a note's editor its keys: Enter sends on a
// desktop and types a line break on a touch device (see enterSends), with
// the on-screen key labelled to match; Escape runs onEscape, if given.
function useEnterToSend(send: () => void, onEscape?: () => void) {
  const touch = useTouchDevice();
  return {
    enterKeyHint: touch ? ("enter" as const) : ("send" as const),
    onKey: (e: KeyboardEvent): boolean => {
      if (e.key === "Escape" && onEscape) {
        onEscape();
        return true;
      }
      if (!enterSends(e, touch)) return false;
      send();
      return true;
    },
  };
}

// What a live note's menu and taps can do.
interface NoteActions {
  // Starts a reply to the note in the composer.
  reply: () => void;
  // Goes to the note a reply quotes; undefined when it has none to go to.
  jumpToQuote?: () => void;
  // The Feed is on its way to that note.
  quoteJumping: boolean;
  // Copies the note; resolves true once it is on the clipboard.
  copy: () => Promise<boolean>;
  saveText: (text: string, done: () => void) => void;
  makeReminder: () => void;
  makeCard: () => void;
  openRecord: () => void;
  archive: () => void;
  // Pins the note, or unpins it.
  togglePin: () => void;
  // Makes the note a page and opens it, or makes it a plain note again.
  togglePage: () => void;
  // Opens the note's page.
  openPage: () => void;
  // Deletes a live expense or income from corefinance; its note stays,
  // marked deleted (coreban ADR-0006).
  deleteRecord: () => void;
  // Skips a rule entry for its date alone, or undoes that; undefined for
  // a note that isn't a live rule entry.
  toggleSkip?: { skipped: boolean; run: () => void };
  erase: () => void;
}

// CopyItem copies without closing the menu at once: its icon turns into a
// check where the eye already is, then the menu closes. (After ui-moments'
// Copy Button.) A failed copy closes it straight away; the Feed says why.
function CopyItem({ className, copy, close }: { className: string; copy: () => Promise<boolean>; close: () => void }) {
  const [copied, setCopied] = useState(false);
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  });
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => closeRef.current(), 700);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <DropdownMenuItem
      className={className}
      onSelect={(e) => {
        e.preventDefault();
        if (copied) return;
        void copy().then((ok) => (ok ? setCopied(true) : close()));
      }}
    >
      <span className="relative h-4 w-4" aria-hidden>
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={copied ? "check" : "copy"}
            className="absolute inset-0"
            initial={{ opacity: 0, scale: 0.6 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
          >
            {copied ? <Check className="h-4 w-4 text-[var(--chart-2)]" /> : <Copy className="h-4 w-4" />}
          </motion.span>
        </AnimatePresence>
      </span>
      {copied ? "Copied" : "Copy"}
    </DropdownMenuItem>
  );
}

function NoteMenu({ note, actions, onEditText }: { note: Note; actions: NoteActions; onEditText: () => void }) {
  const link = note.link;
  // Reply leaves focus in the composer, not back on this menu's button.
  const replying = useRef(false);
  const item = "min-h-11 gap-2";
  // A note with attachments stays a plain note, and Copy copies text only.
  const convertible = !link && !note.attachments?.length;
  const copyable = !!link || note.text !== "";
  const [open, setOpen] = useState(false);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Note actions">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        onCloseAutoFocus={(e) => {
          if (!replying.current) return;
          replying.current = false;
          e.preventDefault();
          actions.reply();
        }}
      >
        <DropdownMenuItem className={item} onSelect={() => (replying.current = true)}>
          <Reply className="h-4 w-4" aria-hidden />
          Reply
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {convertible && (
          <>
            <DropdownMenuItem className={item} onSelect={actions.makeReminder}>
              <BellRing className="h-4 w-4" aria-hidden />
              Make reminder
            </DropdownMenuItem>
            <DropdownMenuItem className={item} onSelect={actions.makeCard}>
              <SquareKanban className="h-4 w-4" aria-hidden />
              Make card
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {copyable && (
          <CopyItem className={item} copy={actions.copy} close={() => setOpen(false)} />
        )}
        {!link && (
          <DropdownMenuItem className={item} onSelect={note.page_made_at ? actions.openPage : onEditText}>
            <Pencil className="h-4 w-4" aria-hidden />
            {note.attachments?.length ? "Edit caption" : "Edit text"}
          </DropdownMenuItem>
        )}
        {link && !link.deleted && (
          <DropdownMenuItem className={item} onSelect={actions.openRecord}>
            <Pencil className="h-4 w-4" aria-hidden />
            Edit {link.kind}
          </DropdownMenuItem>
        )}
        {actions.toggleSkip && (
          <DropdownMenuItem className={item} onSelect={actions.toggleSkip.run}>
            <SkipForward className="h-4 w-4" aria-hidden />
            {actions.toggleSkip.skipped ? "Undo skip" : "Skip this date"}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem className={item} onSelect={actions.togglePin}>
          {note.pinned_at ? <PinOff className="h-4 w-4" aria-hidden /> : <Pin className="h-4 w-4" aria-hidden />}
          {note.pinned_at ? "Unpin" : "Pin"}
        </DropdownMenuItem>
        {!link && note.page_made_at && (
          <DropdownMenuItem className={item} onSelect={actions.openPage}>
            <FileText className="h-4 w-4" aria-hidden />
            Open page
          </DropdownMenuItem>
        )}
        {!link && note.text !== "" && (
          <DropdownMenuItem className={item} onSelect={actions.togglePage}>
            {note.page_made_at ? (
              <FileMinus className="h-4 w-4" aria-hidden />
            ) : (
              <FilePlus2 className="h-4 w-4" aria-hidden />
            )}
            {note.page_made_at ? "Remove page" : "Make a page"}
          </DropdownMenuItem>
        )}
        {isBudgetLink(link) && !link.deleted ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className={`${item} text-destructive focus:text-destructive`}
              onSelect={actions.deleteRecord}
            >
              <Trash2 className="h-4 w-4" aria-hidden />
              Delete {link.kind}
            </DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem className={item} onSelect={actions.archive}>
            <Archive className="h-4 w-4" aria-hidden />
            Archive
          </DropdownMenuItem>
        )}
        {canErase(note) && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem className={`${item} text-destructive focus:text-destructive`} onSelect={actions.erase}>
              <Trash2 className="h-4 w-4" aria-hidden />
              Permanently delete
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

// How the chat box's parts move between one line and two rows (#198).
const boxMotion = { type: "spring", stiffness: 520, damping: 42, mass: 0.8 } as const;

const bubble =
  "min-w-0 max-w-[85%] rounded-xl border border-border bg-card px-3 py-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]";

function NoteTime({ note, className, waiting }: { note: Note; className?: string; waiting?: boolean }) {
  return (
    <time
      dateTime={note.posted_at}
      className={cn(
        "mt-1 block font-mono text-[9px] uppercase tabular-nums tracking-[0.12em] text-muted-foreground/80",
        className,
      )}
    >
      {waiting && (
        <>
          <Clock className="mr-1 inline h-3 w-3 align-[-2px]" aria-hidden />
          <span className="sr-only">Waiting to send, </span>
        </>
      )}
      {noteTime(note.posted_at)}
    </time>
  );
}

// UploadProgress is a queued note's photos and videos on their way up:
// bytes sent of the whole note (coregateway#106). A refused note says so
// in RefusedActions instead.
function UploadProgress({ item }: { item: OutboxItem }) {
  const { uploaded } = useOutbox();
  if (!item.files?.length || item.state === "refused") return null;
  const { done, total } = uploadProgress(item, uploaded[item.key]);
  if (total === 0 || done >= total) return null;
  return (
    <p className="mt-1 font-mono text-[10px] uppercase tabular-nums tracking-[0.12em] text-muted-foreground">
      Uploading {formatBytes(done)} / {formatBytes(total)}
    </p>
  );
}

function LiveNote({
  note,
  actions,
  saving,
  categoryName,
  queued,
}: {
  note: Note;
  actions: NoteActions;
  saving: boolean;
  categoryName: CategoryName;
  // Set while the note is in the Outbox queue: it can be replied to, but
  // its other actions wait until coreban has it.
  queued?: OutboxItem;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [viewing, setViewing] = useState<number | null>(null);
  const captioned = (note.attachments?.length ?? 0) > 0;
  const save = () => {
    if (draft === null || saving) return;
    if (draft.trim() === note.text) return setDraft(null);
    actions.saveText(draft, () => setDraft(null));
  };
  const keys = useEnterToSend(save, () => setDraft(null));
  const editorRef = useRef<HTMLDivElement>(null);
  useKeepInView(editorRef, draft !== null);

  if (draft !== null) {
    return (
      <div ref={editorRef} data-note-editor className="ml-auto grid w-full max-w-[85%] scroll-mb-3 scroll-mt-3 gap-2">
        <MarkdownEditor
          value={draft}
          onChange={setDraft}
          {...keys}
          label={captioned ? "Caption" : "Note text"}
          className="min-h-11"
          contentClassName="max-h-60 overflow-auto"
          autoFocus
        />
        <div className="flex justify-end gap-2">
          <Button variant="ghost" className="min-h-11" onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button className="min-h-11" onClick={save} disabled={saving || (!captioned && !draft.trim())}>
            Save
          </Button>
        </div>
      </div>
    );
  }

  const link = note.link;
  const quote = note.reply_to && (
    <QuoteBlock
      quote={note.reply_to}
      categoryName={categoryName}
      onJump={actions.jumpToQuote}
      jumping={actions.quoteJumping}
    />
  );
  // A linked note's bubble is a button; a quote, itself a button, sits
  // above it rather than inside.
  const recordLine =
    link &&
    (isBudgetLink(link) ? (
      <BudgetLine link={link} categoryName={categoryName} />
    ) : link.kind === "card" ? (
      <CardLine link={link} categoryName={categoryName} />
    ) : (
      <LinkLine link={link} categoryName={categoryName} />
    ));
  const recordTime = link && (note.origin !== "budget" || queued) && (
    <NoteTime note={note} waiting={queued?.state === "waiting"} className="text-right" />
  );
  const recordLines = (
    <>
      {recordLine}
      {recordTime}
    </>
  );
  // An expense fronted for others shows its shares under it, to tick off as
  // people pay (corefinance#35). A checkbox can't sit in the bubble's
  // button, so that bubble is a box holding both.
  const shared = link?.kind === "expense" && !link.deleted && link.expense ? link.expense : undefined;
  const shares = (shared && sharesOf(shared)) ?? [];
  return (
    <div className="group flex items-start justify-end gap-1">
      {/* Beside the note, top down: pinned, then a page (#134). */}
      {(note.pinned_at || (!link && note.page_made_at)) && (
        <div className="mt-2 flex shrink-0 flex-col items-center gap-1.5">
          {note.pinned_at && (
            <Pin className="h-3.5 w-3.5 rotate-45 text-muted-foreground" role="img" aria-label="Pinned" />
          )}
          {!link && note.page_made_at && (
            <span
              className="grid h-5 w-5 place-items-center rounded-md border border-primary/60 text-primary"
              role="img"
              aria-label="Page"
            >
              <FileText className="h-3 w-3" aria-hidden />
            </span>
          )}
        </div>
      )}
      {link ? (
        link.deleted && isBudgetLink(link) ? (
          // A deleted expense or income: one muted line, its last content.
          <div className="min-w-0 max-w-[85%] truncate rounded-lg border border-dashed border-border px-3 py-1.5 text-xs text-muted-foreground">
            {linkSummary(link, new Date().getFullYear(), categoryName).title}
          </div>
        ) : link.deleted ? (
          <div className={bubble}>
            {quote}
            <LinkLine link={link} categoryName={categoryName} />
            <NoteTime note={note} className="text-right" />
          </div>
        ) : shared && shares.length > 0 ? (
          <div className={cn(bubble, "grid grid-cols-1 gap-2", edge(link).className)} style={edge(link).style}>
            {quote}
            <button type="button" onClick={actions.openRecord} className="block w-full text-left">
              {recordLine}
            </button>
            <SharesChecklist
              compact
              expenseId={shared.id}
              amount={Number(shared.amount)}
              currency={shared.currency}
              shares={shares}
            />
            {recordTime}
          </div>
        ) : quote ? (
          <div className={cn(bubble, edge(link).className)} style={edge(link).style}>
            {quote}
            <button type="button" onClick={actions.openRecord} className="block w-full text-left">
              {recordLines}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={actions.openRecord}
            className={cn(bubble, "text-left transition-colors hover:bg-muted/40", edge(link).className)}
            style={edge(link).style}
          >
            {recordLines}
          </button>
        )
      ) : (
        <div className={cn(bubble, note.attachments?.length && "w-full p-1.5 pb-2")}>
          {quote}
          {note.attachments?.length ? (
            <AttachmentGrid attachments={note.attachments} onOpen={setViewing} />
          ) : null}
          {note.text &&
            (note.page_made_at ? (
              <PageCard note={note} className={cn(note.attachments?.length && "px-1.5 pt-1.5")} />
            ) : (
              <>
                <NoteText text={note.text} className={cn(note.attachments?.length && "px-1.5 pt-1.5")} />
                <LinkPreviews text={note.text} className={cn(note.attachments?.length && "px-1.5")} />
              </>
            ))}
          <NoteTime
            note={note}
            waiting={queued?.state === "waiting"}
            className={cn("text-right", note.attachments?.length && "px-1.5")}
          />
          {queued?.files?.length ? <UploadProgress item={queued} /> : null}
        </div>
      )}
      {captioned && (
        <AttachmentViewer
          attachments={note.attachments!}
          index={viewing}
          onIndex={setViewing}
          onClose={() => setViewing(null)}
        />
      )}
      {/* A mouse has no swipe: hovering shows Reply beside the menu. */}
      <Button
        variant="ghost"
        size="icon"
        className="hidden h-11 w-11 shrink-0 opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:inline-flex"
        aria-label="Reply"
        onClick={actions.reply}
      >
        <Reply className="h-4 w-4" />
      </Button>
      {queued ? (
        // Holds the menu's place so a waiting note lines up with the rest.
        <span className="h-11 w-11 shrink-0" aria-hidden />
      ) : (
        <NoteMenu note={note} actions={actions} onEditText={() => setDraft(note.text)} />
      )}
    </div>
  );
}

// LiveNoteRow is a live note that a finger can swipe left to reply to.
function LiveNoteRow({
  queueActions,
  ...props
}: {
  note: Note;
  actions: NoteActions;
  saving: boolean;
  categoryName: CategoryName;
  queued?: OutboxItem;
  queueActions: QueueActions;
}) {
  return (
    <>
      <SwipeToReply onReply={props.actions.reply}>
        <LiveNote {...props} />
      </SwipeToReply>
      {props.queued?.state === "refused" && <RefusedActions item={props.queued} actions={queueActions} />}
    </>
  );
}

// An archived note stays in its place, collapsed. Opening it shows its
// last content, with Restore and Permanently delete.
function ArchivedNote({
  note,
  onRestore,
  onDelete,
  restoring,
  categoryName,
}: {
  note: Note;
  onRestore: () => void;
  onDelete: () => void;
  restoring: boolean;
  categoryName: CategoryName;
}) {
  const [open, setOpen] = useState(false);
  const [viewing, setViewing] = useState<number | null>(null);
  const preview = notePreview(note, new Date().getFullYear(), categoryName);
  return (
    <div className="ml-auto w-full max-w-[85%] rounded-xl border border-dashed border-border">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-muted-foreground"
      >
        <Archive className="h-4 w-4 shrink-0" aria-hidden />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em]">Archived</span>
        <span className="min-w-0 flex-1 truncate text-sm">{!open && preview}</span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="border-t border-border px-3 pb-2 pt-2">
          {note.link ? (
            <LinkLine link={note.link} categoryName={categoryName} className="text-muted-foreground" />
          ) : (
            <>
              {note.attachments?.length ? (
                <>
                  <AttachmentGrid attachments={note.attachments} onOpen={setViewing} />
                  <AttachmentViewer
                    attachments={note.attachments}
                    index={viewing}
                    onIndex={setViewing}
                    onClose={() => setViewing(null)}
                  />
                </>
              ) : null}
              {note.text && <NoteText text={note.text} className="text-muted-foreground" />}
            </>
          )}
          <NoteTime note={note} />
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            {canErase(note) && (
              <Button variant="ghost" className="min-h-11 text-destructive hover:text-destructive" onClick={onDelete}>
                <Trash2 className="h-4 w-4" aria-hidden />
                Permanently delete
              </Button>
            )}
            <Button variant="outline" className="min-h-11" onClick={onRestore} disabled={restoring}>
              Restore
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function FeedPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [draft, setDraft] = useState("");
  // The note the composer's next post answers, if any.
  const [replyingTo, setReplyingTo] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [status, setStatus] = useState("");
  const [deleting, setDeleting] = useState<Note | null>(null);
  const [archiving, setArchiving] = useState<{ note: Note; prompt: string } | null>(null);
  const [reminderDialog, setReminderDialog] = useState<ReminderDialogState | null>(null);
  const [cardDialog, setCardDialog] = useState<CardDialogState | null>(null);
  const [budgetDialog, setBudgetDialog] = useState<BudgetDialogState | null>(null);
  // A card note's card, open in the card editor here.
  const [openCard, setOpenCard] = useState<CardRef | null>(null);
  const [exchangeOpen, setExchangeOpen] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const input = useRef<MarkdownEditorHandle>(null);
  const picker = useRef<HTMLInputElement>(null);
  const { isGuest, isAdmin, user } = useAuth();
  const uploads = useUploads(isAdmin);
  // How far the view sat from the bottom before older notes loaded above
  // it, so it stays on the same note; null scrolls to the newest note.
  const keepFromBottom = useRef<number | null>(null);
  const toBottom = useRef(true);
  // Held at the bottom, while budget records and images still load in and
  // grow the Feed, until the reader scrolls up or jumps.
  const heldAtBottom = useRef(false);

  // All notes, only the owner's own (plain, reminder, card), only the
  // budget's, or only pinned ones; each keeps its own pages.
  const [filter, setFilter] = useState<FeedFilter>("all");
  // Archived notes are hidden unless asked for (coreban ADR-0006).
  const [showArchived, setShowArchived] = useState(false);
  const filterGroup = useId();

  // The search box, when open, and what is typed in it. The Feed follows a
  // moment after typing stops; with nothing typed it is the whole Feed.
  const [query, setQuery] = useState<string | null>(null);
  const searchOpen = query !== null;
  const typed = (query ?? "").trim();
  const [settled, setSettled] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setSettled(typed), 300);
    return () => clearTimeout(t);
  }, [typed]);
  const term = typed && settled;
  const searching = term !== "";
  const budget = useBudgetSearch(term, searching && filter !== "notes");
  // Offline, a search covers only the notes saved on this device: the
  // Feed's own last-seen pages (ADR-0009 decision 7).
  const online = useOnline();
  const offlineSearch = searching && !online;

  const key = useMemo(
    () =>
      searching
        ? [...feedKey, "search", term, filter, showArchived, budget.records]
        : [...feedKey, filter, showArchived],
    [searching, term, filter, showArchived, budget.records],
  );
  const feedQuery = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam }) =>
      searching
        ? searchFeed(term, budget.records, pageParam, filter, showArchived)
        : fetchFeed(pageParam, filter, showArchived),
    enabled: !budget.loading && !offlineSearch,
    // Each search is its own read, never kept as last-seen data.
    gcTime: searching ? 5 * 60_000 : undefined,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.older ?? undefined,
  });
  // The rail's pinned notes (#133), newest first: the Pinned view's pages,
  // shared with that view. Read only where the rail shows.
  const isDesktop = useIsDesktop();
  const pinnedQuery = useInfiniteQuery({
    queryKey: [...feedKey, "pinned", false],
    queryFn: ({ pageParam }) => fetchFeed(pageParam, "pinned", false),
    enabled: isDesktop,
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.older ?? undefined,
  });
  const { hasNextPage: morePinned, isFetchingNextPage: fetchingPinned, fetchNextPage: fetchMorePinned } = pinnedQuery;
  useEffect(() => {
    if (morePinned && !fetchingPinned) fetchMorePinned();
  }, [morePinned, fetchingPinned, fetchMorePinned]);
  const railPinned = useMemo(
    () => feedNotes(pinnedQuery.data).filter((n) => n.pinned_at && !n.archived_at).reverse(),
    [pinnedQuery.data],
  );
  // Re-read once the device's saved data is restored.
  const restoring = useIsRestoring();
  const saved = useMemo(() => {
    if (!offlineSearch || restoring) return [];
    const views = queryClient
      .getQueriesData<FeedData>({
        queryKey: feedKey,
        predicate: (q) => isFeedData(q.state.data) && q.queryKey[feedKey.length] !== "search",
      })
      .flatMap(([, data]) => (data ? [data] : []));
    return searchSavedNotes(views, term, { filter, withArchived: showArchived, records: budget.records });
  }, [offlineSearch, restoring, queryClient, term, filter, showArchived, budget.records]);
  // Notes in the Outbox queue show in their place, waiting to send, until
  // coreban has them (ADR-0009). They are plain notes: not in the Budget
  // view, and not in a search.
  const outbox = useOutbox();
  const [queueing, setQueueing] = useState(false);
  const [editingQueued, setEditingQueued] = useState<OutboxItem | null>(null);
  const queuedItems = useMemo(() => outbox.items.filter((i) => i.kind === "note"), [outbox.items]);
  const queuedEdits = useMemo(
    () =>
      outbox.items.filter(
        (i) => NOTE_EDIT_KINDS.has(i.kind),
      ),
    [outbox.items],
  );
  // What the count by the composer lists: notes, and records added here
  // or on the budget pages, without the parts that go with them.
  const queuedAll = useMemo(() => primary(outbox.items), [outbox.items]);
  const fileUrls = useFileUrls(queuedItems);
  const served = feedNotes(feedQuery.data);
  // A queued record shows its Feed note at once, where its sync will put
  // it (coregateway#102). It joins after the budget fill below: corefinance
  // doesn't have the record yet, so the read must not see it as deleted.
  const waiting = useMemo(
    () => (outbox.enabled ? waitingRecordNotes(outbox.items, served) : []),
    [outbox.enabled, outbox.items, served],
  );
  const waitingNotes = useMemo(() => waiting.map((w) => w.note), [waiting]);
  const feed = offlineSearch
    ? saved
    : searching || filter === "budget"
      ? served
      : withQueued(served, queuedNotes(queuedItems, served, fileUrls, queuedEdits));
  const { hasNextPage, isFetchingNextPage, fetchNextPage, isPending: feedPending } = feedQuery;
  const pageCount = feedQuery.data?.pages.length ?? 0;

  const update = (f: (data: FeedData | undefined) => FeedData | undefined) =>
    queryClient.setQueryData<FeedData>(key, f);
  // A changed or deleted note changes in every view that has it: the Feed
  // under a search, and its filters.
  const updateAll = (f: (data: FeedData | undefined) => FeedData | undefined) =>
    queryClient.setQueriesData<FeedData>({ queryKey: feedKey, predicate: (q) => isFeedData(q.state.data) }, f);

  const { notes: filled, categoryName } = useBudgetRecords(
    feed,
    key,
    (saved) => updateAll((d) => replaceNote(d, saved)),
    (id) => updateAll((d) => removeNote(d, id)),
  );
  // A queued record's note shows in All and Budget, where it will land; a
  // search and the Notes view stay plain notes.
  const notes =
    offlineSearch || searching || filter === "notes" ? filled : withQueued(filled, waitingNotes);
  // Its note has the record's own actions: Retry and Discard while it is
  // refused, a clock while it waits.
  const queuedById = useMemo(() => {
    const m = new Map(queuedItems.map((i) => [i.id, i]));
    for (const w of waiting) m.set(w.note.id, w.item);
    return m;
  }, [queuedItems, waiting]);
  // A note archived just now leaves the view at once, and one unpinned
  // just now leaves the Pinned view.
  const shown = useMemo(
    () => notes.filter((n) => (showArchived || !n.archived_at) && (filter !== "pinned" || n.pinned_at)),
    [notes, showArchived, filter],
  );
  const days = feedDays(shown);
  const bills = useEntries("expense").data;
  const paidBack = useMemo(() => paidShareIncomes(bills ?? []), [bills]);
  // Each note's place counted from the newest, so the bottom of the Feed,
  // where it opens, arrives first.
  const fromNewest = useMemo(() => {
    const ids = days.flatMap((d) => d.notes.map((n) => n.id));
    return new Map(ids.map((id, i) => [id, ids.length - 1 - i]));
  }, [days]);

  // Every budget record has a note on its own date (coreban ADR-0005):
  // opening the Feed sends coreban what corefinance holds, and re-reads
  // the Feed if that added or moved any.
  useEffect(() => {
    if (isGuest) return;
    syncAllBudgetNotes().then(
      (r) => {
        if (r.created || r.moved) queryClient.invalidateQueries({ queryKey: feedKey });
      },
      () => {},
    );
  }, [isGuest, queryClient]);

  // Tapping a day in the rail's calendar moves the Feed there, loading
  // older pages until that day (or the first day after it) is in. The jump
  // is instant: a smooth scroll could pass the top and load another page
  // mid-way, which keeps the view where the scroll had got to.
  const noteDays = useMemo(() => new Set(days.map((d) => d.key)), [days]);
  const [jumpTo, setJumpTo] = useState<string | null>(null);
  useEffect(() => {
    if (!jumpTo || feedPending) return;
    const oldest = days[0]?.key;
    if (hasNextPage && (!oldest || oldest > jumpTo)) {
      if (!isFetchingNextPage) fetchNextPage();
      return;
    }
    const target = days.find((d) => d.key >= jumpTo) ?? days[days.length - 1];
    heldAtBottom.current = false;
    if (target) document.getElementById(`feed-day-${target.key}`)?.scrollIntoView({ block: "start" });
    setJumpTo(null);
  }, [jumpTo, feedPending, days, hasNextPage, isFetchingNextPage, fetchNextPage]);

  // Tapping a reply's quote goes to the note it quotes (coregateway#79),
  // and a note in the rail to that note (#133): in the view shown when it
  // is there or, for a pinned note, the Pinned view; else in the whole
  // Feed, with archived notes shown if it is archived, loading
  // older pages until its day is in, then flashing it (.feed-landed).
  const [landed, setLanded] = useState<string | null>(null);
  const [jumpNote, setJumpNote] = useState<{ id: string; day: string } | null>(null);
  // On its way to a note, the Feed doesn't take hold of its bottom.
  const landing = useRef(false);
  landing.current = landed !== null || jumpNote !== null;
  const jumpToNote = (target: Note) => {
    const inView = days.some((d) => d.notes.some((n) => n.id === target.id));
    if (!inView) {
      if (searchOpen) setQuery(null);
      // The Pinned view holds every pinned note: it loads back to this one.
      const staysPinned = filter === "pinned" && !!target.pinned_at;
      if (filter !== "all" && !staysPinned) setFilter("all");
      if (target.archived_at && !showArchived) setShowArchived(true);
    }
    heldAtBottom.current = false;
    setActionError("");
    setJumpNote({ id: target.id, day: dayKey(target.posted_at) });
  };
  useEffect(() => {
    if (!jumpNote || feedPending) return;
    if (days.some((d) => d.notes.some((n) => n.id === jumpNote.id))) {
      heldAtBottom.current = false;
      scroller.current
        ?.querySelector(`[data-note-id="${CSS.escape(jumpNote.id)}"]`)
        ?.scrollIntoView({ block: "center" });
      setLanded(jumpNote.id);
      setJumpNote(null);
      return;
    }
    const oldest = days[0]?.key;
    if (hasNextPage && (!oldest || oldest >= jumpNote.day)) {
      if (!isFetchingNextPage) fetchNextPage();
      return;
    }
    setJumpNote(null);
    setActionError("Couldn't find that note in the Feed.");
  }, [jumpNote, feedPending, days, hasNextPage, isFetchingNextPage, fetchNextPage]);

  const toggleArchived = () => {
    toBottom.current = true;
    setShowArchived((v) => !v);
  };
  const pickFilter = (f: FeedFilter) => {
    toBottom.current = true;
    setFilter(f);
  };

  // Results, and the Feed after them, open on the newest note. This runs
  // before the layout effect below that does the scrolling.
  useLayoutEffect(() => {
    toBottom.current = true;
    keepFromBottom.current = null;
  }, [term]);
  const searchButton = useRef<HTMLButtonElement>(null);
  const closeSearch = () => {
    toBottom.current = true;
    setQuery(null);
  };
  const pickDay = (date: string) => {
    setQuery(null);
    setJumpTo(date);
  };

  const fail = (fallback: string) => (err: unknown) =>
    setActionError(err instanceof Error ? err.message : fallback);

  // A note being edited keeps itself in view (useKeepInView), so the Feed
  // lets go of its bottom meanwhile (coregateway#265).
  const letGoToEdit = () => {
    const editor = scroller.current?.querySelector("[data-note-editor]");
    if (editor && hasFocus(editor)) heldAtBottom.current = false;
  };

  // Opens on the newest note and stays there, whatever loads, until the
  // reader scrolls up; keeps the reader's place when older notes load above;
  // follows a just-posted note to the bottom.
  const shownPages = useRef(0);
  const fetchingOlder = useRef(false);
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const olderLoaded = pageCount > shownPages.current;
    shownPages.current = pageCount;
    const olderEnded = fetchingOlder.current && !isFetchingNextPage;
    fetchingOlder.current = isFetchingNextPage;
    letGoToEdit();
    // At the bottom there is no place to keep: an older page still on its
    // way must not hold the Feed off its newest note (coregateway#250).
    if (heldAtBottom.current || (toBottom.current && notes.length > 0)) {
      el.scrollTop = el.scrollHeight;
      toBottom.current = false;
      heldAtBottom.current = true;
      // Let go of before that page comes, this is the place to keep.
      keepFromBottom.current = isFetchingNextPage ? el.clientHeight : null;
    } else if (keepFromBottom.current !== null) {
      // The anchor waits for the older page itself: the render that starts
      // fetching it changes nothing above the reader yet. A read that ended
      // without one (a refresh cancels it) lets the anchor go.
      if (olderLoaded) el.scrollTop = el.scrollHeight - keepFromBottom.current;
      if (olderLoaded || olderEnded) keepFromBottom.current = null;
    }
  });

  // What changes size without a render keeps a held Feed at the bottom too:
  // its content (an image loading) and the list's own box, which the chat
  // box, a banner or the phone's keyboard makes shorter. Scrolling up lets
  // go of the bottom, and coming back to it takes hold again.
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const NEAR = 24;
    let last = el.scrollTop;
    const scrolled = () => {
      const up = el.scrollTop < last;
      last = el.scrollTop;
      // Older notes on their way go above where the reader is by then.
      if (keepFromBottom.current !== null) keepFromBottom.current = el.scrollHeight - el.scrollTop;
      if (el.scrollHeight - el.clientHeight - el.scrollTop <= NEAR) heldAtBottom.current = !landing.current;
      else if (up) heldAtBottom.current = false;
      letGoToEdit();
    };
    // Typing in a note, or opening something in one, may grow it: it stays
    // where it is.
    const release = () => {
      heldAtBottom.current = false;
    };
    const follow = () => {
      letGoToEdit();
      if (heldAtBottom.current) el.scrollTop = el.scrollHeight;
    };
    const resized = new ResizeObserver(follow);
    const watch = () => {
      resized.disconnect();
      resized.observe(el);
      for (const child of Array.from(el.children)) resized.observe(child);
    };
    watch();
    const added = new MutationObserver(watch);
    added.observe(el, { childList: true });
    el.addEventListener("scroll", scrolled, { passive: true });
    el.addEventListener("click", release);
    el.addEventListener("keydown", release);
    return () => {
      resized.disconnect();
      added.disconnect();
      el.removeEventListener("scroll", scrolled);
      el.removeEventListener("click", release);
      el.removeEventListener("keydown", release);
    };
  }, []);

  // Note, in the phone's +, is written here: the search gives way to the
  // chat box, which takes the focus (coregateway#252).
  useEffect(
    () =>
      onComposeNote(() => {
        toBottom.current = true;
        flushSync(() => {
          setQuery(null);
          setLanded(null);
        });
        input.current?.focus();
      }),
    [],
  );

  // A note just shared from another app (the share route passes its id):
  // once it shows, it is scrolled into view, even if a cached Feed opened
  // first and the note only arrived with the refetch.
  // The id is then dropped from history, so a reload opens as usual.
  const location = useLocation();
  // What opened the Feed: a note just shared (its id), or shared files
  // waiting with their caption.
  const opened = (location.state ?? {}) as {
    shared?: string;
    sharedFiles?: string;
    caption?: string;
    // A note to go to: a page's Jump to Feed (#144).
    jumpTo?: Note;
    // Words to search for: the command palette's last row (#169).
    search?: string;
  };
  const shared = opened.shared;

  // Images, videos and files shared from another app (the share route passes
  // where the service worker keeps them): they wait in the chat box as if
  // picked here, with the shared text as their caption. Taken once; the
  // state is then dropped, so a reload doesn't bring them back.
  const sharedFiles = opened.sharedFiles;
  const sharedCaption = opened.caption ?? "";
  const takenShare = useRef<string | null>(null);
  const addShared = useRef<(files: File[]) => void>(() => {});
  // Whether the Feed is still open: shared files read after it closed are
  // never uploaded.
  const open = useRef(true);
  useEffect(() => {
    open.current = true;
    return () => {
      open.current = false;
    };
  }, []);
  useEffect(() => {
    if (!sharedFiles || takenShare.current === sharedFiles) return;
    takenShare.current = sharedFiles;
    navigate(location.pathname, { replace: true, state: null });
    if (sharedCaption) setDraft(sharedCaption);
    const lost = "Couldn't open the shared files; share them again.";
    takeSharedFiles(sharedFiles).then(
      (files) => {
        if (!open.current) return;
        if (files.length === 0) return setActionError(lost);
        if (isGuest) return setActionError("Demo accounts can't attach files.");
        addShared.current(files);
      },
      () => open.current && setActionError(lost),
    );
  }, [sharedFiles, sharedCaption, navigate, location.pathname, isGuest]);
  // A page's Jump to Feed opens the Feed at its note, on its day, as a
  // quote's jump does. Taken once; the state is then dropped.
  const jumpFrom = opened.jumpTo;
  const takenJump = useRef<string | null>(null);
  const jumpRef = useRef(jumpToNote);
  jumpRef.current = jumpToNote;
  // The command palette's "Search the Feed for …" opens the search with
  // its words typed. Taken once; the state is then dropped.
  const searchFor = opened.search;
  useEffect(() => {
    if (searchFor === undefined) return;
    navigate(location.pathname, { replace: true, state: null });
    setQuery(searchFor);
  }, [searchFor, navigate, location.pathname]);
  useEffect(() => {
    if (!jumpFrom || takenJump.current === jumpFrom.id) return;
    takenJump.current = jumpFrom.id;
    navigate(location.pathname, { replace: true, state: null });
    jumpRef.current(jumpFrom);
  }, [jumpFrom, navigate, location.pathname]);
  useEffect(() => {
    if (!shared || !notes.some((n) => n.id === shared)) return;
    heldAtBottom.current = false;
    scroller.current?.querySelector(`[data-note-id="${CSS.escape(shared)}"]`)?.scrollIntoView({ block: "end" });
    navigate(location.pathname, { replace: true, state: null });
  }, [shared, notes, navigate, location.pathname]);

  // Loads the page before the oldest one shown once the reader scrolls up
  // to it. Re-observing after each page fires again if the top is still in
  // view, so a short Feed keeps filling the screen.
  useEffect(() => {
    const el = scroller.current;
    const sentinel = top.current;
    if (!el || !sentinel || !hasNextPage) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !isFetchingNextPage) {
          keepFromBottom.current = el.scrollHeight - el.scrollTop;
          fetchNextPage();
        }
      },
      { root: el, rootMargin: "200px 0px 0px 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage, pageCount]);

  const postMutation = useMutation({
    // A page posts its start as a note (of anyone's length), then all of it
    // as the page.
    mutationFn: async ({ text, replyTo, asPage }: { text: string; replyTo?: string; asPage?: boolean }) => {
      if (!asPage) return postNote({ text, replyTo });
      const note = await postNote({ text: [...text].slice(0, MAX_NOTE_LENGTH).join("").trimEnd(), replyTo });
      return setNotePage(note.id, true, text);
    },
    onSuccess: (note) => {
      setDraft("");
      setReplyingTo(null);
      setLanded(null);
      toBottom.current = true;
      // A posted note isn't a budget note, nor pinned: those views don't show it.
      if (filter === "budget" || filter === "pinned") queryClient.invalidateQueries({ queryKey: feedKey });
      else update((d) => appendNote(d, note));
    },
    onError: fail("Couldn't post this note"),
  });

  const editMutation = useMutation({
    mutationFn: async ({ note, text }: { note: Note; text: string; done: () => void }) => {
      if (!outbox.enabled || !user) return editNoteText(note.id, text, note.text);
      const now = new Date();
      await outbox.enqueue(noteTextItem({ account: user.id, note, text, now, seq: nextSeq() }));
      return { ...note, text, updated_at: now.toISOString() };
    },
    onSuccess: (note, { done }) => {
      done();
      updateAll((d) => replaceNote(d, note));
    },
    onError: fail("Couldn't edit this note"),
  });

  // intoPinnedViews puts a pinned note that is live (pinned just now, or
  // restored) into the cached Pinned views, in its place.
  const intoPinnedViews = (note: Note) =>
    queryClient.setQueriesData<FeedData>(
      { queryKey: [...feedKey, "pinned"], predicate: (q) => isFeedData(q.state.data) },
      (d) => withPinnedNote(d, note),
    );

  // Archiving hides the note and, in coreban, archives its card or deletes
  // its reminder. A live expense or income note offers Delete instead
  // (coreban ADR-0006).
  const archiveMutation = useMutation({
    mutationFn: async ({ note, archived }: { note: Note; archived: boolean }) => {
      if (!outbox.enabled || !user) return setNoteArchived(note.id, archived);
      const now = new Date();
      // A record's delete goes first: archiving its note after it keeps
      // today's order (coregateway#96).
      const after = [note.id];
      if (isBudgetLink(note.link)) {
        for (const i of outbox.items) {
          if (i.kind === "record-delete" && (i.shows as EditShows | undefined)?.record?.id === note.link.record_id) {
            after.push(i.id);
          }
        }
      }
      await outbox.enqueue(noteArchivedItem({ account: user.id, note, archived, now, seq: nextSeq(), after }));
      return { ...note, archived_at: archived ? now.toISOString() : null, updated_at: now.toISOString() };
    },
    onSuccess: (note) => {
      updateAll((d) => replaceNote(d, note));
      // A restored pinned note is back in the Pinned view and the rail.
      if (!note.archived_at && note.pinned_at) intoPinnedViews(note);
      // Archiving or restoring may have archived, restored, or deleted the
      // note's record: let its own pages read it afresh. A queued change
      // does so when it sends.
      if (outbox.enabled) return;
      if (isBudgetLink(note.link)) queryClient.invalidateQueries({ queryKey: budgetKeys.all });
      else if (note.link) queryClient.invalidateQueries({ queryKey: ["kanban"] });
    },
    onError: fail("Couldn't change this note"),
  });

  // Pinning marks the note where it is; the Pinned view and the rail take
  // it in at once, and an unpinned note leaves them (#133).
  const pinMutation = useMutation({
    mutationFn: async ({ note, pinned }: { note: Note; pinned: boolean }): Promise<Note> => {
      if (!outbox.enabled || !user) return setNotePinned(note.id, pinned);
      const item = notePinnedItem({ account: user.id, note, pinned, now: new Date(), seq: nextSeq() });
      await outbox.enqueue(item);
      return (item.shows as EditShows).note!;
    },
    onSuccess: (note) => {
      updateAll((d) => replaceNote(d, note));
      if (!note.archived_at) intoPinnedViews(note);
    },
    onError: fail("Couldn't change this note"),
  });

  // Making a note a page opens it; a page made a plain note again shows
  // its whole text in the Feed (#134).
  const openPage = (id: string) => navigate(`/dashboard/feed/pages/${id}`, { state: { back: "Feed" } });
  const pageMutation = useMutation({
    mutationFn: async ({ note, page }: { note: Note; page: boolean }): Promise<Note> => {
      if (!outbox.enabled || !user) return setNotePage(note.id, page);
      const item = notePageItem({ account: user.id, note, page, now: new Date(), seq: nextSeq() });
      await outbox.enqueue(item);
      return (item.shows as EditShows).note!;
    },
    onSuccess: (note) => {
      updateAll((d) => replaceNote(d, note));
      queryClient.setQueryData(noteKey(note.id), note);
      if (note.page_made_at) openPage(note.id);
    },
    onError: fail("Couldn't change this note"),
  });

  // Deleting a live expense or income from the Feed: the record leaves
  // corefinance first (ADR-0003), then the note keeps what it last showed.
  const [removing, setRemoving] = useState<{ note: Note; prompt: string } | null>(null);
  const deleteRecordMutation = useMutation({
    mutationFn: async (note: Note): Promise<Note | null> => {
      const link = note.link;
      if (!isBudgetLink(link) || link.deleted) return note;
      const last = budgetRecordOf(link);
      // A record still in the queue was never made: dropping its create
      // drops its note too.
      const queued = queuedById.get(note.id);
      if (outbox.enabled && user) {
        if (queued?.kind === "record") {
          await outbox.discard(queued.key);
          return null;
        }
        const now = new Date();
        const del = recordDeletedItem({
          account: user.id,
          kind: link.kind,
          record: last ?? ({ id: link.record_id } as Expense | Income),
          now,
          seq: nextSeq(),
        });
        const items = [del];
        if (last) {
          items.push(
            noteSnapshotItem({
              account: user.id,
              note,
              snapshot: last,
              now,
              seq: nextSeq(),
              after: [del.id, note.id],
            }),
          );
        }
        await outbox.enqueueAll(items);
        // corefinance doesn't have it any more; the Feed reads it deleted
        // and keeps what it last showed.
        forgetBudgetRecord(queryClient, link.kind, link.record_id);
        return {
          ...note,
          link: { kind: link.kind, deleted: true, record_id: link.record_id, [link.kind]: last } as NoteLink,
        };
      }
      await deleteBudgetRecord(link.kind, link.record_id);
      return last ? saveSnapshot(note.id, last) : note;
    },
    onSuccess: (result, note) => {
      if (result) updateAll((d) => replaceNote(d, result));
      else updateAll((d) => removeNote(d, note.id));
      queryClient.invalidateQueries({ queryKey: budgetKeys.all });
    },
    onError: fail("Couldn't delete this record"),
  });

  // Skipping a rule entry from its note sets that one record's status,
  // as the ledger does; the note then shows the record as skipped.
  const skip = useToggleSkip();
  const skipActionFor = (note: Note): NoteActions["toggleSkip"] => {
    const link = note.link;
    if (!isBudgetLink(link) || link.deleted) return undefined;
    const record = budgetRecordOf(link);
    if (!record || !canSkip(record)) return undefined;
    return {
      skipped: record.status === "skipped",
      run: () => void skip.toggle(entryOf(link.kind, record)),
    };
  };

  const deleteMutation = useMutation({
    mutationFn: async (note: Note) => {
      if (!outbox.enabled || !user) return deleteNote(note.id);
      await outbox.enqueue(noteDeletedItem({ account: user.id, note, now: new Date(), seq: nextSeq() }));
    },
    onSuccess: (_, note) => {
      setDeleting(null);
      updateAll((d) => removeNote(d, note.id));
    },
    onError: (err) => {
      setDeleting(null);
      fail("Couldn't delete this note")(err);
    },
  });

  // landed is the note of a record just saved from the sheet: once it shows
  // it is brought into view and flashes where it landed (.feed-landed), and
  // again if the notes change under it. Sending a note ends it.
  useEffect(() => {
    if (!landed) return;
    const li = scroller.current?.querySelector(`[data-note-id="${CSS.escape(landed)}"]`);
    if (!li) return;
    li.scrollIntoView({ block: "nearest" });
    const t = window.setTimeout(() => setLanded(null), 1600);
    return () => window.clearTimeout(t);
  }, [landed, notes]);

  // The budget sheet closes itself once its save shows done; the note it
  // landed flashes after that, not under the sheet.
  const pendingLanded = useRef<string | null>(null);
  const closeBudget = () => {
    setBudgetDialog(null);
    if (pendingLanded.current) setLanded(pendingLanded.current);
    pendingLanded.current = null;
  };
  // Whatever the Feed has open is a history entry of its own: Back closes
  // it and leaves the Feed where it was (coregateway#160).
  useBackCloses(
    reminderDialog !== null || cardDialog !== null || budgetDialog !== null || openCard !== null || exchangeOpen,
    () => {
      setReminderDialog(null);
      setCardDialog(null);
      setOpenCard(null);
      setExchangeOpen(false);
      closeBudget();
    },
  );

  // A record was saved from the Feed: re-read the Feed (its note is new,
  // converted, or shows the edit) and the record's own pages.
  const recordSaved = (captured: boolean) => {
    setReminderDialog(null);
    setCardDialog(null);
    if (captured) {
      setDraft("");
      toBottom.current = true;
    }
    queryClient.invalidateQueries({ queryKey: feedKey });
    queryClient.invalidateQueries({ queryKey: ["kanban"] });
    queryClient.invalidateQueries({ queryKey: budgetKeys.all });
  };

  // addFiles takes picked or shared files into the chat box, up to the
  // note's limit, saying how many it left out.
  const addFiles = (picked: File[]) => {
    if (picked.length === 0) return;
    setActionError("");
    const dropped = uploads.add(picked);
    if (dropped > 0) setActionError(`A note holds at most ${MAX_ATTACHMENTS} attachments; ${dropped} left out.`);
  };
  addShared.current = addFiles;

  // Files dragged onto the Feed go into the chat box as if picked, like a
  // chat app takes a drop (#148). Only a drag carrying files counts, so
  // text and links drag as before; the handlers run in the capture phase
  // so a drop on the chat box attaches rather than the editor pasting a
  // file's text. Demo guests can't attach, so they get no drop zone.
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");
  const dropZone = isGuest
    ? {}
    : {
        onDragEnterCapture: (e: DragEvent) => {
          if (!carriesFiles(e)) return;
          e.preventDefault();
          dragDepth.current += 1;
          setDragging(true);
        },
        onDragOverCapture: (e: DragEvent) => {
          if (!carriesFiles(e)) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = "copy";
        },
        onDragLeaveCapture: (e: DragEvent) => {
          if (!carriesFiles(e)) return;
          dragDepth.current = Math.max(0, dragDepth.current - 1);
          if (dragDepth.current === 0) setDragging(false);
        },
        onDropCapture: (e: DragEvent) => {
          if (!carriesFiles(e)) return;
          e.preventDefault();
          e.stopPropagation();
          dragDepth.current = 0;
          setDragging(false);
          if (searchOpen) closeSearch();
          addFiles(Array.from(e.dataTransfer.files));
        },
      };

  const pendingFiles = uploads.files.length > 0;
  // A note with attachments is queued once every one is prepared; its text
  // is their caption and may be blank.
  const canSend = !postMutation.isPending && !queueing && (pendingFiles ? uploads.ready : draft.trim() !== "");
  // A draft past a note's limit (noteLimit) can't be sent as a note; it may
  // be sent as a page (#134), up to 100,000. It posts as a note holding its
  // start, then becomes a page with all of it, in one queued edit.
  const draftLength = useMemo(() => [...draft.trim()].length, [draft]);
  const maxNote = noteLimit(isAdmin);
  const overNote = draftLength > maxNote;
  const canPage = overNote && draftLength <= MAX_PAGE_LENGTH && !editingQueued;
  // + opens the picker for what was chosen: the camera (a phone's),
  // photos and videos, or any file a note takes.
  const touch = useTouchDevice();
  const pickFiles = (what: "camera" | "media" | "files") => {
    const el = picker.current;
    if (!el) return;
    el.accept = what === "camera" ? "image/*" : what === "media" ? ATTACH_MEDIA_ACCEPT : ATTACH_ACCEPT;
    if (what === "camera") el.setAttribute("capture", "environment");
    else el.removeAttribute("capture");
    el.multiple = what !== "camera";
    el.click();
  };
  // The chat box (#198): one line until the note needs more. Once taller
  // than its empty self it stays two rows until emptied, so a line that
  // only wraps in the narrow one-line box doesn't flip between the two.
  const chatBox = useRef<HTMLDivElement>(null);
  const noteBox = useRef<HTMLDivElement>(null);
  const [boxFocused, setBoxFocused] = useState(false);
  const [plusOpen, setPlusOpen] = useState(false);
  const [tall, setTall] = useState(false);
  const isPhone = useIsPhone();
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => {
    const el = noteBox.current;
    if (!el) return;
    let empty = 0;
    const measure = () => {
      const h = el.getBoundingClientRect().height;
      if (!draftRef.current) {
        empty = h;
        setTall(false);
      } else if (h > (empty || 44) + 4) {
        setTall(true);
      }
    };
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!draft) setTall(false);
    else if (draft.includes("\n")) setTall(true);
  }, [draft]);
  // Dictation into the note being written, at its cursor.
  const dictation = useDictation({
    begin: () => {
      setActionError("");
      const d = input.current?.dictate();
      return d ? d.update : null;
    },
    onError: setActionError,
  });
  const boxOpen = tall || (isPhone && (boxFocused || plusOpen || dictation.listening));
  const send = (asPage = false) => {
    const text = draft.trim();
    if (!canSend) return;
    dictation.stop();
    if (overNote && !(asPage && canPage)) {
      setActionError(`A note holds at most ${maxNote.toLocaleString()} characters.`);
      return;
    }
    // What the note posts with: all of it, or a page's start.
    const posted = asPage ? [...text].slice(0, MAX_NOTE_LENGTH).join("").trimEnd() : text;
    setActionError("");
    // A note or reply goes through the Outbox queue, online or not, with
    // its photos and videos as prepared (ADR-0009). Demo guests post
    // directly, and can't attach.
    if (outbox.enabled && user) {
      const files = uploads.sending?.files ?? [];
      const keys = uploads.sending?.keys ?? [];
      const fresh = noteItem({
        account: user.id,
        id: newId(),
        text: posted,
        replyTo: replyingTo ?? undefined,
        now: new Date(),
        seq: nextSeq(),
        // Any queued item: a reply to a waiting record's note waits for that note.
        queued: new Set(outbox.items.map((i) => i.id)),
        files,
      });
      // An edited couldn't send note goes again under its own id and place,
      // with the files left in the tray, so replies waiting for it still
      // wait, and still answer it.
      const item = editingQueued ? reworded(editingQueued, text, files) : fresh;
      const replyTo = replyingTo;
      const editing = editingQueued;
      setQueueing(true);
      setDraft("");
      setReplyingTo(null);
      setEditingQueued(null);
      setLanded(null);
      toBottom.current = true;
      const queue = async () => {
        await outbox.enqueue(item);
        if (asPage) {
          const note = queuedNote(item);
          await outbox.enqueue(notePageItem({ account: user.id, note, page: true, text, now: new Date(), seq: nextSeq() }));
        }
      };
      queue()
        .then(() => uploads.posted(keys))
        .catch((err: unknown) => {
          // Storage blocked (a private window) or full: online, a text note
          // posts straight away as before; otherwise the composer keeps it.
          if (navigator.onLine && !editing && files.length === 0) {
            postMutation.mutate({ text, replyTo: replyTo ?? undefined, asPage });
            return;
          }
          setDraft(text);
          setReplyingTo(replyTo);
          setEditingQueued(editing);
          const full = err instanceof DOMException && err.name === "QuotaExceededError";
          setActionError(
            full
              ? "This device is full: free up some space, then send this note again."
              : "Couldn't keep this note on the device: storage is full or blocked.",
          );
        })
        .finally(() => setQueueing(false));
      input.current?.focus();
      return;
    }
    postMutation.mutate({ text, replyTo: replyingTo ?? undefined, asPage });
    input.current?.focus();
  };
  const queueActions: QueueActions = {
    retry: (item) => void outbox.retry(item.key),
    discard: (item) => void outbox.discard(item.key),
    // A write deleted elsewhere keeps its content for a copy.
    copy: (item) => {
      const shows = item.shows as EditShows | undefined;
      if (shows?.note) void copyText(noteCopyText(shows.note, new Date().getFullYear(), categoryName));
      else if (shows?.record) {
        void copyText(`${shows.record.description || ""} · ${formatPeso(shows.record.amount, shows.record.currency)}`);
      }
    },
    // Edit takes the note back into the composer; it stays queued, so its
    // replies keep waiting, until it is sent again.
    edit: (item) => {
      setEditingQueued(item);
      setDraft(noteBody(item).text);
      uploads.restore(item.files ?? []);
      setReplyingTo(null);
      input.current?.focus();
    },
  };
  const sendKeys = useEnterToSend(send, replyingTo ? () => setReplyingTo(null) : undefined);
  // Slash commands: a note that starts with /card, /remind, /budget or /fx
  // opens that instead, the rest of the line its text. A menu lists the
  // commands that match while the first word is typed; arrows pick, Enter
  // or Tab runs one, Escape drops the slash.
  const slashWord = /^\/(\w*)(?:\s|$)/.exec(draft)?.[1];
  const slashMatches = slashWord === undefined ? [] : slashCommands.filter((c) => c.name.startsWith(slashWord.toLowerCase()));
  const [slashIndex, setSlashIndex] = useState(0);
  const slashPick = slashMatches[Math.min(slashIndex, slashMatches.length - 1)];
  const runSlash = (cmd: SlashCommand) => {
    const rest = draft.replace(/^\/\w*\s*/, "").trim();
    setDraft(rest);
    setSlashIndex(0);
    if (cmd.name === "card") setCardDialog({ text: rest, note: "new" });
    else if (cmd.name === "remind") setReminderDialog({ mode: "new", text: rest, note: "new" });
    else if (cmd.name === "budget") setBudgetDialog({ mode: "new", text: rest });
    else setExchangeOpen(true);
  };
  const keys = {
    ...sendKeys,
    onKey: (e: KeyboardEvent): boolean => {
      if (slashPick) {
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          const n = slashMatches.length;
          setSlashIndex((i) => (Math.min(i, n - 1) + (e.key === "ArrowDown" ? 1 : n - 1)) % n);
          return true;
        }
        if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") {
          runSlash(slashPick);
          return true;
        }
        if (e.key === "Escape") {
          setDraft(draft.replace(/^\//, ""));
          return true;
        }
      }
      return sendKeys.onKey(e);
    },
  };
  // The reply bar shows the note as it is now; it goes once the note
  // leaves the view (archived or deleted meanwhile).
  const replyNote = replyingTo ? notes.find((n) => n.id === replyingTo && !n.archived_at) : undefined;
  useEffect(() => {
    if (replyingTo && !replyNote && feedQuery.isSuccess) setReplyingTo(null);
  }, [replyingTo, replyNote, feedQuery.isSuccess]);

  useEffect(() => {
    if (!status) return;
    const t = setTimeout(() => setStatus(""), 2000);
    return () => clearTimeout(t);
  }, [status]);

  const actionsFor = (note: Note): NoteActions => ({
    reply: () => {
      // A record added elsewhere has no note to answer until its sync
      // makes one (coregateway#102).
      if (note.id.startsWith("queued-note:")) {
        setStatus("Its note can be answered once it has sent.");
        return;
      }
      setReplyingTo(note.id);
      input.current?.focus();
    },
    jumpToQuote: note.reply_to?.note ? () => jumpToNote(note.reply_to!.note!) : undefined,
    quoteJumping: jumpNote !== null && jumpNote.id === note.reply_to?.note?.id,
    copy: () =>
      copyText(noteCopyText(note, new Date().getFullYear(), categoryName)).then(
        () => {
          setStatus("Copied.");
          return true;
        },
        (err) => {
          fail("Couldn't copy this note")(err);
          return false;
        },
      ),
    saveText: (text, done) => {
      setActionError("");
      editMutation.mutate({ note, text, done });
    },
    makeReminder: () => setReminderDialog({ mode: "new", text: note.text, note: note.id }),
    makeCard: () => setCardDialog({ text: note.text, note: note.id }),
    openRecord: () => {
      const link = note.link;
      if (!link || link.deleted) return;
      if (link.kind === "reminder" && link.reminder) setReminderDialog({ mode: "edit", reminder: link.reminder });
      // An archived card has no editor on its board; open the board itself.
      // Any other opens here on the Feed (coregateway#160).
      if (link.kind === "card" && link.card) {
        const c = link.card;
        if (c.archived_at) navigate(`/dashboard/kanban/${c.board_id}`);
        else setOpenCard({ boardId: c.board_id, cardId: c.id });
      }
      // A record still in the queue opens read-only: corefinance doesn't
      // have it to edit yet (#96).
      const queued = queuedById.get(note.id);
      if (queued?.kind === "record") {
        const queue = { state: queued.state, key: queued.key, ...(queued.reason && { reason: queued.reason }) };
        if (link.kind === "expense" && link.expense) {
          return setBudgetDialog({ mode: "waiting", kind: "expense", record: link.expense, queued: queue });
        }
        if (link.kind === "income" && link.income) {
          return setBudgetDialog({ mode: "waiting", kind: "income", record: link.income, queued: queue });
        }
      }
      if (link.kind === "expense" && link.expense) setBudgetDialog({ mode: "edit", kind: "expense", record: link.expense });
      if (link.kind === "income" && link.income) setBudgetDialog({ mode: "edit", kind: "income", record: link.income });
    },
    archive: () => {
      const prompt = archivePrompt(note);
      if (prompt) setArchiving({ note, prompt });
      else archiveMutation.mutate({ note, archived: true });
    },
    deleteRecord: () => {
      const prompt = deleteRecordPrompt(note);
      if (prompt) setRemoving({ note, prompt });
    },
    togglePin: () => {
      setActionError("");
      pinMutation.mutate({ note, pinned: !note.pinned_at });
    },
    togglePage: () => {
      setActionError("");
      pageMutation.mutate({ note, page: !note.page_made_at });
    },
    openPage: () => openPage(note.id),
    toggleSkip: skipActionFor(note),
    erase: () => setDeleting(note),
  });

  const isEmpty = (offlineSearch || feedQuery.isSuccess) && shown.length === 0;
  const captureText = draft.trim();

  return (
    // A wide screen gives the Feed two thirds and the rail the rest (#22).
    <div className="mx-auto flex h-full w-full max-w-3xl gap-6 lg:max-w-[1400px] lg:pr-6" {...dropZone}>
    <div className="relative flex min-w-0 flex-[2] flex-col">
      {dragging && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-2 z-30 flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-foreground/30 bg-background/85 text-center backdrop-blur-sm"
        >
          <Paperclip className="h-6 w-6 text-muted-foreground" />
          <p className="text-sm font-medium">
            {uploads.files.length >= MAX_ATTACHMENTS ? "This note is full" : "Drop to attach"}
          </p>
          <p className="max-w-[40ch] text-xs text-muted-foreground">
            {uploads.files.length >= MAX_ATTACHMENTS
              ? `A note holds at most ${MAX_ATTACHMENTS} attachments.`
              : `Images, videos and files, up to ${MAX_ATTACHMENTS} a note.`}
          </p>
        </div>
      )}
      {/* The list scrolls under a line, like the one above the composer,
          so a note never looks sliced into the filter chips. */}
      <div className="border-b border-border px-4 py-1.5 md:px-6">
        <div className="flex items-center gap-2">
          <h1 className="mr-auto text-base font-semibold tracking-tight md:text-lg">Feed</h1>
          {/* What hasn't sent yet sits up here, in sight without crowding
              the composer (ADR-0009). */}
          <OutboxCount items={queuedAll} actions={queueActions} variant="pill" />
          <Button
            ref={searchButton}
            type="button"
            variant="ghost"
            size="icon"
            className="-my-2 h-11 w-11 shrink-0"
            aria-label={searchOpen ? "Close search" : "Search"}
            aria-expanded={searchOpen}
            onClick={() => (searchOpen ? closeSearch() : setQuery(""))}
          >
            {searchOpen ? <X className="h-4 w-4" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
          </Button>
        </div>
        {searchOpen && (
          <form role="search" className="mt-3" onSubmit={(e) => e.preventDefault()}>
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== "Escape") return;
                closeSearch();
                searchButton.current?.focus();
              }}
              aria-label="Search the Feed"
              placeholder="Search notes, reminders, cards, budget"
              maxLength={MAX_SEARCH_LENGTH}
              enterKeyHint="search"
              autoFocus
              className="h-11 [&::-webkit-search-cancel-button]:hidden"
            />
            {offlineSearch && (
              <p className="pt-2 text-sm text-muted-foreground">Searching saved notes only — connect for everything</p>
            )}
            {searching && budget.failed && !offlineSearch && (
              <p className="pt-2 text-sm text-muted-foreground">
                Your budget couldn't be read, so expenses and incomes aren't included.
              </p>
            )}
            {searching && budget.total > MAX_SEARCH_RECORDS && (
              <p className="pt-2 text-sm text-muted-foreground">
                Too many budget records match: showing the newest {MAX_SEARCH_RECORDS.toLocaleString()} of{" "}
                {budget.total.toLocaleString()}.
              </p>
            )}
          </form>
        )}
        <div role="group" aria-label="Show" className="mt-3 flex items-center gap-2">
          <div className="flex min-w-0 flex-1 rounded-full border border-foreground/[0.08] bg-popover p-[3px] md:max-w-sm">
            {(
              [
                ["all", "All"],
                ["notes", "Notes"],
                ["budget", "Budget"],
                ["pinned", "Pinned"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                className={cn(
                  "relative isolate min-h-8 flex-1 whitespace-nowrap rounded-full px-3 text-[13px] transition-colors",
                  filter === value
                    ? "font-semibold text-background"
                    : "font-medium text-foreground/70 hover:text-foreground",
                )}
                onClick={() => pickFilter(value)}
              >
                {filter === value && <SelectionPill group={filterGroup} className="rounded-full bg-foreground" />}
                {label}
              </button>
            ))}
          </div>
          {/* Archived narrows nothing; it adds archived notes back, so it
              stands apart from the three views. */}
          <button
            type="button"
            aria-pressed={showArchived}
            aria-label="Archived"
            title={showArchived ? "Hide archived notes" : "Show archived notes"}
            className={cn(
              "inline-flex h-[38px] shrink-0 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors max-sm:w-[38px] max-sm:justify-center max-sm:px-0",
              showArchived
                ? "border-foreground bg-foreground text-background"
                : "border-foreground/[0.08] bg-popover text-foreground/70 hover:text-foreground",
            )}
            onClick={toggleArchived}
          >
            <Archive className="h-4 w-4" aria-hidden />
            <span className="max-sm:hidden">Archived</span>
          </button>
        </div>
      </div>

      <div
        ref={scroller}
        role="log"
        aria-label="Feed"
        aria-busy={(!offlineSearch && feedQuery.isPending && !feedQuery.isPaused) || isFetchingNextPage}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4 md:px-6"
      >
        {hasNextPage && (
          <div ref={top} className="flex h-11 items-center justify-center">
            <div className="h-3 w-32 animate-pulse rounded bg-muted" />
          </div>
        )}
        {feedQuery.isSuccess && !hasNextPage && !searching && notes.length > 0 && (
          <p className="pb-4 text-center font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
            Start of your Feed
          </p>
        )}

        {(feedQuery.isLoading || budget.loading) && (
          <div className="grid gap-3">
            {budget.loading && <p className="text-sm text-muted-foreground">Reading your budget to search it too…</p>}
            {[0, 1, 2].map((i) => (
              <div key={i} className="ml-auto h-14 w-2/3 animate-pulse rounded-xl bg-muted" />
            ))}
          </div>
        )}

        {!offlineSearch && feedQuery.isPending && feedQuery.isPaused && (
          <p className="text-sm text-muted-foreground">Nothing from this view of the Feed is saved on this device yet.</p>
        )}

        {feedQuery.error && (
          <div>
            <p className="text-sm text-destructive">{searching ? "Couldn't search the Feed." : "Couldn't load the Feed."}</p>
            <Button variant="outline" className="mt-2 min-h-11" onClick={() => feedQuery.refetch()}>
              Retry
            </Button>
          </div>
        )}

        {isEmpty && searching && (
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">No notes match “{term}”.</p>
        )}

        {isEmpty && !searching && filter === "pinned" && (
          <div className="flex h-full flex-col items-start justify-end gap-3 pb-2">
            <Pin className="h-6 w-6 text-muted-foreground" aria-hidden />
            <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
              No pinned notes. Pin one from its menu to keep it here; it stays in its place in the Feed too.
            </p>
          </div>
        )}
        {isEmpty && !searching && filter !== "pinned" && (
          <div className="flex h-full flex-col items-start justify-end gap-3 pb-2">
            <MessageSquareText className="h-6 w-6 text-muted-foreground" aria-hidden />
            <p className="max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
              No notes yet. Type a thought, a todo, or a link below and it lands here, newest last. Turn one into a
              reminder or a card whenever you like.
            </p>
          </div>
        )}

        {shown.length > 0 && (
          <div className="grid grid-cols-1 gap-3">
            {days.map((day) => {
              const { net, any } = dayNet(day.notes, paidBack);
              return (
                <section key={day.key} id={`feed-day-${day.key}`} aria-label={day.label} className="grid scroll-mt-4 grid-cols-1 gap-3">
                  <div className="flex items-center gap-3 py-1">
                    <span className="h-px flex-1 bg-border" />
                    <h2 className="font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">
                      {day.label}
                      {/* A search shows part of a day, so no net for it. */}
                      {any && !searching && (
                        <span className="tabular-nums">
                          {" "}
                          · net {net < 0 ? "\u2212" : "+"}
                          {formatPeso(Math.abs(net))}
                        </span>
                      )}
                    </h2>
                    <span className="h-px flex-1 bg-border" />
                  </div>
                  <ol className="grid grid-cols-1 gap-3">
                    <AnimatePresence>
                    {day.notes.map((note) => (
                      <EnterItem
                        key={note.id}
                        index={fromNewest.get(note.id) ?? 0}
                        layout
                        data-note-id={note.id}
                        className={cn(note.id === landed && "feed-landed")}
                      >
                        {note.archived_at ? (
                          <ArchivedNote
                            note={note}
                            restoring={archiveMutation.isPending}
                            onRestore={() => archiveMutation.mutate({ note, archived: false })}
                            onDelete={() => setDeleting(note)}
                            categoryName={categoryName}
                          />
                        ) : (
                          <LiveNoteRow
                            note={note}
                            saving={editMutation.isPending}
                            actions={actionsFor(note)}
                            categoryName={categoryName}
                            queued={queuedById.get(note.id)}
                            queueActions={queueActions}
                          />
                        )}
                      </EnterItem>
                    ))}
                    </AnimatePresence>
                  </ol>
                </section>
              );
            })}
          </div>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
        className={cn("px-4 md:px-6", !searchOpen && "border-t border-border pb-3 pt-2")}
      >
        {actionError && <p className="pb-2 text-sm text-destructive">{actionError}</p>}
        <p role="status" className="sr-only">
          {status}
        </p>
        {status && <p className="pb-2 text-sm text-muted-foreground">{status}</p>}
        {/* The chat box waits, with what is in it, while the search is open. */}
        <div className={cn(searchOpen && "hidden")}>
        {/* Quick actions as small chips, each in its kind's colour; on a
            desktop, typing / in the note does the same. */}
        <div className="-mx-1 flex items-center gap-1 overflow-x-auto pb-1.5" role="group" aria-label="Make">
          {(
            [
              ["Reminder", BellRing, "var(--chart-4)", () => setReminderDialog({ mode: "new", text: captureText, note: "new" })],
              ["Card", SquareKanban, "var(--primary)", () => setCardDialog({ text: captureText, note: "new" })],
              ["Budget", Wallet, "var(--chart-5)", () => setBudgetDialog({ mode: "new", text: captureText })],
              ["FX", ArrowLeftRight, "var(--muted-foreground)", () => setExchangeOpen(true)],
            ] as const
          ).map(([name, Icon, color, run]) => (
            <button
              key={name}
              type="button"
              onClick={run}
              aria-label={name === "FX" ? "Exchange rates" : undefined}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:min-h-7"
            >
              <Icon className="h-3.5 w-3.5" style={{ color }} aria-hidden />
              {name}
            </button>
          ))}
          <span className="ml-auto hidden shrink-0 pr-1 text-[11px] text-muted-foreground/70 md:[@media(hover:hover)]:inline">
            Type <kbd className="font-mono">/</kbd> for commands
          </span>
        </div>
        {slashMatches.length > 0 && (
          <ul
            role="listbox"
            aria-label="Commands"
            className="mb-1.5 grid gap-px rounded-lg border border-border bg-popover p-1 shadow-lg motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-1"
          >
            {slashMatches.map((c) => (
              <li key={c.name} role="option" aria-selected={c === slashPick}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => runSlash(c)}
                  className={cn(
                    "flex min-h-10 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] md:min-h-8",
                    c === slashPick ? "bg-muted" : "hover:bg-muted/60",
                  )}
                >
                  <c.icon className="h-4 w-4" style={{ color: c.color }} aria-hidden />
                  <span className="font-mono">/{c.name}</span>
                  <span className="text-xs text-muted-foreground">{c.hint}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {replyNote && (
          <ReplyBar
            note={replyNote}
            categoryName={categoryName}
            onCancel={() => {
              setReplyingTo(null);
              input.current?.focus();
            }}
          />
        )}
        <UploadTray
          files={uploads.files}
          onRemove={uploads.remove}
          onRetry={uploads.retry}
          locked={queueing}
        />
        {overNote && (
          <div
            role="alert"
            className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm"
          >
            <p className="min-w-0 flex-1">
              <span className="font-medium text-destructive">
                {draftLength.toLocaleString()} / {maxNote.toLocaleString()} characters.
              </span>{" "}
              {draftLength > MAX_PAGE_LENGTH
                ? `Too long even for a page, which holds ${MAX_PAGE_LENGTH.toLocaleString()}.`
                : editingQueued
                  ? "A note holds at most this many; shorten it to send."
                  : "Too long for a note: send it as a page to keep all of it."}
            </p>
            {canPage && (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={!canSend}
                onClick={() => send(true)}
              >
                <FilePlus2 className="h-4 w-4" aria-hidden />
                Send as a page
              </Button>
            )}
          </div>
        )}
        {/* One box, as a chat app's (#198): one line at rest, + on the
            left and dictation and send on the right; two rows, the note
            across the top and the buttons below, once the note needs more
            than a line, or on a phone as soon as it's being written. */}
        <motion.div
          ref={chatBox}
          layout
          transition={boxMotion}
          style={{ borderRadius: 24 }}
          onFocus={() => setBoxFocused(true)}
          // A tap on any empty part of the box writes, as under a page's text.
          onClick={(e) => e.target === e.currentTarget && input.current?.focus()}
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setBoxFocused(false);
          }}
          data-open={boxOpen || undefined}
          className={cn(
            "grid items-end gap-1 border border-input bg-input-background p-1.5 transition-[border-color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30",
            boxOpen
              ? "grid-cols-[auto_1fr_auto_auto] [grid-template-areas:'note_note_note_note'_'plus_gap_mic_send']"
              : "grid-cols-[auto_1fr_auto_auto] [grid-template-areas:'plus_note_mic_send']",
          )}
        >
          <motion.div layout="position" transition={boxMotion} ref={noteBox} className="min-w-0 [grid-area:note]">
            <MarkdownEditor
              ref={input}
              value={draft}
              onChange={setDraft}
              {...keys}
              label="New note"
              placeholder={pendingFiles ? "Add a caption" : "Write a note"}
              variant="plain"
              className="min-h-10 px-3 py-2 text-base leading-relaxed md:min-h-9 md:py-1.5 md:text-sm"
              contentClassName="max-h-40 overflow-auto"
            />
          </motion.div>
          {!isGuest && (
            <motion.div layout="position" transition={boxMotion} className="[grid-area:plus]">
              <input
                ref={picker}
                type="file"
                multiple
                hidden
                onChange={(e) => {
                  const picked = Array.from(e.target.files ?? []);
                  e.target.value = "";
                  addFiles(picked);
                }}
              />
              <DropdownMenu open={plusOpen} onOpenChange={setPlusOpen}>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-10 w-10 shrink-0 rounded-full bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground md:h-9 md:w-9"
                    aria-label="Add photos, videos or files"
                    disabled={uploads.files.length >= MAX_ATTACHMENTS}
                  >
                    <Plus className="h-5 w-5" aria-hidden />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent side="top" align="start" className="min-w-44">
                  {touch && (
                    <DropdownMenuItem className="min-h-11 gap-3" onSelect={() => pickFiles("camera")}>
                      <Camera className="h-4 w-4" aria-hidden />
                      Camera
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem className="min-h-11 gap-3 md:min-h-9" onSelect={() => pickFiles("media")}>
                    <Images className="h-4 w-4" aria-hidden />
                    Photos and videos
                  </DropdownMenuItem>
                  <DropdownMenuItem className="min-h-11 gap-3 md:min-h-9" onSelect={() => pickFiles("files")}>
                    <Paperclip className="h-4 w-4" aria-hidden />
                    Files
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </motion.div>
          )}
          {dictation.supported && (
            <motion.div layout="position" transition={boxMotion} className="[grid-area:mic]">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={dictation.listening ? dictation.stop : dictation.start}
                aria-label={dictation.listening ? "Stop dictating" : "Dictate"}
                aria-pressed={dictation.listening}
                title={dictation.listening ? "Stop dictating" : "Dictate: speak to write"}
                className={cn(
                  "relative h-10 w-10 shrink-0 rounded-full md:h-9 md:w-9",
                  dictation.listening
                    ? "bg-destructive/15 text-destructive hover:bg-destructive/20 hover:text-destructive"
                    : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Mic className="h-4 w-4" aria-hidden />
                {dictation.listening && (
                  <span className="absolute right-1.5 top-1.5 flex h-2 w-2" aria-hidden>
                    <span className="absolute inline-flex h-full w-full rounded-full bg-destructive opacity-75 motion-safe:animate-ping" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-destructive" />
                  </span>
                )}
              </Button>
            </motion.div>
          )}
          <motion.div layout="position" transition={boxMotion} className="[grid-area:send]">
            <Button
              type="submit"
              size="icon"
              aria-label="Send"
              title="Send"
              className="h-10 w-10 shrink-0 rounded-full md:h-9 md:w-9"
              disabled={!canSend || overNote}
            >
              <SendHorizontal className="h-4 w-4" aria-hidden />
            </Button>
          </motion.div>
        </motion.div>
        </div>
      </form>

      <ReminderDialog
        state={reminderDialog}
        onClose={() => setReminderDialog(null)}
        onSaved={() => recordSaved(reminderDialog?.mode === "new" && reminderDialog.note === "new")}
      />
      <CardDialog
        state={cardDialog}
        onClose={() => setCardDialog(null)}
        onSaved={() => recordSaved(cardDialog?.note === "new")}
      />
      <ExchangeDialog open={exchangeOpen} onOpenChange={setExchangeOpen} />
      <CardOpener card={openCard} onClose={() => setOpenCard(null)} onSaved={() => recordSaved(false)} />
      <BudgetDialog
        state={budgetDialog}
        onClose={closeBudget}
        onSaved={(warning, noteId) => {
          recordSaved(budgetDialog?.mode === "new");
          if (warning) setActionError(warning);
          pendingLanded.current = noteId ?? null;
        }}
        onEdit={(kind, record) =>
          setBudgetDialog(
            kind === "expense"
              ? { mode: "edit", kind: "expense", record: record as Expense }
              : { mode: "edit", kind: "income", record: record as Income },
          )
        }
      />

      <AlertDialog open={removing !== null} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {removing?.note.link?.kind}</AlertDialogTitle>
            <AlertDialogDescription>{removing?.prompt}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                if (removing) deleteRecordMutation.mutate(removing.note);
                setRemoving(null);
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={archiving !== null} onOpenChange={(open) => !open && setArchiving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Archive note</AlertDialogTitle>
            <AlertDialogDescription>{archiving?.prompt}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (archiving) archiveMutation.mutate({ note: archiving.note, archived: true });
                setArchiving(null);
              }}
            >
              Archive
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete note</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting?.link && !deleting.link.deleted
                ? `Erase this note for good? Its ${deleting.link.kind} stays; only the note goes. This cannot be undone.`
                : "Erase this note for good? Archive it instead to keep it. This cannot be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleting && deleteMutation.mutate(deleting)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Permanently delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
    <FeedRail noteDays={noteDays} onPickDay={pickDay} pinned={railPinned} onPickPinned={jumpToNote} />
    </div>
  );
}
