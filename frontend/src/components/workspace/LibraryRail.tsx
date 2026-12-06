import { KeyboardEvent, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Search, Settings, Trash2, X } from "lucide-react";

import { Thumbnail } from "@/components/Thumbnail";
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
  onDelete: (id: number) => void;
  onClose?: () => void;
  unavailable?: boolean;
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

    if (event.key === "Delete") {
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
    <nav aria-label="Library" className={cn("on-rail flex h-full flex-col bg-rail text-rail-foreground", className)}>
      <div className="flex h-14 shrink-0 items-center gap-2 pl-4 pr-2">
        <span className="flex-1 text-base font-bold tracking-tight">Scriptly</span>
        <Link
          className="flex h-10 items-center sm:h-9 gap-2 rounded px-2.5 text-sm text-rail-muted hover:bg-rail-hover hover:text-rail-foreground"
          to="/settings"
        >
          <Settings aria-hidden size={16} />
          Settings
        </Link>
        {onClose ? (
          <button
            aria-label="Close library"
            className="flex h-10 w-10 items-center sm:h-9 sm:w-9 justify-center rounded text-rail-muted hover:bg-rail-hover hover:text-rail-foreground"
            onClick={onClose}
            type="button"
          >
            <X size={18} />
          </button>
        ) : null}
      </div>

      <div className="px-3 pb-3">
        <label className="relative block">
          <span className="sr-only">Search library</span>
          <Search aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-rail-muted" size={15} />
          <input
            className="h-10 w-full sm:h-9 rounded border border-rail-muted/60 bg-transparent pl-9 pr-3 text-sm text-rail-foreground placeholder:text-rail-muted"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search titles, channels, labels"
            type="search"
            value={search}
          />
        </label>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto [scrollbar-color:oklch(var(--rail-line))_transparent]">
        {unavailable ? (
          <p className="px-4 py-3 text-sm text-rail-muted">The library loads once the backend is running.</p>
        ) : !loading && items.length === 0 ? (
          <p className="px-4 py-3 text-sm text-rail-muted">
            {searching ? `Nothing matches “${search.trim()}”.` : "Transcripts you fetch are listed here."}
          </p>
        ) : null}

        <ul aria-label="Transcripts" className="pb-3" onKeyDown={handleKeyDown} ref={listRef}>
          {items.map((item) => {
            const selected = item.id === selectedId;
            return (
              <li
                className={cn(
                  "group relative flex items-start gap-3 py-2 pl-4 pr-2 hover:bg-rail-hover",
                  selected && "bg-rail-hover",
                )}
                data-id={item.id}
                key={item.id}
              >
                {selected ? <span aria-hidden className="absolute inset-y-2 left-0 w-1 rounded-r bg-caption" /> : null}
                <Thumbnail
                  className="mt-0.5 h-[34px] w-[60px] bg-rail-line text-rail-muted"
                  hasThumbnail={item.has_thumbnail}
                  id={item.id}
                  sourceType={item.source_type}
                />
                <button
                  aria-current={selected ? "true" : undefined}
                  aria-keyshortcuts="Delete"
                  className="min-w-0 flex-1 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-caption"
                  data-open
                  onClick={() => onSelect(item.id)}
                  onFocus={() => setFocusedId(item.id)}
                  tabIndex={item.id === tabStopId ? 0 : -1}
                  type="button"
                >
                  <span className="line-clamp-2 text-sm leading-snug" title={item.title}>
                    {item.title}
                  </span>
                  <span className="mt-0.5 flex min-w-0 items-baseline gap-1.5 whitespace-nowrap text-meta text-rail-muted">
                    {item.duration != null ? (
                      <span className="font-mono tabular-nums">{formatTimecode(item.duration)}</span>
                    ) : null}
                    <span>{formatShortDate(item.created_at)}</span>
                    {item.label ? (
                      <span className="truncate rounded-sm bg-rail-line px-1 text-rail-foreground">{item.label}</span>
                    ) : null}
                  </span>
                </button>
                <button
                  aria-label={`Delete “${item.title}”`}
                  tabIndex={-1}
                  className="relative z-10 flex h-10 w-10 shrink-0 items-center justify-center rounded text-rail-muted opacity-0 sm:h-8 sm:w-8 hover:bg-rail-line hover:text-rail-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                  onClick={() => onDelete(item.id)}
                  type="button"
                >
                  <Trash2 size={15} />
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      {unavailable ? null : (
        <p className="shrink-0 border-t border-rail-line px-4 py-3 text-meta text-rail-muted">
          {items.length === 1 ? "1 transcript" : `${items.length} transcripts`}
          {searching ? " found" : ", saved on this computer"}
        </p>
      )}
    </nav>
  );
}
