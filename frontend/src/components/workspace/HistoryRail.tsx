import * as React from "react";
import { Link } from "react-router-dom";
import { Trash2 } from "lucide-react";

import { ThemeToggle } from "@/components/ThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { HistoryItem } from "@/types";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function sourceLabel(sourceType: HistoryItem["source_type"]) {
  switch (sourceType) {
    case "audio":
      return "Audio";
    case "video":
      return "Video";
    case "youtube":
    default:
      return "YouTube";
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
    <aside className="xl:sticky xl:top-4 xl:h-[calc(100vh-2rem)]">
      <Card className="surface-panel flex h-full flex-col overflow-hidden border-white/10">
        <CardContent className="flex h-full flex-col p-0">
          <div className="relative overflow-hidden border-b border-white/10 px-6 pb-6 pt-7">
            <div className="absolute inset-x-0 top-0 h-24 bg-[radial-gradient(circle_at_top,rgba(245,158,11,0.25),transparent_65%)]" />
            <div className="relative">
              <p className="text-xs uppercase tracking-[0.34em] text-primary/90">Transcript atelier</p>
              <h1 className="display-title mt-3 text-[2.45rem] leading-none">Scriptly</h1>
              <p className="mt-3 max-w-xs text-sm leading-6 text-muted-foreground">
                A calmer surface for YouTube links and local media instead of fighting the player.
              </p>
            </div>
            <div className="relative mt-5 flex flex-wrap gap-2">
              <ThemeToggle />
              <Link
                className={buttonVariants({ size: "sm", variant: "outline" })}
                ref={settingsButtonRef as React.Ref<HTMLAnchorElement>}
                to="/settings"
              >
                Settings
              </Link>
            </div>
          </div>

          <div className="border-b border-white/10 px-6 py-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold">Library</p>
                <p className="text-xs text-muted-foreground">{items.length} transcript{items.length === 1 ? "" : "s"} stored locally</p>
              </div>
              <Badge variant="secondary">Local</Badge>
            </div>
            <div className="mt-4">
              <Input
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Search title, channel or label"
                type="search"
                value={search}
              />
            </div>
          </div>

          <div className="min-h-0 flex-1 px-4 py-4" ref={historyPanelRef as React.Ref<HTMLDivElement>}>
            <ScrollArea className="h-full pr-2">
              <div className="space-y-2">
                {loading ? (
                  <>
                    <Skeleton className="h-24 w-full rounded-[1.5rem]" />
                    <Skeleton className="h-24 w-full rounded-[1.5rem]" />
                    <Skeleton className="h-24 w-full rounded-[1.5rem]" />
                  </>
                ) : null}

                {!loading && items.length === 0 ? (
                  <div className="rounded-[1.5rem] border border-dashed border-border bg-background/40 px-4 py-6 text-sm text-muted-foreground">
                    No transcripts yet. Drop in a YouTube link or local mp3/mp4 file to start your library.
                  </div>
                ) : null}

                {items.map((item) => (
                  <button
                    className={cn(
                      "group w-full rounded-[1.5rem] border px-3 py-3 text-left transition duration-200",
                      selectedId === item.id
                        ? "border-primary/50 bg-primary/10"
                        : "border-transparent bg-background/45 hover:border-border hover:bg-background/70",
                    )}
                    key={item.id}
                    onClick={() => onSelect(item.id)}
                    type="button"
                  >
                    <div className="flex gap-3">
                      {item.thumbnail_base64 ? (
                        <img
                          alt={item.title}
                          className="h-16 w-24 rounded-[1.15rem] object-cover"
                          src={`data:image/jpeg;base64,${item.thumbnail_base64}`}
                        />
                      ) : (
                        <div className="flex h-16 w-24 items-center justify-center rounded-[1.15rem] bg-secondary text-xs text-secondary-foreground">
                          No art
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="line-clamp-2 text-sm font-semibold leading-5">{item.title}</p>
                            <p className="mt-1 truncate text-xs text-muted-foreground">{item.channel}</p>
                          </div>
                          <Button
                            className="opacity-0 transition group-hover:opacity-100"
                            onClick={(event) => {
                              event.stopPropagation();
                              onDelete(item.id);
                            }}
                            size="icon"
                            type="button"
                            variant="ghost"
                          >
                            <Trash2 size={14} />
                          </Button>
                        </div>

                        <div className="mt-3 flex flex-wrap gap-2">
                          <Badge variant="secondary">{sourceLabel(item.source_type)}</Badge>
                          <Badge variant="outline">{formatDate(item.created_at)}</Badge>
                          {item.label ? <Badge>{item.label}</Badge> : null}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </ScrollArea>
          </div>
        </CardContent>
      </Card>
    </aside>
  );
}
