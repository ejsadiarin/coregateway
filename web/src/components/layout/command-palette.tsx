import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { Command, defaultFilter } from "cmdk";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  FilePlus2,
  FileText,
  Keyboard,
  Link2,
  MessageSquarePlus,
  Palette,
  PenTool,
  Plus,
  Search,
  Settings,
  SquareKanban,
  type LucideIcon,
} from "lucide-react";

import { useAuth } from "@/contexts/auth-context";
import { fetchPages, pagesKey } from "@/lib/feed";
import { fetchKanbanBoards } from "@/lib/kanban";
import { fetchBoards } from "@/lib/draw";
import { pageTitle, shownPages } from "@/lib/note-page";
import { THEMES, getStoredTheme } from "@/lib/theme";
import { revealTheme } from "@/lib/theme-reveal";
import { setVimSettings, useVimSettings } from "@/lib/vim-settings";
import {
  focusWhenThere,
  isPaletteKey,
  readRecent,
  rememberPick,
  setPaletteOpen,
  usePaletteOpen,
} from "@/lib/command-palette";
import { navItems } from "@/components/layout/sidebar-nav-items";
import { SETTINGS_SECTIONS } from "@/lib/settings-sections";
import { defaultBoardOf } from "@/pages/dashboard/kanban/board-logic";
import { useNewPage } from "@/hooks/use-new-page";

// The command palette (coregateway#169): Ctrl+K / ⌘K from anywhere opens
// one box to go somewhere, not to search content. It finds every screen
// and Settings section, pages by title, Kanban and Draw boards by name,
// and a few actions; whatever is typed can also be searched in the Feed,
// which keeps its own search of notes, cards and budget records.

interface Entry {
  id: string;
  group: "Go to" | "Pages" | "Boards" | "Actions";
  label: string;
  hint?: string;
  // Typing the hint's words doesn't find the row.
  hintUnmatched?: boolean;
  // Another name it is found by, not shown.
  also?: string;
  icon: LucideIcon;
  run: () => void;
}

// Pages read in batches; the palette reads at most this many batches.
const MAX_PAGE_BATCHES = 20;

