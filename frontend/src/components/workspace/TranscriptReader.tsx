import { ReactNode, useMemo, useState } from "react";
import { Copy, Download, ExternalLink, PanelRight, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { countWords, formatCount, formatDate, formatLength, sourceName } from "@/lib/format";
import { buildParagraphs, formatTimecode, segmentsMatching, youtubeTimeUrl } from "@/lib/transcript";
import { cn } from "@/lib/utils";
import type { TranscriptRecord, TranscriptSegment } from "@/types";

type View = "lines" | "paragraphs" | "plain";

const VIEWS: { id: View; label: string }[] = [
  { id: "lines", label: "Lines" },
  { id: "paragraphs", label: "Paragraphs" },
  { id: "plain", label: "Plain text" },
];

const languageNames = new Intl.DisplayNames(["en"], { type: "language" });

function languageName(code: string) {
  try {
    return languageNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function highlight(text: string, query: string): ReactNode {
  const needle = query.trim();
  if (!needle) return text;
  return text.split(new RegExp(`(${escapeRegExp(needle)})`, "ig")).map((part, index) =>
    index % 2 === 1 ? <mark key={index}>{part}</mark> : part,
  );
}

function joinText(segments: TranscriptSegment[]) {
  return segments.map((segment) => segment.text.trim()).join(" ");
}

type TranscriptReaderProps = {
  transcript: TranscriptRecord;
  onCopy: () => void;
  onOpenExport: () => void;
  onOpenTools?: () => void;
};

export function TranscriptReader({ transcript, onCopy, onOpenExport, onOpenTools }: TranscriptReaderProps) {
  const [view, setView] = useState<View>("paragraphs");
  const [query, setQuery] = useState("");

  const segments = transcript.transcript_json;
  const paragraphs = useMemo(() => buildParagraphs(segments), [segments]);
  const hits = useMemo(() => segmentsMatching(segments, query), [segments, query]);
  // Paragraph views match on the joined text, so a phrase split across two caption lines is found.
  const shownParagraphs = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? paragraphs.filter((p) => joinText(p).toLowerCase().includes(needle)) : paragraphs;
  }, [paragraphs, query]);
  const searching = query.trim().length > 0;
  const matchCount = view === "lines" ? hits.length : shownParagraphs.length;
  const matchUnit = view === "lines" ? "line" : "paragraph";
  const isYouTube = transcript.source_type === "youtube" && Boolean(transcript.video_id);

  const facts = [
    formatLength(transcript.duration),
    `${formatCount(countWords(transcript.transcript_text))} words`,
    languageName(transcript.language),
    transcript.video_published_at ? `published ${formatDate(transcript.video_published_at)}` : null,
  ].filter(Boolean);

  function timecode(seconds: number) {
    const label = formatTimecode(seconds);
    const className = cn(
      "select-none pt-[0.2rem] font-mono text-meta tabular-nums text-muted-foreground",
      // Paragraph view on phones puts the time above the text, so the text keeps the full width.
      view === "paragraphs" ? "justify-self-start sm:justify-self-end" : "text-right",
    );
    if (!isYouTube) return <span className={className}>{label}</span>;
    return (
      <a
        aria-label={`Open the video at ${label}`}
        className={cn(className, "rounded-sm hover:text-foreground hover:underline")}
        href={youtubeTimeUrl(transcript.video_id, seconds)}
        rel="noreferrer"
        target="_blank"
      >
        {label}
      </a>
    );
  }

  let body: ReactNode;
  if (view === "lines") {
    body = hits.map((segment, index) => (
      <div className="grid grid-cols-[3.5rem_1fr] gap-x-4 py-0.5 sm:grid-cols-[4.5rem_1fr]" key={`${segment.start}-${index}`}>
        {timecode(segment.start)}
        <p>{highlight(segment.text, query)}</p>
      </div>
    ));
  } else {
    body = shownParagraphs.map((paragraph) => (
      <div
        className={cn("grid gap-x-4 pb-5", view === "paragraphs" && "sm:grid-cols-[4.5rem_1fr]")}
        key={`${paragraph[0].start}-${paragraph.length}`}
      >
        {view === "paragraphs" ? timecode(paragraph[0].start) : null}
        <p>{highlight(joinText(paragraph), query)}</p>
      </div>
    ));
  }

  return (
    <article className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto">
        <header className="mx-auto max-w-reader px-4 pb-4 pt-6 sm:px-8 sm:pt-8">
          <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
            <span>{sourceName(transcript.source_type)}</span>
            {transcript.original_filename || transcript.channel ? <span aria-hidden>·</span> : null}
            <span className="truncate">{transcript.original_filename || transcript.channel}</span>
            {isYouTube ? <span aria-hidden>·</span> : null}
            {isYouTube ? (
              <a
                className="inline-flex items-center gap-1 rounded-sm underline-offset-2 hover:text-foreground hover:underline"
                href={youtubeTimeUrl(transcript.video_id, 0)}
                rel="noreferrer"
                target="_blank"
              >
                Watch
                <ExternalLink aria-hidden size={13} />
              </a>
            ) : null}
          </p>
          <h1 className="mt-1 text-xl font-semibold leading-snug sm:text-2xl">{transcript.title}</h1>
          <p className="mt-2 text-meta text-muted-foreground">{facts.join(" · ")}</p>
        </header>

        <div className="sticky top-0 z-10 border-y bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/85">
          <div className="mx-auto flex max-w-reader flex-wrap items-center gap-1.5 px-4 py-2 sm:gap-2 sm:px-8">
            <div aria-label="Layout" className="flex rounded border p-0.5" role="group">
              {VIEWS.map(({ id, label }) => (
                <button
                  aria-pressed={view === id}
                  className={cn(
                    "h-10 rounded-sm px-2 text-sm text-muted-foreground hover:text-foreground sm:h-8 sm:px-2.5",
                    view === id && "bg-muted font-medium text-foreground",
                  )}
                  key={id}
                  onClick={() => setView(id)}
                  type="button"
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="relative order-last w-full sm:order-none sm:w-auto sm:flex-1">
              <span className="sr-only">Search in transcript</span>
              <Search aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
              <input
                className="h-9 w-full rounded border border-input bg-background pl-9 pr-24 text-sm placeholder:text-muted-foreground"
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setQuery("");
                }}
                placeholder="Find in transcript"
                type="search"
                value={query}
              />
              {searching ? (
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-meta text-muted-foreground">
                  {matchCount === 1 ? `1 ${matchUnit}` : `${matchCount} ${matchUnit}s`}
                </span>
              ) : null}
            </label>

            <div className="ml-auto flex gap-1 sm:ml-0">
              <Button aria-label="Copy transcript" onClick={onCopy} size="sm" variant="ghost">
                <Copy aria-hidden size={15} />
                <span className="hidden sm:inline">Copy</span>
              </Button>
              <Button aria-label="Export transcript" onClick={onOpenExport} size="sm" variant="ghost">
                <Download aria-hidden size={15} />
                <span className="hidden sm:inline">Export</span>
              </Button>
              {onOpenTools ? (
                <Button className="xl:hidden" onClick={onOpenTools} size="sm" variant="outline">
                  <PanelRight aria-hidden size={15} />
                  Tools
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-reader px-4 pb-16 pt-6 text-read sm:px-8">
          {searching && matchCount === 0 ? (
            <p className="text-base text-muted-foreground">Nothing in this transcript contains “{query.trim()}”.</p>
          ) : segments.length === 0 ? (
            <p className="text-base text-muted-foreground">This transcript is empty.</p>
          ) : (
            body
          )}
        </div>
      </div>
    </article>
  );
}
