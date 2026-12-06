import { KeyboardEvent, useEffect, useRef } from "react";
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

  useEffect(() => {
    if (selectedId == null) return;
    listRef.current?.querySelector(`[data-id="${selectedId}"]`)?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  function handleKeyDown(event: KeyboardEvent<HTMLUListElement>) {
    const keys = ["ArrowDown", "ArrowUp", "Home", "End"];
    if (items.length === 0 || !keys.includes(event.key)) return;
    event.preventDefault();

    const current = items.findIndex((item) => item.id === selectedId);
    const last = items.length - 1;
    const next =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? last
          : event.key === "ArrowDown"
            ? Math.min(last, current + 1)
            : Math.max(0, current < 0 ? last : current - 1);

    const target = items[next];
    if (!target) return;
    onSelect(target.id);
    listRef.current?.querySelector<HTMLButtonElement>(`[data-id="${target.id}"] [data-open]`)?.focus();
  }

  const searching = search.trim().length > 0;

  return (
    <nav aria-label="Library" className={cn("on-rail flex h-full flex-col bg-rail text-rail-foreground", className)}>
      <div className="flex h-14 shrink-0 items-center gap-2 pl-4 pr-2">
        <span className="flex-1 text-base font-bold tracking-tight">Scriptly</span>
        <Link
          className="flex h-9 items-center gap-2 rounded px-2.5 text-sm text-rail-muted hover:bg-rail-hover hover:text-rail-foreground"
          to="/settings"
        >
          <Settings aria-hidden size={16} />
          Settings
        </Link>
        {onClose ? (
          <button
            aria-label="Close library"
            className="flex h-9 w-9 items-center justify-center rounded text-rail-muted hover:bg-rail-hover hover:text-rail-foreground"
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
            className="h-9 w-full rounded border border-rail-line bg-transparent pl-9 pr-3 text-sm text-rail-foreground placeholder:text-rail-muted focus-visible:border-rail-muted focus-visible:outline-none"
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
                  className="min-w-0 flex-1 text-left after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:outline focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-caption"
                  data-open
                  onClick={() => onSelect(item.id)}
                  tabIndex={selected || (selectedId == null && item === items[0]) ? 0 : -1}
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
                  className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded text-rail-muted opacity-0 hover:bg-rail-line hover:text-rail-foreground focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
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
