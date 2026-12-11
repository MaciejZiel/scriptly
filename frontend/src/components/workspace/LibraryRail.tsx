import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Settings, Trash2, X } from "lucide-react";

import { formatShortDate } from "@/lib/format";
import { formatTimecode } from "@/lib/transcript";
import { cn } from "@/lib/utils";
import type { HistoryItem } from "@/types";

type LibraryRailProps = {
  items: HistoryItem[];
  loading: boolean;
  search: string;
  selectedId: number | null;
  onSearchChange: (value: string) => void;
  onSelect: (id: number) => void;
  /** Left out on a read-only copy: no delete buttons. */
  onDelete?: (id: number) => void;
  onClose?: () => void;
  unavailable?: boolean;
  /** The library lives on a server, not on the visitor's computer (public copy). */
  remote?: boolean;
  className?: string;
};

export function LibraryRail({
  items,
  loading,
  search,
  selectedId,
  onSearchChange,
  onSelect,
  onDelete,
  onClose,
  unavailable = false,
  remote = false,
  className,
}: LibraryRailProps) {
  const listRef = useRef<HTMLUListElement>(null);
  const [focusedId, setFocusedId] = useState<number | null>(null);
  // One row is in the Tab order: the one last focused, else the open transcript, else the first.
  const tabStopId = [focusedId, selectedId].find((id) => items.some((item) => item.id === id)) ?? items[0]?.id;

  useEffect(() => {
    if (selectedId == null) return;
    listRef.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [selectedId]);

  // Arrows only move focus (a listbox-style roving focus); Enter or a click opens. Opening on
  // every arrow press closed the phone drawer on the first key and loaded every transcript passed.
  function handleKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const buttons = Array.from(listRef.current?.querySelectorAll<HTMLButtonElement>("[data-open]") ?? []);
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (current < 0) return;

    if (event.key === "Delete" && onDelete) {
      event.preventDefault();
      onDelete(items[current].id);
      return;
    }

    const last = buttons.length - 1;
    const next = { ArrowDown: Math.min(last, current + 1), ArrowUp: Math.max(0, current - 1), Home: 0, End: last }[
      event.key
    ];
    if (next === undefined) return;
    event.preventDefault();
    buttons[next].focus();
    buttons[next].scrollIntoView?.({ block: "nearest" });
  }

  const searching = search.trim().length > 0;

  return (
    <nav aria-label="Library" className={cn("flex h-full flex-col bg-background", className)}>
      {onClose ? (
        <div className="flex h-14 shrink-0 items-center gap-1 pl-5 pr-2">
          <span className="condensed flex-1 text-title font-bold">Library</span>
          <Link
            className="flex h-10 items-center gap-2 rounded px-3 text-sm font-semibold text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
            to="/settings"
          >
            <Settings aria-hidden size={16} />
            Settings
          </Link>
          <button
            aria-label="Close library"
            className="flex h-10 w-10 items-center justify-center rounded text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
            onClick={onClose}
            type="button"
          >
            <X aria-hidden size={18} />
          </button>
        </div>
      ) : null}

      <div className={cn("px-3.5 pb-1.5 pl-[1.125rem]", !onClose && "pt-[1.125rem]")}>
        <label className="flex h-10 items-center gap-2.5 rounded bg-muted px-3 text-faint focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring">
          <Search aria-hidden className="shrink-0" size={16} />
          <span className="sr-only">Search library</span>
          <input
            className="h-full min-w-0 flex-1 bg-transparent text-ui text-foreground outline-none [&::-webkit-search-cancel-button]:hidden"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search titles, channels, labels"
            type="search"
            value={search}
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pb-4 pl-3 pr-2 pt-1.5">
        {unavailable ? (
          <p className="px-2.5 py-3 text-sm text-muted-foreground">The library loads once the backend is running.</p>
        ) : loading && items.length === 0 ? (
          <LibrarySkeleton />
        ) : !loading && items.length === 0 ? (
          <p className="px-2.5 py-3 text-sm text-muted-foreground">
            {searching ? `Nothing matches “${search.trim()}”.` : "Transcripts you fetch are listed here, newest first."}
          </p>
        ) : null}

        <ul aria-label="Transcripts" className="space-y-0.5" onKeyDown={handleKeyDown} ref={listRef}>
          {items.map((item) => {
            const selected = item.id === selectedId;
            return (
              <li
                className={cn(
                  "group relative flex items-start rounded transition-colors duration-150",
                  selected ? "bg-secondary" : "hover:bg-muted",
                )}
                data-id={item.id}
                key={item.id}
              >
                <button
                  aria-current={selected ? "true" : undefined}
                  aria-keyshortcuts="Delete"
                  className="min-w-0 flex-1 rounded px-2.5 pb-[0.6875rem] pt-2.5 text-left after:absolute after:inset-0 after:rounded focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-ring"
                  data-open
                  onClick={() => onSelect(item.id)}
                  onFocus={() => setFocusedId(item.id)}
                  tabIndex={item.id === tabStopId ? 0 : -1}
                  type="button"
                >
                  <span className={cn("line-clamp-2 text-ui leading-[1.32]", selected ? "font-bold" : "font-medium")} title={item.title}>
                    {item.title}
                  </span>
                  <span className="mt-1 flex min-w-0 items-baseline gap-2.5 whitespace-nowrap text-meta text-muted-foreground">
                    {item.duration != null ? <span className="num text-xs">{formatTimecode(item.duration)}</span> : null}
                    <span>{formatShortDate(item.created_at)}</span>
                    {item.label ? <span className="truncate">{item.label}</span> : null}
                  </span>
                </button>
{onDelete ? (
                <button
                  aria-label={`Delete “${item.title}”`}
                  tabIndex={-1}
                  className="relative z-10 mr-1 mt-1.5 flex h-10 w-10 shrink-0 items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity duration-150 hover:bg-background/60 hover:text-foreground focus-visible:opacity-100 group-hover:opacity-100 sm:h-8 sm:w-8 [@media(hover:none)]:opacity-100"
                  onClick={() => onDelete(item.id)}
                  type="button"
                >
                  <Trash2 aria-hidden size={15} />
                </button>
) : null}
              </li>
            );
          })}
        </ul>
      </div>

      {unavailable || items.length === 0 ? null : (
        <p className="shrink-0 px-[1.125rem] pb-4 pt-3 text-meta text-muted-foreground">
          {items.length === 1 ? "1 transcript" : `${items.length} transcripts`}
          {searching ? " found" : remote ? "" : " on this computer"}
        </p>
      )}
    </nav>
  );
}

/** Placeholder rows in the shape of the list while it loads; static, no shimmer. */
function LibrarySkeleton() {
  return (
    <div aria-label="Loading the library" className="space-y-0.5" role="status">
      {[78, 62, 88, 54, 70].map((width, index) => (
        <div className="px-2.5 pb-3 pt-2.5" key={index}>
          <div className="h-3.5 rounded-sm bg-muted" style={{ width: `${width}%` }} />
          <div className="mt-2 h-3 w-24 rounded-sm bg-muted" />
        </div>
      ))}
    </div>
  );
}
