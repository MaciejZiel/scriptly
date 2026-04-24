import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlignLeft,
  Blocks,
  Copy,
  Download,
  Languages,
  Maximize2,
  PanelRightOpen,
  Search,
  Sparkles,
  StickyNote,
  WrapText,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import type { ExportKind } from "@/lib/api";
import { cn, formatDuration, readingTime } from "@/lib/utils";
import type { TranscriptRecord, TranscriptSegment } from "@/types";

type SidebarTab = "notes" | "translate" | "summary" | "export";
type TranscriptViewMode = "segments" | "reader" | "paragraphs";

const SIDEBAR_TABS: { id: SidebarTab; label: string; icon: React.ElementType }[] = [
  { id: "notes", label: "Notes", icon: StickyNote },
  { id: "translate", label: "Translate", icon: Languages },
  { id: "summary", label: "Summary", icon: Sparkles },
  { id: "export", label: "Export", icon: Download },
];

const VIEW_MODES: { id: TranscriptViewMode; label: string; icon: React.ElementType }[] = [
  { id: "segments", label: "Segments", icon: Blocks },
  { id: "reader", label: "Reader", icon: AlignLeft },
  { id: "paragraphs", label: "Paragraphs", icon: WrapText },
];

function formatDate(value: string | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric" }).format(new Date(value));
}

