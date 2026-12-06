import type { TranscriptSegment } from "@/types";

export function formatTimecode(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

export function youtubeTimeUrl(videoId: string, seconds: number) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.floor(seconds)}s`;
}

/** Links can be pasted one per line or separated by spaces and commas. */
export function parseLinks(text: string) {
  return [...new Set(text.split(/[\s,]+/).filter(Boolean))];
}

const PARAGRAPH_PAUSE_SECONDS = 12;
const MIN_LINES_BEFORE_SENTENCE_BREAK = 3;

/** Captions come as short lines; group them into paragraphs at pauses and sentence ends. */
export function buildParagraphs(segments: TranscriptSegment[]) {
  const paragraphs: TranscriptSegment[][] = [];

  for (const segment of segments) {
    const current = paragraphs[paragraphs.length - 1];
    const previous = current?.[current.length - 1];
    if (!current || !previous) {
      paragraphs.push([segment]);
      continue;
    }

    const pause = segment.start - previous.start > PARAGRAPH_PAUSE_SECONDS;
    const sentenceEnded = /[.!?]["']?$/.test(previous.text.trim());
    if (pause || (sentenceEnded && current.length >= MIN_LINES_BEFORE_SENTENCE_BREAK)) {
      paragraphs.push([segment]);
    } else {
      current.push(segment);
    }
  }

  return paragraphs;
}

export function segmentsMatching(segments: TranscriptSegment[], query: string) {
  const needle = query.trim().toLowerCase();
  if (!needle) return segments;
  return segments.filter((segment) => segment.text.toLowerCase().includes(needle));
}
