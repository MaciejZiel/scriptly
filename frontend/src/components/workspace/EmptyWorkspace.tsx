import { FileAudio2, Film, FileText, Link2 } from "lucide-react";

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
    <div className="flex h-full flex-col items-center justify-center px-6">
      <div className="w-full max-w-md space-y-6">
        {/* Header */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <FileText size={14} className="text-muted-foreground" />
            <p className="text-sm font-medium">
              {items.length === 0 ? "No transcripts yet" : "Select a transcript"}
            </p>
          </div>
          <p className="text-xs text-muted-foreground">
            {items.length === 0
              ? "Paste a YouTube URL or upload a local file above to get started."
              : "Choose from recent transcripts below, or select from the library."}
          </p>
        </div>

        {/* Recent transcripts */}
        {recent.length > 0 && (
          <div className="space-y-1">
            <p className="section-label">Recent</p>
            <div className="space-y-px">
              {recent.map((item) => (
                <button
                  className="flex w-full items-center gap-3 rounded border border-transparent px-3 py-2 text-left transition-colors hover:border-border hover:bg-muted/30"
                  key={item.id}
                  onClick={() => onSelect(item.id)}
                  type="button"
                >
                  {item.thumbnail_base64 ? (
                    <img
                      alt=""
                      className="h-8 w-11 shrink-0 rounded object-cover"
                      src={`data:image/jpeg;base64,${item.thumbnail_base64}`}
                    />
                  ) : (
                    <div className="flex h-8 w-11 shrink-0 items-center justify-center rounded border border-border bg-muted">
                      <SourceIcon sourceType={item.source_type} />
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">{item.title}</p>
                    <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                      {formatDuration(item.duration)} · {formatDate(item.created_at)}
                    </p>
                  </div>
                  {item.label && <Badge variant="secondary" className="shrink-0">{item.label}</Badge>}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Steps when empty */}
        {items.length === 0 && (
          <div className="space-y-1">
            <p className="section-label">How it works</p>
            <div className="space-y-px">
              {[
                { step: "01", text: "Paste a YouTube URL or upload an mp3 / mp4 file" },
                { step: "02", text: "Click Process inputs — transcription runs automatically" },
                { step: "03", text: "Read, annotate, translate, summarize, and export" },
              ].map(({ step, text }) => (
                <div className="flex items-center gap-3 px-3 py-2" key={step}>
                  <span className={cn("font-mono text-[10px] shrink-0 text-muted-foreground")}>{step}</span>
                  <p className="text-xs text-foreground">{text}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
