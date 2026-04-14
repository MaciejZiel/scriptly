import { FileAudio2, Film, FileText, Link2, Sparkles, Download } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn, formatDuration } from "@/lib/utils";
import type { HistoryItem } from "@/types";

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(new Date(value));
}

function SourceIcon({ sourceType }: { sourceType: HistoryItem["source_type"] }) {
  if (sourceType === "audio") return <FileAudio2 size={12} className="shrink-0 text-muted-foreground" />;
  if (sourceType === "video") return <Film size={12} className="shrink-0 text-muted-foreground" />;
  return <Link2 size={12} className="shrink-0 text-muted-foreground" />;
}

type EmptyWorkspaceProps = {
  items: HistoryItem[];
  onSelect: (id: number) => void;
};

export function EmptyWorkspace({ items, onSelect }: EmptyWorkspaceProps) {
  const recent = items.slice(0, 5);

  return (
    <div className="flex h-full flex-col items-center justify-center bg-muted/5">
      <div className="w-full max-w-sm space-y-8 px-6">
        {/* Header */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileText size={14} className="text-muted-foreground/40" />
            <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted-foreground/60">
              Workspace Overview
            </p>
          </div>
          <h2 className="text-lg font-bold text-foreground/80">
            {items.length === 0 ? "Initial setup required" : "Select archive to begin"}
          </h2>
          <p className="text-[11px] leading-relaxed text-muted-foreground/40">
            {items.length === 0
              ? "Use the processing panel above to ingest YouTube URLs or local media files into your library."
              : "Choose an item from your library or select one of your most recent archives below."}
          </p>
        </div>

        {/* Recent activity list */}
        {recent.length > 0 && (
          <div className="space-y-2">
            <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/30">Recent Archives</p>
            <div className="space-y-1">
              {recent.map((item) => (
                <button
                  className="group flex w-full items-center gap-3 rounded border border-border/40 bg-background px-3 py-2 text-left transition-colors hover:bg-secondary/50"
                  key={item.id}
                  onClick={() => onSelect(item.id)}
                  type="button"
                >
                  <div className="h-6 w-9 shrink-0 overflow-hidden rounded-sm bg-muted grayscale opacity-60 transition-opacity group-hover:opacity-100">
                    {item.thumbnail_base64 ? (
                      <img
                        alt=""
                        className="h-full w-full object-cover"
                        src={`data:image/jpeg;base64,${item.thumbnail_base64}`}
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center">
                        <SourceIcon sourceType={item.source_type} />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-bold text-foreground/60 group-hover:text-foreground transition-colors">
                      {item.title}
                    </p>
                    <p className="mt-0.5 font-mono text-[9px] text-muted-foreground/40 uppercase tracking-tighter">
                      Archived {formatDate(item.created_at)} · {formatDuration(item.duration)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Workflow Instructions */}
        <div className="space-y-2">
          <p className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/30">System Workflow</p>
          <div className="space-y-1.5">
            {[
              { icon: Link2, text: "Ingest media via URL or local upload" },
              { icon: Sparkles, text: "Analyze content using automated transcription" },
              { icon: Download, text: "Export derived insights to local or cloud storage" },
            ].map(({ icon: Icon, text }, i) => (
              <div className="flex items-center gap-3 px-3 py-1.5" key={i}>
                <div className="h-6 w-6 flex items-center justify-center rounded border border-border/40 bg-background text-muted-foreground/40">
                  <Icon size={12} />
                </div>
                <p className="text-[11px] font-medium text-foreground/60">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