export function CommandPalette() {
  const open = usePaletteOpen();
  const navigate = useNavigate();
  const { isAdmin, isGuest } = useAuth();
  const vim = useVimSettings();
  const newPage = useNewPage();
  const [search, setSearch] = useState("");
  const [recent, setRecent] = useState<string[]>([]);

  // Ctrl+K / ⌘K opens and closes it from anywhere, before an editor or
  // the Draw canvas sees the key.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPaletteKey(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setPaletteOpen(!open);
    };
    window.addEventListener("keydown", onKey, { capture: true });
    return () => window.removeEventListener("keydown", onKey, { capture: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setSearch("");
    setRecent(readRecent());
  }, [open]);

  const pages = useInfiniteQuery({
    queryKey: pagesKey,
    queryFn: ({ pageParam }) => fetchPages(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.older ?? undefined,
    enabled: open,
  });
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = pages;
  const batches = pages.data?.pages.length ?? 0;
  useEffect(() => {
    if (open && hasNextPage && !isFetchingNextPage && batches < MAX_PAGE_BATCHES) void fetchNextPage();
  }, [open, hasNextPage, isFetchingNextPage, batches, fetchNextPage]);
  const kanban = useQuery({ queryKey: ["kanban", "boards"], queryFn: fetchKanbanBoards, enabled: open });
  const draw = useQuery({ queryKey: ["boards"], queryFn: fetchBoards, enabled: open });

  const entries = useMemo<Entry[]>(() => {
    const go = (path: string, state?: unknown) => () => navigate(path, state ? { state } : undefined);
    const out: Entry[] = [];
    for (const item of navItems) {
      if (item.disabled || (item.adminOnly && !isAdmin)) continue;
      out.push({
        id: `go:${item.path}`,
        group: "Go to",
        label: item.path === "/dashboard" ? "Home" : item.label,
        icon: item.icon,
        // What Money was called (coregateway#238), and its address still is.
        also: item.path === "/dashboard/budget" ? "Budget" : undefined,
        // The board list, not the default board Settings may open.
        run: go(item.path, item.path === "/dashboard/kanban" ? { allBoards: true } : undefined),
      });
      const board = item.path === "/dashboard/kanban" && defaultBoardOf(kanban.data);
      if (board) {
        out.push({
          id: "go:default-board",
          group: "Go to",
          label: "Kanban → Default board",
          // Typing the board's name finds its own row under Boards.
          hint: board.name,
          hintUnmatched: true,
          icon: item.icon,
          run: go(`/dashboard/kanban/${board.id}`),
        });
      }
    }
    for (const s of SETTINGS_SECTIONS) {
      if ("admin" in s && !isAdmin) continue;
      out.push({
        id: `go:/dashboard/settings#${s.id}`,
        group: "Go to",
        label: `Settings: ${s.label}`,
        icon: Settings,
        run: go(`/dashboard/settings#${s.id}`),
      });
    }
    for (const note of shownPages(pages.data?.pages ?? [])) {
      out.push({
        id: `page:${note.id}`,
        group: "Pages",
        label: pageTitle(note.text),
        icon: FileText,
        run: go(`/dashboard/feed/pages/${note.id}`, { back: "Pages" }),
      });
    }
    for (const b of kanban.data ?? []) {
      out.push({
        id: `kanban:${b.id}`,
        group: "Boards",
        label: b.name,
        hint: "Kanban",
        icon: SquareKanban,
        run: go(`/dashboard/kanban/${b.id}`),
      });
    }
    for (const b of draw.data ?? []) {
      out.push({
        id: `draw:${b.id}`,
        group: "Boards",
        label: b.title || "Untitled",
        hint: "Draw",
        icon: PenTool,
        run: go(`/dashboard/draw/${b.id}`),
      });
    }
    const nextTheme = () => {
      const i = THEMES.findIndex((t) => t.id === getStoredTheme());
      revealTheme(THEMES[(i + 1) % THEMES.length].id);
    };
    out.push(
      { id: "do:new-page", group: "Actions", label: "New page", icon: FilePlus2, run: () => newPage.mutate() },
      ...(isGuest ? [] : [{ id: "do:save-link", group: "Actions" as const, label: "Save a link", icon: Link2, run: go("/dashboard/feed/pages?save") }]),
      {
        id: "do:write-note",
        group: "Actions",
        label: "Write a note",
        icon: MessageSquarePlus,
        run: () => {
          navigate("/dashboard/feed");
          focusWhenThere('.cm-content[aria-label="New note"]');
        },
      },
      { id: "do:add-expense", group: "Actions", label: "Add expense", icon: Plus, run: go("/dashboard/budget?openExpense=true") },
      {
        id: "do:new-kanban",
        group: "Actions",
        label: "New Kanban board",
        icon: SquareKanban,
        run: () => {
          navigate("/dashboard/kanban", { state: { allBoards: true } });
          focusWhenThere("#kanban-new-board");
        },
      },
      {
        id: "do:new-drawing",
        group: "Actions",
        label: "New drawing",
        icon: PenTool,
        run: () => {
          navigate("/dashboard/draw");
          focusWhenThere('input[aria-label="New board title"]');
        },
      },
      {
        id: "do:vim",
        group: "Actions",
        label: vim.on ? "Turn Vim keys off" : "Turn Vim keys on",
        icon: Keyboard,
        run: () => setVimSettings({ on: !vim.on }),
      },
      { id: "do:theme", group: "Actions", label: "Switch theme", icon: Palette, run: nextTheme },
    );
    return out;
  }, [navigate, isAdmin, isGuest, pages.data, kanban.data, draw.data, vim.on, newPage]);

  const pick = (e: Entry) => {
    rememberPick(e.id);
    setPaletteOpen(false);
    e.run();
  };
  const typed = search.trim();
  const recentEntries = typed
    ? []
    : recent.map((id) => entries.find((e) => e.id === id)).filter((e): e is Entry => !!e);
  const groups: Entry["group"][] = ["Go to", "Pages", "Boards", "Actions"];

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setPaletteOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/60 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed left-1/2 top-[12vh] z-50 w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-background shadow-2xl data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <DialogPrimitive.Title className="sr-only">Go to</DialogPrimitive.Title>
          <Command
            label="Go to"
            loop
            // Rows match on their words (keywords), never on their ids.
            filter={(_value, query, keywords) => defaultFilter((keywords ?? []).join(" "), query)}
            className="flex flex-col"
          >
            <div className="flex items-center gap-2 border-b border-border px-4">
              <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
              <Command.Input
                value={search}
                onValueChange={setSearch}
                placeholder="Go to a screen, page or board, or run an action…"
                className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
              <kbd className="hidden shrink-0 rounded border border-border px-1.5 font-mono text-[10px] text-muted-foreground sm:block">
                Esc
              </kbd>
            </div>
            <Command.List className="max-h-[min(60vh,28rem)] overflow-y-auto overscroll-contain p-2">
              {/* No "nothing found": once something is typed, the Feed's row is
                  always there to search it. */}
              {recentEntries.length > 0 && (
                <Group heading="Recent">
                  {recentEntries.map((e) => (
                    <Row key={`recent:${e.id}`} value={`recent:${e.id}`} entry={e} onPick={pick} />
                  ))}
                </Group>
              )}
              {groups.map((g) => {
                const items = entries.filter((e) => e.group === g && !recentEntries.includes(e));
                return items.length ? (
                  <Group key={g} heading={g}>
                    {items.map((e) => (
                      <Row key={e.id} value={e.id} entry={e} onPick={pick} />
                    ))}
                  </Group>
                ) : null;
              })}
              {typed && (
                <Group heading="Feed" forceMount>
                  <Command.Item
                    value="feed-search"
                    keywords={[typed]}
                    forceMount
                    onSelect={() => {
                      setPaletteOpen(false);
                      navigate("/dashboard/feed", { state: { search: typed } });
                    }}
                    className={rowClass}
                  >
                    <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="truncate">
                      Search the Feed for “{typed}”
                    </span>
                  </Command.Item>
                </Group>
              )}
            </Command.List>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

const rowClass =
  "flex min-h-10 cursor-pointer items-center gap-3 rounded-md px-3 text-sm text-foreground data-[selected=true]:bg-foreground/10";

function Group({ heading, forceMount, children }: { heading: string; forceMount?: boolean; children: ReactNode }) {
  return (
    <Command.Group
      heading={heading}
      forceMount={forceMount}
      className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:font-mono [&_[cmdk-group-heading]]:text-[10px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.18em] [&_[cmdk-group-heading]]:text-muted-foreground"
    >
      {children}
    </Command.Group>
  );
}

function Row({ value, entry, onPick }: { value: string; entry: Entry; onPick: (e: Entry) => void }) {
  const Icon = entry.icon;
  return (
    <Command.Item
      value={value}
      keywords={[entry.label, !entry.hintUnmatched && entry.hint, entry.also].filter((k) => typeof k === "string")}
      onSelect={() => onPick(entry)}
      className={rowClass}
    >
      <Icon className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
      <span className="min-w-0 flex-1 truncate">{entry.label}</span>
      {entry.hint && <span className="max-w-[45%] shrink-0 truncate font-mono text-[10px] uppercase tracking-[0.18em] text-muted-foreground">{entry.hint}</span>}
    </Command.Item>
  );
}
