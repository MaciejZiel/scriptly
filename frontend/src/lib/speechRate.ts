import { countWords } from "@/lib/format";
import type { TranscriptSegment } from "@/types";

/** Words per second in consecutive windows of the recording, from caption or Whisper segments. */
export type SpeechRate = {
  windowSeconds: number;
  /** Length of the recording in seconds: the stored duration or the end of the last segment. */
  total: number;
  rates: number[];
};

export const MIN_WINDOW_SECONDS = 10;
// A three-hour recording still gets windows of 30 s, about one per pixel row of the strip.
export const MAX_WINDOWS = 360;
// A segment stored without a length is taken to last until the next one starts, up to this long.
export const MAX_GAP_SECONDS = 10;
// Typical conversational pace, used to guess the length of a last segment without one.
const WORDS_PER_SECOND_GUESS = 2.5;

type Span = { start: number; end: number; words: number };

/** Each segment's time span. Captions sometimes come with a zero duration; those run to the next start. */
export function segmentSpans(segments: TranscriptSegment[]): Span[] {
  const timed = segments
    .filter((segment) => Number.isFinite(segment.start) && segment.start >= 0)
    .sort((a, b) => a.start - b.start);

  return timed.map((segment, index) => {
    const words = countWords(segment.text);
    const duration = Number.isFinite(segment.duration) ? segment.duration : 0;
    if (duration > 0) return { start: segment.start, end: segment.start + duration, words };
    const next = timed.slice(index + 1).find((candidate) => candidate.start > segment.start);
    const guess = Math.min(MAX_GAP_SECONDS, Math.max(1, words / WORDS_PER_SECOND_GUESS));
    const length = next ? Math.min(MAX_GAP_SECONDS, next.start - segment.start) : guess;
    return { start: segment.start, end: segment.start + length, words };
  });
}

/**
 * Speech rate across the recording: the words of each segment are spread evenly over its span and
 * summed per window. Returns null when the segments carry no usable timing (no segments, or all of
 * them at the same moment, as with text that was stored without times); the strip is then left out.
 */
export function speechRate(segments: TranscriptSegment[], duration: number | null = null): SpeechRate | null {
  const spans = segmentSpans(segments);
  if (new Set(spans.map((span) => span.start)).size < 2) return null;

  const lastEnd = Math.max(...spans.map((span) => span.end));
  const total = Math.max(duration && Number.isFinite(duration) ? duration : 0, lastEnd);
  if (total <= 0) return null;

  const windowSeconds = Math.max(MIN_WINDOW_SECONDS, Math.ceil(total / MAX_WINDOWS));
  const count = Math.ceil(total / windowSeconds);
  const words = new Array<number>(count).fill(0);

  for (const span of spans) {
    const length = span.end - span.start;
    if (span.words === 0 || length <= 0) continue;
    const first = Math.floor(span.start / windowSeconds);
    const last = Math.min(count - 1, Math.floor((span.end - 1e-9) / windowSeconds));
    for (let index = first; index <= last; index++) {
      const overlap = Math.min(span.end, (index + 1) * windowSeconds) - Math.max(span.start, index * windowSeconds);
      if (overlap > 0) words[index] += (span.words * overlap) / length;
    }
  }

  const rates = words.map((value, index) => value / Math.min(windowSeconds, total - index * windowSeconds));
  return { windowSeconds, total, rates };
}

/** Where a block of text ends: the next block's start, or the end of the recording. */
export function blockEnd(starts: number[], index: number, total: number) {
  return index + 1 < starts.length ? Math.max(starts[index], starts[index + 1]) : Math.max(starts[index], total);
}

/**
 * The moment of each search match, placed inside its block by how far into the text it is. `parts`
 * are the blocks split around the query (odd indexes are matches), as the reader renders them.
 */
export function matchTimes(starts: number[], parts: string[][], total: number) {
  const times: number[] = [];
  parts.forEach((split, blockIndex) => {
    const length = split.reduce((sum, part) => sum + part.length, 0);
    const start = starts[blockIndex];
    const span = blockEnd(starts, blockIndex, total) - start;
    let offset = 0;
    split.forEach((part, index) => {
      if (index % 2 === 1) times.push(start + (length > 0 ? (offset / length) * span : 0));
      offset += part.length;
    });
  });
  return times;
}
