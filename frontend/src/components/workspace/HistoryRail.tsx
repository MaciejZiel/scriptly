import * as React from "react";
import { Link } from "react-router-dom";
import { FileText, Search, Trash2 } from "lucide-react";

import { ThemeToggle } from "@/components/ThemeToggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatDuration } from "@/lib/utils";
import type { HistoryItem } from "@/types";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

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

type HistoryRailProps = {
  historyPanelRef: React.RefObject<HTMLDivElement | null>;
  settingsButtonRef: React.RefObject<HTMLAnchorElement | null>;
  items: HistoryItem[];
  loading: boolean;
  search: string;
  selectedId: number | null;
  onSearchChange: (value: string) => void;
  onSelect: (id: number) => void;
  onDelete: (id: number) => void;
};

export function HistoryRail({
  historyPanelRef,
  settingsButtonRef,
  items,
  loading,
  search,
  selectedId,
  onSearchChange,
  onSelect,
  onDelete,
}: HistoryRailProps) {
  return (
    <aside className="flex h-full w-[256px] shrink-0 flex-col border-r border-border bg-card">
      {/* App header */}
      <div className="flex h-10 shrink-0 items-center gap-2 border-b border-border px-3">
        <FileText className="shrink-0 text-muted-foreground" size={14} />
        <span className="text-sm font-semibold tracking-tight">Scriptly</span>
      </div>

      {/* Search */}
      <div className="shrink-0 border-b border-border p-2">
        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
            size={12}
          />
          <Input
            className="h-7 pl-8 text-xs"
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search library…"
            type="search"
            value={search}
          />
        </div>
        <p className="mt-1.5 px-0.5 font-mono text-[10px] text-muted-foreground">
          {items.length} transcript{items.length === 1 ? "" : "s"}
        </p>
      </div>

      {/* List */}
      <div
        className="flex min-h-0 flex-1 flex-col overflow-hidden"
        ref={historyPanelRef as React.Ref<HTMLDivElement>}
      >
        <ScrollArea className="flex-1">
          <div className="space-y-px p-1.5">
            {loading ? (
              <>
                <Skeleton className="h-12 w-full rounded" />
                <Skeleton className="h-12 w-full rounded" />
                <Skeleton className="h-12 w-full rounded" />
              </>
            ) : null}

            {!loading && items.length === 0 ? (
              <p className="rounded border border-dashed border-border px-3 py-4 text-xs text-muted-foreground">
                No transcripts yet. Paste a link or upload a file to begin.
              </p>
            ) : null}

            {items.map((item) => (
              <button
                className={cn(
                  "group flex w-full items-center gap-2 rounded px-2 py-1.5 text-left transition-colors",
                  selectedId === item.id ? "bg-primary/10" : "hover:bg-muted/50",
                )}
                key={item.id}
                onClick={() => onSelect(item.id)}
                type="button"
              >
                {/* Thumbnail */}
                {item.thumbnail_base64 ? (
                  <img
                    alt=""
                    className="h-8 w-11 shrink-0 rounded object-cover"
                    src={`data:image/jpeg;base64,${item.thumbnail_base64}`}
                  />
                ) : (
                  <div className="flex h-8 w-11 shrink-0 items-center justify-center rounded border border-border bg-muted font-mono text-[9px] font-medium text-muted-foreground">
                    {sourceAbbr(item.source_type)}
                  </div>
                )}

                {/* Text */}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium leading-4">{item.title}</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] text-muted-foreground">
                    {formatDuration(item.duration)} · {formatDate(item.created_at)}
                    {item.label ? ` · ${item.label}` : ""}
                  </p>
                </div>

                {/* Delete */}
                <Button
                  className="h-5 w-5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100"
                  onClick={(event) => {
                    event.stopPropagation();
                    onDelete(item.id);
                  }}
                  size="icon"
                  type="button"
                  variant="ghost"
                >
                  <Trash2 size={11} />
                </Button>
              </button>
            ))}
          </div>
        </ScrollArea>
      </div>

      {/* Footer */}
      <div className="flex shrink-0 items-center gap-1.5 border-t border-border p-2">
        <ThemeToggle />
        <Link
          className={cn(buttonVariants({ size: "sm", variant: "ghost" }), "flex-1 justify-start text-xs")}
          ref={settingsButtonRef as React.Ref<HTMLAnchorElement>}
          to="/settings"
        >
          Settings
        </Link>
      </div>
    </aside>
  );
}
