import * as React from "react";
import { Link } from "react-router-dom";
import { Compass, FileText, Search, Settings, Trash2 } from "lucide-react";

import { ThemeToggle } from "@/components/ThemeToggle";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { HistoryItem } from "@/types";

type HistoryRailProps = {
  guideAnchorRef: React.RefObject<HTMLDivElement | null>;
  historyPanelRef: React.RefObject<HTMLDivElement | null>;
  historyAnchorRef: React.RefObject<HTMLDivElement | null>;
  settingsAnchorRef: React.RefObject<HTMLDivElement | null>;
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

export function HistoryRail({
  guideAnchorRef,
  historyPanelRef,
  historyAnchorRef,
  settingsAnchorRef,
  items,
  loading,
  search,
  selectedId,
  onOpenGuide,
  onSearchChange,
  onSelect,
  onDelete,
}: HistoryRailProps) {
  return (
    <aside className="flex h-full w-[240px] shrink-0 flex-col border-r bg-muted/30">
      <div className="flex min-h-0 flex-1 flex-col p-2">
        <div
          className="flex min-h-0 flex-1 flex-col rounded-2xl border border-border bg-background/70 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.04)]"
          ref={historyPanelRef as React.Ref<HTMLDivElement>}
        >
          <div className="flex h-12 shrink-0 items-center gap-2.5 px-4">
            <div className="flex h-5 w-5 items-center justify-center rounded bg-primary text-primary-foreground">
              <FileText size={12} />
            </div>
            <span className="text-sm font-bold tracking-tight">Scriptly</span>
          </div>

          <div className="px-3 pb-2">
            <div className="group relative">
              <Search
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/50"
                size={12}
              />
              <Input
                className="h-8 border-border/50 bg-background pl-8 text-xs focus-visible:ring-1 focus-visible:ring-ring"
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Search..."
                type="search"
                value={search}
              />
            </div>
          </div>

          <div className="mt-2 px-4">
            <div className="section-label w-fit leading-none" ref={historyAnchorRef as React.Ref<HTMLDivElement>}>
              Library
            </div>
          </div>

          <ScrollArea className="flex-1">
            <div className="space-y-0.5 px-2 pb-4">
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

              {items.map((item) => (
                <div
                  className={cn(
                    "group grid w-full min-w-0 grid-cols-[20px,1fr,28px] items-center gap-2 rounded px-2 py-1.5 transition-colors",
                    selectedId === item.id
                      ? "bg-secondary shadow-sm"
                      : "hover:bg-secondary/50",
                  )}
                  key={item.id}
                >
                  <div className="h-5 w-5 shrink-0 overflow-hidden rounded-sm bg-muted-foreground/10">
                    {item.thumbnail_base64 ? (
                      <img
                        alt=""
                        className="h-full w-full object-cover grayscale"
                        src={`data:image/jpeg;base64,${item.thumbnail_base64}`}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-mono text-[8px] font-bold">
                        {sourceAbbr(item.source_type)}
                      </div>
                    )}
                  </div>

                  <button
                    className={cn(
                      "min-w-0 overflow-hidden text-left",
                      selectedId === item.id ? "text-secondary-foreground" : "text-muted-foreground group-hover:text-foreground",
                    )}
                    onClick={() => onSelect(item.id)}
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
                      selectedId === item.id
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
              ))}
            </div>
          </ScrollArea>
        </div>
      </div>

      <div className="mt-auto space-y-1 border-t border-border/40 p-2">
        <Button
          className="h-8 w-full justify-start px-2 text-[11px] font-medium"
          onClick={onOpenGuide}
          size="sm"
          variant="ghost"
        >
          <div className="inline-flex w-fit items-center gap-2 leading-none" ref={guideAnchorRef as React.Ref<HTMLDivElement>}>
            <Compass size={14} className="opacity-50" />
            Guide
          </div>
        </Button>
        <Link
          className={cn(
            buttonVariants({ size: "sm", variant: "ghost" }),
            "h-8 w-full justify-start px-2 text-[11px] font-medium hover:bg-secondary/50",
          )}
          to="/settings"
        >
          <div className="inline-flex w-fit items-center gap-2 leading-none" ref={settingsAnchorRef as React.Ref<HTMLDivElement>}>
            <Settings size={14} className="opacity-50" />
            Settings
          </div>
        </Link>
        <div className="px-2 pb-1">
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
