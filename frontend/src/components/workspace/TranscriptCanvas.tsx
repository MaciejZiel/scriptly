import { useState } from "react";
import { Copy, Download, FileText, Languages, Search, Sparkles, StickyNote } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn, formatDuration, readingTime } from "@/lib/utils";
import type { TranscriptRecord, TranscriptSegment } from "@/types";

type SidebarTab = "notes" | "translate" | "summary" | "export";

const SIDEBAR_TABS: { id: SidebarTab; label: string; icon: React.ElementType }[] = [
  { id: "notes", label: "Notes", icon: StickyNote },
  { id: "translate", label: "Translate", icon: Languages },
  { id: "summary", label: "Summary", icon: Sparkles },
  { id: "export", label: "Export", icon: Download },
];

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
}

function sourceLabel(sourceType: TranscriptRecord["source_type"]) {
  switch (sourceType) {
    case "audio": return "Audio";
    case "video": return "Video";
    case "youtube": default: return "YouTube";
  }
}

function formatSegmentTimestamp(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function highlightText(text: string, query: string) {
  if (!query.trim()) return text;
  const pattern = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
  return text.split(pattern).map((part, i) =>
    part.toLowerCase() === query.toLowerCase()
      ? <mark className="rounded bg-primary/20 px-0.5 text-foreground" key={i}>{part}</mark>
      : <span key={i}>{part}</span>
  );
}

function renderTranscript(segments: TranscriptSegment[], query: string, includeTimestamps: boolean) {
  const filtered = query.trim()
    ? segments.filter((s) => s.text.toLowerCase().includes(query.toLowerCase()))
    : segments;

  if (filtered.length === 0) {
    return <p className="px-2 text-xs text-muted-foreground">No matches for that phrase.</p>;
  }

  return filtered.map((segment, i) => (
    <article className="rounded px-2 py-2 transition-colors hover:bg-muted/30" key={`${segment.start}-${i}`}>
      {includeTimestamps && (
        <p className="mb-1 font-mono text-[10px] text-muted-foreground">{formatSegmentTimestamp(segment.start)}</p>
      )}
      <p className="text-sm leading-6 text-foreground">{highlightText(segment.text, query)}</p>
    </article>
  ));
}

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-1">
      <span className="font-mono text-xs font-medium text-foreground">{value}</span>
      <span className="text-[10px] text-muted-foreground">{label}</span>
    </div>
  );
}

type TranscriptCanvasProps = {
  transcriptItem: TranscriptRecord;
  transcriptSearch: string;
  onTranscriptSearchChange: (value: string) => void;
  includeTimestamps: boolean;
  onIncludeTimestampsChange: (value: boolean) => void;
  labelDraft: string;
  notesDraft: string;
  onLabelChange: (value: string) => void;
  onNotesChange: (value: string) => void;
  onSaveLabel: () => void;
  onSaveNotes: () => void;
  translatedText: string | null;
  translating: boolean;
  onTranslate: (direction: "pl_to_en" | "en_to_pl") => void;
  summary: string | null;
  summarizing: boolean;
  summaryEnabled: boolean;
  onSummarize: () => void;
  onCopy: () => Promise<void>;
  onExport: (kind: "txt" | "pdf" | "docx" | "notion" | "gdocs") => void;
};

