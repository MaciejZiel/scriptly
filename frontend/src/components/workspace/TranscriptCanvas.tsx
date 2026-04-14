import { Copy, ExternalLink, FileText, Globe, Languages, Search, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatDuration, readingTime } from "@/lib/utils";
import type { TranscriptRecord, TranscriptSegment } from "@/types";

function formatDate(value: string | null) {
  if (!value) {
    return "Unknown";
  }

  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function sourceLabel(sourceType: TranscriptRecord["source_type"]) {
  switch (sourceType) {
    case "audio":
      return "Audio upload";
    case "video":
      return "Video upload";
    case "youtube":
    default:
      return "YouTube";
  }
}

function formatSegmentTimestamp(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;

  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function highlightText(text: string, query: string) {
  if (!query.trim()) {
    return text;
  }

  const pattern = new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "ig");
  const parts = text.split(pattern);

  return parts.map((part, index) =>
    part.toLowerCase() === query.toLowerCase() ? (
      <mark className="rounded-md bg-primary/70 px-1 text-primary-foreground" key={`${part}-${index}`}>
        {part}
      </mark>
    ) : (
      <span key={`${part}-${index}`}>{part}</span>
    ),
  );
}

function renderTranscript(segments: TranscriptSegment[], query: string, includeTimestamps: boolean) {
  const filteredSegments = query.trim()
    ? segments.filter((segment) => segment.text.toLowerCase().includes(query.toLowerCase()))
    : segments;

  if (filteredSegments.length === 0) {
    return <p className="text-sm text-muted-foreground">No matches for that phrase.</p>;
  }

  return filteredSegments.map((segment, index) => (
    <p className="text-[15px] leading-8 text-foreground/95" key={`${segment.start}-${index}`}>
      {includeTimestamps ? (
        <span className="mr-3 rounded-full border border-border/70 bg-background/70 px-2 py-1 font-mono text-[11px] tracking-wide text-primary">
          {formatSegmentTimestamp(segment.start)}
        </span>
      ) : null}
      {highlightText(segment.text, query)}
    </p>
  ));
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
  const normalizedLanguage = transcriptItem.language.toLowerCase();
  const canTranslateFromEnglish = normalizedLanguage.startsWith("en");
  const canTranslateFromPolish = normalizedLanguage.startsWith("pl");
  const supportsTranslation = canTranslateFromEnglish || canTranslateFromPolish;
  const summaryAllowed = summaryEnabled && canTranslateFromEnglish;

  return (
    <Card className="surface-panel overflow-hidden border-white/10">
      <CardContent className="p-0">
        <div className="grid xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="min-w-0 px-7 py-7 sm:px-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-start">
              {transcriptItem.thumbnail_base64 ? (
                <img
                  alt={transcriptItem.title}
                  className="h-48 w-full max-w-[280px] rounded-[1.5rem] object-cover"
                  src={`data:image/jpeg;base64,${transcriptItem.thumbnail_base64}`}
                />
              ) : (
                <div className="flex h-48 w-full max-w-[280px] items-center justify-center rounded-[1.5rem] bg-secondary text-secondary-foreground">
                  No thumbnail
                </div>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary">{transcriptItem.language.toUpperCase()}</Badge>
                      <Badge variant="outline">{sourceLabel(transcriptItem.source_type)}</Badge>
                    </div>
                    <h2 className="display-title mt-4 text-4xl leading-tight">{transcriptItem.title}</h2>
                    <p className="mt-2 text-sm text-muted-foreground">{transcriptItem.original_filename || transcriptItem.channel}</p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Badge variant="outline">{formatDuration(transcriptItem.duration)}</Badge>
                    <Badge variant="outline">{readingTime(transcriptItem.transcript_text)} min read</Badge>
                    <Badge variant="outline">{formatDate(transcriptItem.video_published_at)}</Badge>
                  </div>
                </div>

                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <div className="flex items-center gap-3 rounded-full border border-white/10 bg-background/50 px-4 py-2">
                    <Switch checked={includeTimestamps} onCheckedChange={onIncludeTimestampsChange} />
                    <span className="text-sm">Show timestamps</span>
                  </div>

                  <div className="relative min-w-[260px] flex-1">
                    <Search className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground" size={16} />
                    <Input
                      className="pl-11"
                      onChange={(event) => onTranscriptSearchChange(event.target.value)}
                      placeholder="Search inside the transcript"
                      value={transcriptSearch}
                    />
                  </div>
                </div>
              </div>
            </div>

            <Separator className="my-6 bg-white/10" />

            <ScrollArea className="h-[calc(100vh-23rem)] min-h-[420px] pr-4">
              <div className="space-y-5 pr-2">{renderTranscript(transcriptItem.transcript_json, transcriptSearch, includeTimestamps)}</div>
            </ScrollArea>
          </div>

          <div className="border-t border-white/10 bg-background/35 xl:border-l xl:border-t-0">
            <div className="space-y-6 px-6 py-7">
              <div>
                <p className="text-sm font-semibold">Quick details</p>
                <p className="mt-1 text-xs leading-6 text-muted-foreground">
                  Tag the transcript, leave notes and keep exports close to the text.
                </p>
              </div>

              <div className="space-y-3">
                <div>
                  <p className="mb-2 text-xs uppercase tracking-[0.24em] text-muted-foreground">Label</p>
                  <Input
                    onBlur={onSaveLabel}
                    onChange={(event) => onLabelChange(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        onSaveLabel();
                      }
                    }}
                    placeholder="Research, podcast, interview..."
                    value={labelDraft}
                  />
                </div>

                <div>
                  <p className="mb-2 text-xs uppercase tracking-[0.24em] text-muted-foreground">Notes</p>
                  <Textarea
                    className="min-h-[140px]"
                    onBlur={onSaveNotes}
                    onChange={(event) => onNotesChange(event.target.value)}
                    placeholder="Capture takeaways, quotes or next actions..."
                    value={notesDraft}
                  />
                </div>
              </div>

              <Separator className="bg-white/10" />

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">Translation</p>
                    <p className="text-xs leading-6 text-muted-foreground">
                      {supportsTranslation
                        ? "Translate between English and Polish without leaving the workspace."
                        : "Translation is currently available only for English and Polish transcripts."}
                    </p>
                  </div>
                  <Languages className="text-primary" size={18} />
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={translating || !canTranslateFromEnglish}
                    onClick={() => onTranslate("en_to_pl")}
                    size="sm"
                    variant="outline"
                  >
                    EN -&gt; PL
                  </Button>
                  <Button
                    disabled={translating || !canTranslateFromPolish}
                    onClick={() => onTranslate("pl_to_en")}
                    size="sm"
                    variant="outline"
                  >
                    PL -&gt; EN
                  </Button>
                </div>

                {translatedText ? (
                  <div className="rounded-[1.5rem] border border-white/10 bg-background/50 p-4 text-sm leading-7">{translatedText}</div>
                ) : null}
              </div>

              <Separator className="bg-white/10" />

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">Summary</p>
                    <p className="text-xs leading-6 text-muted-foreground">
                      {canTranslateFromEnglish
                        ? "English-only summary through Hugging Face Inference API."
                        : "Summary is available for English transcripts when a Hugging Face API key is configured."}
                    </p>
                  </div>
                  <Sparkles className="text-primary" size={18} />
                </div>

                <Tooltip>
                  <TooltipTrigger asChild>
                    <div className="inline-flex">
                      <Button
                        disabled={!summaryAllowed || summarizing}
                        onClick={onSummarize}
                        size="sm"
                        variant={summaryAllowed ? "default" : "outline"}
                      >
                        {summarizing ? "Summarizing..." : "Generate summary"}
                      </Button>
                    </div>
                  </TooltipTrigger>
                  {!summaryEnabled ? <TooltipContent>Add a Hugging Face API key in Settings.</TooltipContent> : null}
                  {summaryEnabled && !canTranslateFromEnglish ? <TooltipContent>Summary is currently limited to English transcripts.</TooltipContent> : null}
                </Tooltip>

                {summary ? <div className="rounded-[1.5rem] border border-white/10 bg-background/50 p-4 text-sm leading-7">{summary}</div> : null}
              </div>

              <Separator className="bg-white/10" />

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold">Export</p>
                    <p className="text-xs leading-6 text-muted-foreground">Send the transcript out without losing the local original.</p>
                  </div>
                  <ExternalLink className="text-primary" size={18} />
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <Button onClick={() => void onCopy()} size="sm" variant="outline">
                    <Copy size={14} />
                    Copy
                  </Button>
                  <Button onClick={() => onExport("txt")} size="sm" variant="outline">
                    <FileText size={14} />
                    TXT
                  </Button>
                  <Button onClick={() => onExport("pdf")} size="sm" variant="outline">
                    <FileText size={14} />
                    PDF
                  </Button>
                  <Button onClick={() => onExport("docx")} size="sm" variant="outline">
                    <FileText size={14} />
                    DOCX
                  </Button>
                  <Button onClick={() => onExport("notion")} size="sm" variant="outline">
                    <ExternalLink size={14} />
                    Notion
                  </Button>
                  <Button onClick={() => onExport("gdocs")} size="sm" variant="outline">
                    <Globe size={14} />
                    GDocs
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
