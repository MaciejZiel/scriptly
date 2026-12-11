const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const shortDateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

export function formatDate(value: string | null) {
  return value ? dateFormat.format(new Date(value)) : null;
}

/** "3 Dec" for this year, "3 Dec 2025" otherwise. */
export function formatShortDate(value: string) {
  const date = new Date(value);
  return date.getFullYear() === new Date().getFullYear() ? shortDateFormat.format(date) : dateFormat.format(date);
}

export function sourceName(sourceType: string) {
  if (sourceType === "audio") return "Audio file";
  if (sourceType === "video") return "Video file";
  return "YouTube";
}

export function countWords(text: string) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

export function formatCount(n: number) {
  return new Intl.NumberFormat("en-GB").format(n);
}

export type SummaryBlock = { kind: "point" | "text"; text: string };

/** Gemini answers in Markdown bullets; shown as a list, with the ** emphasis markers dropped. */
export function summaryBlocks(summary: string): SummaryBlock[] {
  return summary
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const bullet = /^(?:[-*•]|\d+[.)])\s+/.exec(line);
      const text = (bullet ? line.slice(bullet[0].length) : line).replace(/\*\*(.+?)\*\*/g, "$1");
      return { kind: bullet ? "point" : "text", text };
    });
}
