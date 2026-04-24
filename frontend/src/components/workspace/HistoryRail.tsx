import * as React from "react";
import { KeyboardEvent, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { FileText, HelpCircle, Search, Settings, Trash2 } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { buildThumbnailUrl } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { HistoryItem } from "@/types";

type HistoryRailProps = {
  railRef?: React.RefObject<HTMLElement | null>;
  headerActionsRef: React.RefObject<HTMLDivElement | null>;
  historyPanelRef: React.RefObject<HTMLDivElement | null>;
  historyAnchorRef: React.RefObject<HTMLDivElement | null>;
  items: HistoryItem[];
  loading: boolean;
  search: string;
  selectedId: number | null;
  onOpenGuide: () => void;
  onSearchChange: (value: string) => void;
  onSelect: (id: number) => void;
  onDelete: (id: number) => void;
};

function sourceAbbr(sourceType: HistoryItem["source_type"]) {
  switch (sourceType) {
    case "audio":
      return "MP3";
    case "video":
      return "MP4";
    case "youtube":
    default:
      return "YT";
  }
}

function Thumb({ item }: { item: HistoryItem }) {
  // Prefer the lazy URL, fall back to legacy inline base64 and finally the abbreviation.
  if (item.has_thumbnail) {
    return (
      <img
        alt=""
        className="h-full w-full object-cover grayscale"
        loading="lazy"
        src={buildThumbnailUrl(item.id)}
      />
    );
  }
  if (item.thumbnail_base64) {
    return (
      <img
        alt=""
        className="h-full w-full object-cover grayscale"
        src={`data:image/jpeg;base64,${item.thumbnail_base64}`}
      />
    );
  }
  return (
    <div className="flex h-full w-full items-center justify-center font-mono text-[8px] font-bold">
      {sourceAbbr(item.source_type)}
    </div>
  );
}

export function HistoryRail({
  railRef,
  headerActionsRef,
  historyPanelRef,
  historyAnchorRef,
  items,
  loading,
  search,
  selectedId,
  onOpenGuide,
  onSearchChange,
  onSelect,
  onDelete,
}: HistoryRailProps) {
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (selectedId == null || !listRef.current) return;
    const active = listRef.current.querySelector<HTMLButtonElement>(`[data-history-id="${selectedId}"]`);
    active?.focus({ preventScroll: true });
    active?.scrollIntoView({ block: "nearest" });
  }, [selectedId]);

  function handleListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (items.length === 0) return;
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp" && event.key !== "Home" && event.key !== "End") {
      return;
    }
    event.preventDefault();

    const currentIndex = items.findIndex((item) => item.id === selectedId);
    let nextIndex = currentIndex;
    if (event.key === "ArrowDown") {
      nextIndex = currentIndex < 0 ? 0 : Math.min(items.length - 1, currentIndex + 1);
    } else if (event.key === "ArrowUp") {
      nextIndex = currentIndex < 0 ? items.length - 1 : Math.max(0, currentIndex - 1);
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    }
    const nextItem = items[nextIndex];
    if (nextItem && nextItem.id !== selectedId) {
      onSelect(nextItem.id);
    }
  }

  return (
    <aside
      aria-label="Transcript library"
      className="flex h-full w-[240px] shrink-0 flex-col border-r bg-muted/30"
      ref={railRef as React.LegacyRef<HTMLElement> | undefined}
    >
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 px-2 pl-3 pr-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-primary text-primary-foreground">
            <FileText size={12} />
          </div>
          <span className="truncate text-sm font-bold tracking-tight">Scriptly</span>
        </div>

        <div
          className="inline-flex h-8 shrink-0 items-center gap-0.5 self-center rounded-md"
          ref={headerActionsRef as React.LegacyRef<HTMLDivElement>}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                aria-label="Replay workspace tour"
                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                onClick={onOpenGuide}
                size="icon"
                type="button"
                variant="ghost"
              >
                <HelpCircle size={16} strokeWidth={1.75} />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="max-w-[220px] text-xs" side="bottom" sideOffset={6}>
              Short tour: inputs, library, and the transcript workspace
            </TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Link
                aria-label="Settings"
                className={cn(
                  buttonVariants({ size: "icon", variant: "ghost" }),
                  "h-8 w-8 text-muted-foreground hover:text-foreground",
                )}
                to="/settings"
              >
                <Settings size={16} strokeWidth={1.75} />
              </Link>
            </TooltipTrigger>
            <TooltipContent side="bottom" sideOffset={6}>
              Settings
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      <div className="px-3 pb-2">
        <div className="group relative">
          <Search
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/50"
            size={12}
          />
          <Input
            aria-label="Search library"
            className="h-8 border-border/50 bg-background pl-8 text-xs focus-visible:ring-1 focus-visible:ring-ring"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search..."
            type="search"
            value={search}
          />
        </div>
      </div>

      <div className="mt-2 px-4">
        <div className="section-label w-fit leading-none">Library</div>
      </div>

      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
        ref={historyAnchorRef as React.Ref<HTMLDivElement>}
      >
        <div
          className="flex min-h-0 flex-1 flex-col overflow-hidden"
          ref={historyPanelRef as React.Ref<HTMLDivElement>}
        >
          <ScrollArea className="flex-1">
            <div
              aria-label="Transcript history"
              className="space-y-0.5 px-2 pb-4"
              onKeyDown={handleListKeyDown}
              ref={listRef}
              role="listbox"
              tabIndex={-1}
            >
              {loading ? (
                <div className="space-y-1 p-2">
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                  <Skeleton className="h-8 w-full" />
                </div>
              ) : null}

              {!loading && items.length === 0 ? (
                <div className="px-3 py-4 text-[11px] italic text-muted-foreground/60">
                  No entries found.
                </div>
              ) : null}

              {items.map((item) => {
                const selected = selectedId === item.id;
                return (
                  <div
                    className={cn(
                      "group grid w-full min-w-0 grid-cols-[20px,1fr,28px] items-center gap-2 rounded px-2 py-1.5 transition-colors",
                      selected ? "bg-secondary shadow-sm" : "hover:bg-secondary/50",
                    )}
                    key={item.id}
                  >
                    <div className="h-5 w-5 shrink-0 overflow-hidden rounded-sm bg-muted-foreground/10">
                      <Thumb item={item} />
                    </div>

                    <button
                      aria-selected={selected}
                      className={cn(
                        "min-w-0 overflow-hidden text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-ring rounded",
                        selected
                          ? "text-secondary-foreground"
                          : "text-muted-foreground group-hover:text-foreground",
                      )}
                      data-history-id={item.id}
                      onClick={() => onSelect(item.id)}
                      role="option"
                      tabIndex={selected ? 0 : -1}
                      type="button"
                    >
                      <span
                        className="block overflow-hidden text-ellipsis whitespace-nowrap text-[11px] font-medium leading-tight"
                        title={item.title}
                      >
                        {item.title}
                      </span>
                    </button>

                    <Button
                      aria-label={`Delete ${item.title}`}
                      className={cn(
                        "h-7 w-7 shrink-0 opacity-100",
                        selected
                          ? "text-secondary-foreground hover:bg-destructive hover:text-destructive-foreground"
                          : "text-muted-foreground/70 hover:bg-destructive hover:text-destructive-foreground",
                      )}
                      onClick={() => onDelete(item.id)}
                      size="icon"
                      title="Delete"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2 size={12} />
                    </Button>
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </div>
      </div>
    </aside>
  );
}
