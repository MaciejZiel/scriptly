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

/** Human length for the facts line: "48 min", "1 h 12 min", "40 s". */
export function formatLength(seconds: number | null) {
  if (seconds == null) return null;
  if (seconds < 59.5) return `${Math.round(seconds)} s`;
  const minutes = Math.round(seconds / 60);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
}