function sourceLabel(sourceType: TranscriptRecord["source_type"]) {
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
  return text.split(pattern).map((part, index) =>
    part.toLowerCase() === query.toLowerCase() ? (
      <mark className="rounded bg-primary/20 px-0.5 text-foreground" key={index}>
        {part}
      </mark>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

function renderTranscript(segments: TranscriptSegment[], query: string, includeTimestamps: boolean) {
  const filtered = query.trim()
    ? segments.filter((segment) => segment.text.toLowerCase().includes(query.toLowerCase()))
    : segments;

  if (filtered.length === 0) {
    return <p className="px-2 text-xs text-muted-foreground">No matches for that phrase.</p>;
  }

  return filtered.map((segment, index) => (
    <article className="rounded px-2 py-2 transition-colors hover:bg-muted/30" key={`${segment.start}-${index}`}>
      {includeTimestamps ? (
        <p className="mb-1 font-mono text-[10px] text-muted-foreground">{formatSegmentTimestamp(segment.start)}</p>
      ) : null}
      <p className="text-sm leading-6 text-foreground/80 select-text">{highlightText(segment.text, query)}</p>
    </article>
  ));
}

function filterSegments(segments: TranscriptSegment[], query: string) {
  return query.trim()
    ? segments.filter((segment) => segment.text.toLowerCase().includes(query.toLowerCase()))
    : segments;
}

function buildParagraphs(segments: TranscriptSegment[]) {
  const paragraphs: TranscriptSegment[][] = [];

  for (const segment of segments) {
    const current = paragraphs[paragraphs.length - 1];
    if (!current) {
      paragraphs.push([segment]);
      continue;
    }

    const previous = current[current.length - 1];
    const gap = segment.start - previous.start;
    const endsSentence = /[.!?]["']?$/.test(previous.text.trim());

    if (gap > 12 || (endsSentence && current.length >= 3)) {
      paragraphs.push([segment]);
      continue;
    }

    current.push(segment);
  }

  return paragraphs;
}

function renderReaderTranscript(segments: TranscriptSegment[], query: string) {
  const filtered = filterSegments(segments, query);
  if (filtered.length === 0) {
    return <p className="px-2 text-xs text-muted-foreground">No matches for that phrase.</p>;
  }

  const joined = filtered.map((segment) => segment.text.trim()).join(" ");
  return (
    <div className="select-text rounded-xl border border-border/40 bg-card/30 px-6 py-5 text-[15px] leading-8 text-foreground/90">
      {highlightText(joined, query)}
    </div>
  );
}

function renderParagraphTranscript(segments: TranscriptSegment[], query: string, includeTimestamps: boolean) {
  const filtered = filterSegments(segments, query);
  if (filtered.length === 0) {
    return <p className="px-2 text-xs text-muted-foreground">No matches for that phrase.</p>;
  }

  return buildParagraphs(filtered).map((paragraph, index) => (
    <article className="rounded-xl border border-border/40 bg-card/20 px-5 py-4" key={`${paragraph[0]?.start}-${index}`}>
      {includeTimestamps ? (
        <p className="mb-2 font-mono text-[10px] text-muted-foreground">{formatSegmentTimestamp(paragraph[0].start)}</p>
      ) : null}
      <p className="text-[14px] leading-7 text-foreground/85 select-text">
        {paragraph.map((segment, segmentIndex) => (
          <span key={`${segment.start}-${segmentIndex}`}>
            {segmentIndex > 0 ? " " : null}
            {highlightText(segment.text, query)}
          </span>
        ))}
      </p>
    </article>
  ));
}

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col border-r px-3 first:pl-0 last:border-0">
      <span className="text-[9px] font-bold uppercase tracking-wider text-muted-foreground/50">{label}</span>
      <span className="font-mono text-[11px] font-medium text-foreground/70">{value}</span>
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
  onSaveLabel: () => Promise<unknown> | void;
  onSaveNotes: () => Promise<unknown> | void;
  translatedText: string | null;
  translating: boolean;
  onTranslate: (direction: "pl_to_en" | "en_to_pl") => void;
  summary: string | null;
  summarizing: boolean;
  summaryEnabled: boolean;
  onSummarize: () => void;
  onCopy: () => Promise<void>;
  onExport: (kind: ExportKind) => Promise<void> | void;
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
  const [viewMode, setViewMode] = useState<TranscriptViewMode>("paragraphs");
  const [isFullscreenOpen, setIsFullscreenOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const toast = useToast();

  const lang = transcriptItem.language.toLowerCase();
  const canTranslateFromEn = lang.startsWith("en");
  const canTranslateFromPl = lang.startsWith("pl");
  const summaryAllowed = summaryEnabled && canTranslateFromEn;

  const wordCount = transcriptItem.transcript_text.trim().split(/\s+/).filter(Boolean).length;
  const wordCountLabel = wordCount >= 1000 ? `${(wordCount / 1000).toFixed(1)}k` : String(wordCount);
  const transcriptContent = useMemo(() => {
    if (viewMode === "reader") {
      return renderReaderTranscript(transcriptItem.transcript_json, transcriptSearch);
    }
    if (viewMode === "paragraphs") {
      return renderParagraphTranscript(transcriptItem.transcript_json, transcriptSearch, includeTimestamps);
    }
    return renderTranscript(transcriptItem.transcript_json, transcriptSearch, includeTimestamps);
  }, [includeTimestamps, transcriptItem.transcript_json, transcriptSearch, viewMode]);

  useEffect(() => {
    if (!isFullscreenOpen && !mobileSidebarOpen) {
      return;
    }

    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsFullscreenOpen(false);
        setMobileSidebarOpen(false);
      }
    }

    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isFullscreenOpen, mobileSidebarOpen]);

  async function handleCopy() {
    try {
      await onCopy();
      toast.success("Transcript copied to clipboard");
    } catch {
      toast.error("Copy failed — check browser permissions");
    }
  }

  async function handleSaveLabel() {
    try {
      await onSaveLabel();
      toast.success("Label saved");
    } catch {
      // parent hooks already record the error into state, just notify.
      toast.error("Could not save label");
    }
  }

  async function handleSaveNotes() {
    try {
      await onSaveNotes();
      toast.success("Notes saved");
    } catch {
      toast.error("Could not save notes");
    }
  }

  async function handleExport(kind: ExportKind) {
    try {
      await onExport(kind);
    } catch {
      // WorkspacePage shows the inline error; don't double-toast.
    }
  }

  const sidebarBody = (
    <ScrollArea className="flex-1">
      <div className="space-y-6 p-4">
        {sidebarTab === "notes" ? (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50">Label</p>
              <Input
                className="h-8 border-border/50 bg-background text-xs"
                onBlur={() => void handleSaveLabel()}
                onChange={(event) => onLabelChange(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void handleSaveLabel();
                  }
                }}
                placeholder="Transcript label..."
                value={labelDraft}
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50">Notes</p>
                <Button
                  className="h-6 px-2 text-[9px] font-bold uppercase tracking-widest"
                  onClick={() => void handleSaveNotes()}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  Save
                </Button>
              </div>
              <Textarea
                className="min-h-[300px] resize-none border-border/50 bg-background text-xs leading-relaxed"
                onBlur={() => void handleSaveNotes()}
                onChange={(event) => onNotesChange(event.target.value)}
                placeholder="Working notes..."
                value={notesDraft}
              />
            </div>
          </div>
        ) : null}

        {sidebarTab === "translate" ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2">
              <Button
                className="h-10 justify-start gap-3 rounded border-border/40 bg-background px-3 text-left hover:bg-secondary/50"
                disabled={translating || !canTranslateFromEn}
                onClick={() => onTranslate("en_to_pl")}
                variant="outline"
              >
                <Languages size={12} className="text-muted-foreground" />
                <div className="flex flex-col leading-none">
                  <span className="text-[11px] font-bold">English -&gt; Polish</span>
                  <span className="mt-1 text-[9px] uppercase text-muted-foreground/50">Machine translation</span>
                </div>
              </Button>
              <Button
                className="h-10 justify-start gap-3 rounded border-border/40 bg-background px-3 text-left hover:bg-secondary/50"
                disabled={translating || !canTranslateFromPl}
                onClick={() => onTranslate("pl_to_en")}
                variant="outline"
              >
                <Languages size={12} className="text-muted-foreground" />
                <div className="flex flex-col leading-none">
                  <span className="text-[11px] font-bold">Polish -&gt; English</span>
                  <span className="mt-1 text-[9px] uppercase text-muted-foreground/50">Machine translation</span>
                </div>
              </Button>
            </div>
            {translating ? (
              <p className="text-[10px] font-medium text-muted-foreground/70">Translating (large transcripts are chunked)...</p>
            ) : null}
            {translatedText ? (
              <div className="rounded border border-border/40 bg-background p-3 text-[11px] leading-relaxed text-foreground/80 select-text">
                {translatedText}
              </div>
            ) : null}
          </div>
        ) : null}

        {sidebarTab === "summary" ? (
          <div className="space-y-4">
            {!summaryEnabled ? (
              <p className="rounded border border-dashed border-border/50 bg-muted/20 p-3 text-[11px] leading-relaxed text-muted-foreground">
                Add a Gemini API key in Settings to enable AI summaries.
              </p>
            ) : !canTranslateFromEn ? (
              <p className="rounded border border-dashed border-border/50 bg-muted/20 p-3 text-[11px] leading-relaxed text-muted-foreground">
                Summaries are currently available only for English transcripts — translate first if needed.
              </p>
            ) : null}
            <Button
              className="h-9 w-full rounded text-[10px] font-bold uppercase tracking-widest shadow-sm"
              disabled={!summaryAllowed || summarizing}
              onClick={onSummarize}
            >
              {summarizing ? "Analyzing Archive..." : "Generate AI Summary"}
            </Button>
            {summary ? (
              <div className="rounded border border-border/40 bg-background p-3 text-[11px] leading-relaxed text-foreground/80 select-text">
                <div className="mb-2 flex items-center gap-2">
                  <Sparkles size={10} className="text-muted-foreground/60" />
                  <span className="text-[9px] font-bold uppercase tracking-widest text-muted-foreground/60">Automated Summary</span>
                </div>
                {summary}
              </div>
            ) : null}
          </div>
        ) : null}

        {sidebarTab === "export" ? (
          <div className="space-y-5">
            <div className="space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/50">Local Export</p>
              <div className="grid gap-1">
                {(
                  [
                    { kind: "txt", label: "Plain Text (.txt)" },
                    { kind: "pdf", label: "Print Ready (.pdf)" },
                    { kind: "docx", label: "Word Document (.docx)" },
                  ] as const
                ).map(({ kind, label }) => (
                  <button
                    className="flex h-8 w-full items-center justify-between rounded border border-border/30 bg-background px-3 transition-colors hover:bg-secondary/50"
                    key={kind}
                    onClick={() => void handleExport(kind)}
                    type="button"
                  >
                    <span className="text-[10px] font-bold uppercase tracking-tighter text-foreground/70">{label}</span>
                    <Download size={11} className="text-muted-foreground/30" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </ScrollArea>
  );

  const sidebarTabsRow = (
    <div className="grid shrink-0 grid-cols-4 border-b bg-background p-1">
      {SIDEBAR_TABS.map(({ id, icon: Icon, label }) => (
        <button
          aria-label={`Open ${label} panel`}
          aria-pressed={sidebarTab === id}
          className={cn(
            "flex flex-col items-center justify-center rounded py-2 transition-colors",
            sidebarTab === id
              ? "bg-secondary text-secondary-foreground shadow-sm"
              : "text-muted-foreground/50 hover:text-muted-foreground",
          )}
          key={id}
          onClick={() => setSidebarTab(id)}
          title={label}
          type="button"
        >
          <Icon size={14} />
          <span className="mt-1 text-[9px] font-bold uppercase tracking-tight">{label}</span>
        </button>
      ))}
    </div>
  );

  return (
    <>
      <div className="flex h-full flex-col overflow-hidden bg-background">
        <div className="flex shrink-0 items-center gap-4 border-b bg-muted/5 px-4 py-2.5">
          <div className="h-8 w-12 shrink-0 overflow-hidden rounded-sm border bg-muted">
            {transcriptItem.thumbnail_base64 ? (
              <img
                alt=""
                className="h-full w-full object-cover grayscale"
                src={`data:image/jpeg;base64,${transcriptItem.thumbnail_base64}`}
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center font-mono text-[8px] font-bold uppercase text-muted-foreground/40">
                {sourceLabel(transcriptItem.source_type).slice(0, 3)}
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold leading-tight" title={transcriptItem.title}>
              {transcriptItem.title}
            </p>
            <p className="mt-0.5 truncate text-[10px] font-medium uppercase tracking-tighter text-muted-foreground/50">
              {transcriptItem.original_filename || transcriptItem.channel}
            </p>
          </div>

          <div className="hidden shrink-0 items-center xl:flex">
            <StatChip label="Duration" value={formatDuration(transcriptItem.duration)} />
            <StatChip label="Words" value={wordCountLabel} />
            <StatChip label="Reading" value={`${readingTime(transcriptItem.transcript_text)}m`} />
            {transcriptItem.video_published_at ? (
              <StatChip label="Published" value={formatDate(transcriptItem.video_published_at)} />
            ) : null}
            <StatChip label="Saved" value={formatDate(transcriptItem.created_at)} />
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col border-r">
            <div className="flex shrink-0 flex-wrap items-center gap-2 border-b bg-background px-3 py-1.5">
              <div className="flex items-center gap-2">
                <Switch
                  checked={includeTimestamps}
                  id="ts-toggle"
                  onCheckedChange={onIncludeTimestampsChange}
                  className="scale-75"
                />
                <label
                  className="cursor-pointer select-none text-[10px] font-bold uppercase tracking-wider text-muted-foreground/60"
                  htmlFor="ts-toggle"
                >
                  Timestamps
                </label>
              </div>

              <div className="relative max-w-sm min-w-[160px] flex-1">
                <Search
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground/40"
                  size={11}
                />
                <Input
                  aria-label="Search transcript"
                  className="h-7 border-border/50 bg-muted/20 pl-8 text-[11px] focus-visible:ring-1"
                  onChange={(event) => onTranscriptSearchChange(event.target.value)}
                  placeholder="Search transcript..."
                  value={transcriptSearch}
                />
              </div>

              <div className="ml-auto flex flex-wrap items-center gap-2">
                <Button
                  className="h-7 px-3 text-[10px] font-bold uppercase tracking-tighter"
                  onClick={() => setIsFullscreenOpen(true)}
                  size="sm"
                  variant="outline"
                >
                  <Maximize2 size={11} className="mr-1.5" />
                  Focus
                </Button>

                <Button
                  className="h-7 px-3 text-[10px] font-bold uppercase tracking-tighter"
                  onClick={() => void handleCopy()}
                  size="sm"
                  variant="outline"
                >
                  <Copy size={11} className="mr-1.5" />
                  Copy
                </Button>

                <Button
                  aria-label="Open transcript tools"
                  className="h-7 px-3 text-[10px] font-bold uppercase tracking-tighter xl:hidden"
                  onClick={() => setMobileSidebarOpen(true)}
                  size="sm"
                  variant="outline"
                >
                  <PanelRightOpen size={11} className="mr-1.5" />
                  Tools
                </Button>
              </div>
            </div>

            <div className="flex shrink-0 items-center justify-between gap-3 border-b bg-muted/10 px-3 py-2">
              <div className="flex flex-wrap items-center gap-2">
                {VIEW_MODES.map(({ id, label, icon: Icon }) => (
                  <Button
                    aria-pressed={viewMode === id}
                    className="h-7 gap-1.5 px-2.5 text-[10px] font-bold uppercase tracking-tight"
                    key={id}
                    onClick={() => setViewMode(id)}
                    size="sm"
                    variant={viewMode === id ? "default" : "outline"}
                  >
                    <Icon size={11} />
                    {label}
                  </Button>
                ))}
              </div>
              <span className="hidden text-[10px] font-medium text-muted-foreground/70 md:inline">
                {viewMode === "segments"
                  ? "Original chunks"
                  : viewMode === "reader"
                    ? "Continuous reading view"
                    : "Auto-grouped paragraphs"}
              </span>
            </div>

            <ScrollArea className="flex min-h-0 flex-1">
              <div
                className={cn(
                  "mx-auto px-6 py-8",
                  viewMode === "segments" ? "max-w-2xl space-y-0.5" : "max-w-3xl space-y-4",
                )}
              >
                {transcriptContent}
              </div>
            </ScrollArea>
          </div>

          <aside className="hidden w-[280px] shrink-0 flex-col bg-muted/5 xl:flex">
            {sidebarTabsRow}
            {sidebarBody}
          </aside>
        </div>
      </div>

      {mobileSidebarOpen && typeof document !== "undefined"
        ? createPortal(
            <div
              aria-modal="true"
              className="fixed inset-0 z-[110] xl:hidden"
              role="dialog"
            >
              <div
                className="absolute inset-0 bg-background/70 backdrop-blur-[1px]"
                onClick={() => setMobileSidebarOpen(false)}
              />
              <aside className="absolute inset-y-0 right-0 flex w-full max-w-[320px] flex-col border-l bg-card shadow-2xl">
                <div className="flex shrink-0 items-center justify-between border-b px-3 py-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/70">Transcript tools</span>
                  <Button
                    aria-label="Close transcript tools"
                    className="h-7 w-7"
                    onClick={() => setMobileSidebarOpen(false)}
                    size="icon"
                    variant="ghost"
                  >
                    <X size={14} />
                  </Button>
                </div>
                {sidebarTabsRow}
                {sidebarBody}
              </aside>
            </div>,
            document.body,
          )
        : null}

      {isFullscreenOpen && typeof document !== "undefined"
        ? createPortal(
            <div className="fixed inset-0 z-[120] bg-background/90 p-4 backdrop-blur-sm">
              <div className="mx-auto flex h-full max-w-6xl flex-col overflow-hidden rounded-lg border bg-background shadow-2xl">
                <div className="flex items-center justify-between border-b px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold" title={transcriptItem.title}>
                      {transcriptItem.title}
                    </p>
                    <p className="text-[11px] text-muted-foreground">Fullscreen transcript preview</p>
                  </div>
                  <Button
                    aria-label="Close fullscreen transcript"
                    onClick={() => setIsFullscreenOpen(false)}
                    size="sm"
                    variant="ghost"
                  >
                    <X size={14} className="mr-1.5" />
                    Close
                  </Button>
                </div>
                <ScrollArea className="min-h-0 flex-1">
                  <div
                    className={cn(
                      "mx-auto px-8 py-8",
                      viewMode === "segments" ? "max-w-4xl space-y-1" : "max-w-5xl space-y-5",
                    )}
                  >
                    {transcriptContent}
                  </div>
                </ScrollArea>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