export function TranscriptCanvas({
  transcriptItem,
  transcriptSearch,
  onTranscriptSearchChange,
  includeTimestamps,
  onIncludeTimestampsChange,
  labelDraft,
  notesDraft,
  onLabelChange,
  onNotesChange,
  onSaveLabel,
  onSaveNotes,
  translatedText,
  translating,
  onTranslate,
  summary,
  summarizing,
  summaryEnabled,
  onSummarize,
  onCopy,
  onExport,
}: TranscriptCanvasProps) {
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>("notes");

  const lang = transcriptItem.language.toLowerCase();
  const canTranslateFromEn = lang.startsWith("en");
  const canTranslateFromPl = lang.startsWith("pl");
  const supportsTranslation = canTranslateFromEn || canTranslateFromPl;
  const summaryAllowed = summaryEnabled && canTranslateFromEn;

  const wordCount = transcriptItem.transcript_text.trim().split(/\s+/).filter(Boolean).length;
  const wordCountLabel = wordCount >= 1000 ? `${(wordCount / 1000).toFixed(1)}k` : String(wordCount);

  return (
    <Card className="flex h-full flex-col overflow-hidden rounded-none border-x-0 border-b-0 border-t border-border">
      <CardContent className="flex min-h-0 flex-1 flex-col p-0">

        {/* ── Info bar ───────────────────────────────────────────── */}
        <div className="flex shrink-0 items-center gap-3 border-b border-border px-4 py-2.5">
          {transcriptItem.thumbnail_base64 ? (
            <img
              alt=""
              className="h-8 w-12 shrink-0 rounded object-cover"
              src={`data:image/jpeg;base64,${transcriptItem.thumbnail_base64}`}
            />
          ) : (
            <div className="flex h-8 w-12 shrink-0 items-center justify-center rounded border border-border bg-muted font-mono text-[9px] text-muted-foreground">
              {sourceLabel(transcriptItem.source_type).slice(0, 3).toUpperCase()}
            </div>
          )}

          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight">{transcriptItem.title}</p>
            <p className="truncate text-xs text-muted-foreground">
              {transcriptItem.original_filename || transcriptItem.channel}
            </p>
          </div>

          {/* Stat chips */}
          <div className="hidden shrink-0 items-center divide-x divide-border xl:flex">
            <div className="px-3">
              <StatChip label="duration" value={formatDuration(transcriptItem.duration)} />
            </div>
            <div className="px-3">
              <StatChip label="words" value={wordCountLabel} />
            </div>
            <div className="px-3">
              <StatChip label="min read" value={String(readingTime(transcriptItem.transcript_text))} />
            </div>
            <div className="px-3">
              <StatChip label="published" value={formatDate(transcriptItem.video_published_at)} />
            </div>
          </div>

          {/* Badges */}
          <div className="flex shrink-0 items-center gap-1.5">
            <Badge variant="outline">{sourceLabel(transcriptItem.source_type)}</Badge>
            <Badge variant="outline">{transcriptItem.language.toUpperCase()}</Badge>
            {transcriptItem.label ? <Badge variant="secondary">{transcriptItem.label}</Badge> : null}
          </div>
        </div>

        {/* ── Two-column workspace ───────────────────────────────── */}
        <div className="flex min-h-0 flex-1">

          {/* Transcript column */}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col border-r border-border">
            {/* Toolbar */}
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-1.5">
              <div className="flex items-center gap-2">
                <Switch
                  checked={includeTimestamps}
                  id="ts-toggle"
                  onCheckedChange={onIncludeTimestampsChange}
                />
                <label className="cursor-pointer select-none text-xs text-muted-foreground" htmlFor="ts-toggle">
                  Timestamps
                </label>
              </div>
              <div className="flex-1" />
              <div className="relative w-52">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
                  size={12}
                />
                <Input
                  className="h-7 pl-8 text-xs"
                  onChange={(e) => onTranscriptSearchChange(e.target.value)}
                  placeholder="Search transcript…"
                  value={transcriptSearch}
                />
              </div>
              <Button onClick={() => void onCopy()} size="sm" variant="ghost">
                <Copy size={13} />
                Copy
              </Button>
            </div>

            {/* Transcript scroll */}
            <ScrollArea className="flex-1">
              <div className="space-y-0.5 px-3 py-3">
                {renderTranscript(transcriptItem.transcript_json, transcriptSearch, includeTimestamps)}
              </div>
            </ScrollArea>
          </div>

          {/* ── Tools sidebar ─────────────────────────────────────── */}
          <aside className="hidden w-72 shrink-0 flex-col xl:flex">
            {/* Tab bar */}
            <div className="flex shrink-0 border-b border-border">
              {SIDEBAR_TABS.map(({ id, label, icon: Icon }) => (
                <button
                  className={cn(
                    "flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition-colors",
                    sidebarTab === id
                      ? "border-b-2 border-primary text-foreground"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                  key={id}
                  onClick={() => setSidebarTab(id)}
                  type="button"
                >
                  <Icon size={13} />
                  {label}
                </button>
              ))}
            </div>

            {/* Tab content */}
            <ScrollArea className="flex-1">
              <div className="p-4">

                {/* ── Notes ── */}
                {sidebarTab === "notes" && (
                  <div className="space-y-3">
                    <div>
                      <p className="mb-1.5 section-label">Label</p>
                      <Input
                        className="h-7 text-xs"
                        onBlur={onSaveLabel}
                        onChange={(e) => onLabelChange(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); onSaveLabel(); } }}
                        placeholder="Research, podcast, interview…"
                        value={labelDraft}
                      />
                    </div>
                    <div>
                      <p className="mb-1.5 section-label">Notes</p>
                      <Textarea
                        className="min-h-[120px] resize-none text-xs"
                        onBlur={onSaveNotes}
                        onChange={(e) => onNotesChange(e.target.value)}
                        placeholder="Takeaways, quotes, next actions…"
                        value={notesDraft}
                      />
                    </div>
                    <p className="text-[10px] text-muted-foreground">Saved automatically on blur or Enter.</p>
                  </div>
                )}

                {/* ── Translate ── */}
                {sidebarTab === "translate" && (
                  <div className="space-y-3">
                    <p className="text-xs text-muted-foreground">
                      {supportsTranslation
                        ? "Translate the transcript without leaving the workspace."
                        : "Translation is currently available for English and Polish transcripts."}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        className="flex-col gap-0.5 h-auto py-2.5"
                        disabled={translating || !canTranslateFromEn}
                        onClick={() => onTranslate("en_to_pl")}
                        size="sm"
                        variant="outline"
                      >
                        <span className="text-xs font-semibold">EN → PL</span>
                        <span className="text-[10px] text-muted-foreground font-normal">English to Polish</span>
                      </Button>
                      <Button
                        className="flex-col gap-0.5 h-auto py-2.5"
                        disabled={translating || !canTranslateFromPl}
                        onClick={() => onTranslate("pl_to_en")}
                        size="sm"
                        variant="outline"
                      >
                        <span className="text-xs font-semibold">PL → EN</span>
                        <span className="text-[10px] text-muted-foreground font-normal">Polish to English</span>
                      </Button>
                    </div>
                    {translating && (
                      <p className="text-xs text-muted-foreground">Translating…</p>
                    )}
                    {translatedText && (
                      <div className="rounded border border-border bg-muted/20 p-3 text-xs leading-5">
                        {translatedText}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Summary ── */}
                {sidebarTab === "summary" && (
                  <div className="space-y-3">
                    <p className="text-xs text-muted-foreground">
                      {canTranslateFromEn
                        ? "Generate an AI summary of this transcript using Hugging Face."
                        : "Summarization is currently limited to English transcripts."}
                    </p>
                    {!summaryEnabled && (
                      <div className="rounded border border-border bg-muted/20 p-3 text-xs text-muted-foreground">
                        Add a Hugging Face API key in{" "}
                        <a className="text-primary underline-offset-2 hover:underline" href="/settings">
                          Settings
                        </a>{" "}
                        to enable summarization.
                      </div>
                    )}
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <div className="inline-flex w-full">
                          <Button
                            className="w-full"
                            disabled={!summaryAllowed || summarizing}
                            onClick={onSummarize}
                            size="sm"
                            variant={summaryAllowed ? "default" : "outline"}
                          >
                            <Sparkles size={13} />
                            {summarizing ? "Summarizing…" : "Generate summary"}
                          </Button>
                        </div>
                      </TooltipTrigger>
                      {!summaryEnabled && <TooltipContent>Hugging Face API key required.</TooltipContent>}
                      {summaryEnabled && !canTranslateFromEn && (
                        <TooltipContent>English transcripts only.</TooltipContent>
                      )}
                    </Tooltip>
                    {summary && (
                      <div className="rounded border border-border bg-muted/20 p-3 text-xs leading-5">
                        {summary}
                      </div>
                    )}
                  </div>
                )}

                {/* ── Export ── */}
                {sidebarTab === "export" && (
                  <div className="space-y-3">
                    <p className="section-label">Download</p>
                    <div className="space-y-1.5">
                      {(
                        [
                          { kind: "txt", label: "Plain text", desc: ".txt file" },
                          { kind: "pdf", label: "PDF document", desc: ".pdf file" },
                          { kind: "docx", label: "Word document", desc: ".docx file" },
                        ] as const
                      ).map(({ kind, label, desc }) => (
                        <button
                          className="flex w-full items-center justify-between rounded border border-border bg-muted/10 px-3 py-2 transition-colors hover:bg-muted/30"
                          key={kind}
                          onClick={() => onExport(kind)}
                          type="button"
                        >
                          <span className="text-xs font-medium">{label}</span>
                          <span className="font-mono text-[10px] text-muted-foreground">{desc}</span>
                        </button>
                      ))}
                    </div>

                    <p className="section-label mt-2">Send to</p>
                    <div className="space-y-1.5">
                      <button
                        className="flex w-full items-center justify-between rounded border border-border bg-muted/10 px-3 py-2 transition-colors hover:bg-muted/30"
                        onClick={() => onExport("notion")}
                        type="button"
                      >
                        <span className="text-xs font-medium">Notion</span>
                        <Badge variant="outline">API key</Badge>
                      </button>
                      <button
                        className="flex w-full items-center justify-between rounded border border-border bg-muted/10 px-3 py-2 transition-colors hover:bg-muted/30"
                        onClick={() => onExport("gdocs")}
                        type="button"
                      >
                        <span className="text-xs font-medium">Google Docs</span>
                        <Badge variant="outline">OAuth</Badge>
                      </button>
                    </div>
                    <p className="text-[10px] text-muted-foreground">
                      Notion and Google Docs require API keys configured in{" "}
                      <a className="text-primary underline-offset-2 hover:underline" href="/settings">
                        Settings
                      </a>
                      .
                    </p>
                  </div>
                )}

              </div>
            </ScrollArea>
          </aside>
        </div>
      </CardContent>
    </Card>
  );
}
