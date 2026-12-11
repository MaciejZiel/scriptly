import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Copy, Download, ExternalLink, FileAudio2, FileVideo, PanelRight, Search, Youtube } from "lucide-react";

import { Thumbnail } from "@/components/Thumbnail";
import { Button } from "@/components/ui/button";
import { TapeSpine } from "@/components/workspace/TapeSpine";
import { countWords, formatCount, formatDate, sourceName } from "@/lib/format";
import { matchTimes, speechRate } from "@/lib/speechRate";
import { buildParagraphs, formatTimecode, youtubeTimeUrl } from "@/lib/transcript";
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

/** Splits text around the query; odd indexes are the matches. */
function splitMatches(text: string, needle: string) {
  return needle ? text.split(new RegExp(`(${escapeRegExp(needle)})`, "ig")) : [text];
}

function joinText(segments: TranscriptSegment[]) {
  return segments.map((segment) => segment.text.trim()).join(" ");
}

function SourceIcon({ sourceType }: { sourceType: string }) {
  const Icon = sourceType === "audio" ? FileAudio2 : sourceType === "video" ? FileVideo : Youtube;
  return <Icon aria-hidden className="shrink-0" size={16} />;
}

type TranscriptReaderProps = {
  transcript: TranscriptRecord;
  /** Another transcript was picked and is on its way; this one stays readable but dimmed. */
  loading?: boolean;
  onCopy: () => void;
  onOpenExport: () => void;
  onOpenTools?: () => void;
};

export function TranscriptReader({ transcript, loading = false, onCopy, onOpenExport, onOpenTools }: TranscriptReaderProps) {
  const [view, setView] = useState<View>("paragraphs");
  const [query, setQuery] = useState("");
  const [current, setCurrent] = useState(0);
  // Phones keep the find field folded behind an icon until it is wanted.
  const [findOpen, setFindOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const findRef = useRef<HTMLInputElement>(null);

  const segments = transcript.transcript_json;
  const paragraphs = useMemo(() => buildParagraphs(segments), [segments]);
  const rate = useMemo(() => speechRate(segments, transcript.duration), [segments, transcript.duration]);
  // Paragraph views search the joined text, so a phrase split across two caption lines is found.
  const blocks = useMemo(
    () =>
      view === "lines"
        ? segments.map((segment) => ({ start: segment.start, text: segment.text }))
        : paragraphs.map((paragraph) => ({ start: paragraph[0].start, text: joinText(paragraph) })),
    [view, segments, paragraphs],
  );
  const starts = useMemo(() => blocks.map((block) => block.start), [blocks]);
  const needle = query.trim();
  const searching = needle.length > 0;
  const parts = useMemo(() => blocks.map((block) => splitMatches(block.text, needle)), [blocks, needle]);
  const matchCount = parts.reduce((total, split) => total + (split.length - 1) / 2, 0);
  // Clamped, because a refetch can change the captions under an open search.
  const active = Math.min(current, Math.max(matchCount - 1, 0));
  const hits = useMemo(() => (rate ? matchTimes(starts, parts, rate.total) : []), [rate, starts, parts]);

  useEffect(() => setCurrent(0), [needle, view]);

  useEffect(() => {
    if (!searching) return;
    bodyRef.current?.querySelector(`[data-match="${active}"]`)?.scrollIntoView?.({ block: "center" });
  }, [active, searching, parts]);

  function step(by: number) {
    if (matchCount > 0) setCurrent((active + by + matchCount) % matchCount);
  }

  function toggleFind() {
    if (findOpen || searching) {
      setFindOpen(false);
      setQuery("");
      return;
    }
    setFindOpen(true);
    requestAnimationFrame(() => findRef.current?.focus());
  }

  const isYouTube = transcript.source_type === "youtube" && Boolean(transcript.video_id);
  const words = countWords(transcript.transcript_text);
  const origin = transcript.original_filename || transcript.channel;

  function timecode(seconds: number) {
    const label = formatTimecode(seconds);
    const className = cn(
      "num select-none text-xs text-faint group-data-[here]:font-semibold group-data-[here]:text-signal",
      view === "lines" && "text-right",
    );
    if (!isYouTube) return <span className={className}>{label}</span>;
    return (
      <a
        aria-label={`Open the video at ${label}`}
        className={cn(className, "self-start rounded-sm hover:text-foreground hover:underline")}
        href={youtubeTimeUrl(transcript.video_id, seconds)}
        rel="noreferrer"
        target="_blank"
      >
        {label}
      </a>
    );
  }

  let matchIndex = 0;
  const body = blocks.map((block, blockIndex) => {
    const text = parts[blockIndex].map((part, index) => {
      if (index % 2 === 0) return part;
      const id = matchIndex++;
      return (
        <mark aria-current={id === active ? "true" : undefined} data-match={id} key={index}>
          {part}
        </mark>
      );
    });
    return (
      <div
        className={cn(
          "group grid items-baseline",
          view === "lines" && "grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 py-[0.1rem] sm:grid-cols-[4.5rem_minmax(0,66ch)] sm:gap-x-0",
          view === "paragraphs" && "mb-[1.15em] sm:grid-cols-[4.5rem_minmax(0,66ch)]",
          view === "plain" && "mb-[1.15em] max-w-[66ch]",
        )}
        data-block={blockIndex}
        key={`${block.start}-${blockIndex}`}
      >
        {view === "plain" ? null : timecode(block.start)}
        <p>{text}</p>
      </div>
    );
  });

  return (
    <article
      aria-busy={loading || undefined}
      className={cn(
        "grid min-h-0 flex-1 transition-opacity duration-200 ease-out",
        rate ? "grid-cols-[2.75rem_minmax(0,1fr)] md:grid-cols-[5.5rem_minmax(0,1fr)]" : "grid-cols-1",
        loading && "opacity-60",
      )}
    >
      {rate ? (
        <TapeSpine
          bodyRef={bodyRef}
          currentHit={searching ? active : -1}
          hits={hits}
          layoutKey={`${view}|${needle}`}
          rate={rate}
          scrollRef={scrollRef}
          starts={starts}
        />
      ) : null}

      <div className="min-h-0 overflow-y-auto" ref={scrollRef}>
        <div className={cn("max-w-reader pr-3.5 md:pr-10", rate ? "pl-2 md:pl-2" : "pl-4 md:pl-10")}>
          <header className="flex items-start gap-5 pb-2 pt-5 md:pt-7">
            <div className="min-w-0 flex-1">
              <p className="flex min-w-0 items-center gap-2 text-sm text-muted-foreground">
                <SourceIcon sourceType={transcript.source_type} />
                <span className="shrink-0">{sourceName(transcript.source_type)}</span>
                {origin ? <span className="truncate">{origin}</span> : null}
                {isYouTube ? (
                  <a
                    className="inline-flex shrink-0 items-center gap-1 rounded-sm underline-offset-2 hover:text-foreground hover:underline"
                    href={youtubeTimeUrl(transcript.video_id, 0)}
                    rel="noreferrer"
                    target="_blank"
                  >
                    Watch
                    <ExternalLink aria-hidden size={13} />
                  </a>
                ) : null}
              </p>
              <h1 className="condensed mb-2.5 mt-2 text-[1.9rem] font-bold leading-[1.06] tracking-[-0.01em] md:text-doc">
                {transcript.title}
              </h1>
              <p className="flex flex-wrap items-baseline gap-x-3.5 gap-y-1 text-sm text-muted-foreground">
                {transcript.duration != null ? <span className="num text-[0.8rem]">{formatTimecode(transcript.duration)}</span> : null}
                <span>{formatCount(words)} words</span>
                <span>{languageName(transcript.language)}</span>
                {transcript.label ? <span>label: {transcript.label}</span> : null}
                {transcript.video_published_at ? <span>published {formatDate(transcript.video_published_at)}</span> : null}
              </p>
            </div>
            {isYouTube && transcript.has_thumbnail ? (
              <Thumbnail
                className="mt-1 hidden aspect-video w-32 rounded sm:block"
                hasThumbnail
                id={transcript.id}
                sourceType={transcript.source_type}
              />
            ) : null}
          </header>

          <div className="sticky top-0 z-10 bg-background pb-3 pt-3 md:pt-4" data-reader-toolbar="">
            <div className="flex flex-wrap items-center gap-1 md:flex-nowrap md:gap-2">
              <div aria-label="Layout" className="flex shrink-0 rounded-[9px] bg-muted p-[3px]" role="group">
                {VIEWS.map(({ id, label }) => (
                  <button
                    aria-pressed={view === id}
                    className={cn(
                      "h-9 whitespace-nowrap rounded-[7px] px-[0.45rem] text-[0.8125rem] text-muted-foreground transition-colors duration-150 hover:text-foreground sm:h-8 sm:px-3 sm:text-sm",
                      view === id && "bg-background font-semibold text-foreground shadow-lift dark:bg-secondary",
                    )}
                    key={id}
                    onClick={() => setView(id)}
                    type="button"
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div
                className={cn(
                  "min-w-0 flex-1 items-center gap-1 rounded-[9px] bg-muted pl-3 pr-1 text-faint focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring",
                  findOpen || searching ? "max-sm:order-last max-sm:mt-1 max-sm:flex max-sm:basis-full" : "max-sm:hidden",
                  "sm:flex",
                )}
              >
                <Search aria-hidden className="shrink-0" size={16} />
                <label className="min-w-0 flex-1">
                  <span className="sr-only">Search in transcript</span>
                  <input
                    className="h-10 w-full bg-transparent px-1.5 text-ui text-foreground outline-none [&::-webkit-search-cancel-button]:hidden"
                    onChange={(event) => setQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setQuery("");
                      if (event.key === "Enter") {
                        event.preventDefault();
                        step(event.shiftKey ? -1 : 1);
                      }
                    }}
                    placeholder="Find in transcript"
                    ref={findRef}
                    type="search"
                    value={query}
                  />
                </label>
                <span className="num shrink-0 whitespace-nowrap px-1 text-xs text-muted-foreground" role="status">
                  {searching ? (matchCount === 0 ? "No matches" : `${active + 1} of ${matchCount}`) : ""}
                </span>
                {searching ? (
                  <>
                    <Button aria-label="Previous match" className="h-8 w-8 sm:h-8 sm:w-8" disabled={matchCount === 0} onClick={() => step(-1)} size="icon" variant="ghost">
                      <ChevronUp aria-hidden size={16} />
                    </Button>
                    <Button aria-label="Next match" className="h-8 w-8 sm:h-8 sm:w-8" disabled={matchCount === 0} onClick={() => step(1)} size="icon" variant="ghost">
                      <ChevronDown aria-hidden size={16} />
                    </Button>
                  </>
                ) : null}
              </div>

              <div className="ml-auto flex shrink-0 sm:ml-0 sm:gap-0.5 [&>button]:max-sm:w-9">
                <Button
                  aria-expanded={findOpen || searching}
                  aria-label={findOpen || searching ? "Close search" : "Find in transcript"}
                  className="sm:hidden"
                  onClick={toggleFind}
                  size="icon"
                  variant="ghost"
                >
                  <Search aria-hidden size={18} />
                </Button>
                <Button aria-label="Copy transcript" onClick={onCopy} size="icon" title="Copy transcript" variant="ghost">
                  <Copy aria-hidden size={18} />
                </Button>
                <Button aria-label="Export transcript" onClick={onOpenExport} size="icon" title="Export" variant="ghost">
                  <Download aria-hidden size={18} />
                </Button>
                {onOpenTools ? (
                  <Button className="hidden md:inline-flex xl:hidden" onClick={onOpenTools} size="sm" variant="outline">
                    <PanelRight aria-hidden size={16} />
                    Tools
                  </Button>
                ) : null}
              </div>
            </div>
          </div>

          <div className="pb-[45vh] pt-3 text-read max-sm:text-[1.03rem]" ref={bodyRef}>
            {segments.length === 0 ? <p className="text-muted-foreground">This transcript is empty.</p> : body}
          </div>
        </div>
      </div>
    </article>
  );
}
