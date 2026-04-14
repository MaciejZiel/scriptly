import { FormEvent, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Languages,
  NotebookPen,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useHistory } from "@/hooks/useHistory";
import { useQueue } from "@/hooks/useQueue";
import { useSettings } from "@/hooks/useSettings";
import { useTranscript } from "@/hooks/useTranscript";
import { formatDuration, readingTime } from "@/lib/utils";
import type { TranscriptSegment } from "@/types";

const ONBOARDING_STEPS = [
  "Welcome to Scriptly. Paste a YouTube link and fetch the transcript locally.",
  "Queue multiple URLs and watch each item finish or fail without blocking the rest.",
  "Browse saved transcripts in the left sidebar and reopen them anytime.",
  "Export as TXT, PDF, DOCX, Notion or Google Docs from the main view.",
  "Add API keys in Settings to enable summaries and cloud exports.",
];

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
      <mark className="rounded bg-amber-400/70 px-1 text-slate-950" key={`${part}-${index}`}>
        {part}
      </mark>
    ) : (
      <span key={`${part}-${index}`}>{part}</span>
    ),
  );
}

function downloadBlob(blob: Blob, filename: string) {
  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  window.URL.revokeObjectURL(objectUrl);
}

function queueStatusLabel(status: "pending" | "fetching" | "done" | "error") {
  switch (status) {
    case "pending":
      return "Pending";
    case "fetching":
      return "Fetching";
    case "done":
      return "Done";
    case "error":
      return "Error";
  }
}

function renderTranscript(
  segments: TranscriptSegment[],
  query: string,
  includeTimestamps: boolean,
) {
  const filteredSegments = query.trim()
    ? segments.filter((segment) => segment.text.toLowerCase().includes(query.toLowerCase()))
    : segments;

  return filteredSegments.map((segment, index) => (
    <p className="leading-7 text-slate-100/95" key={`${segment.start}-${index}`}>
      {includeTimestamps ? (
        <span className="mr-2 font-mono text-xs tracking-wide text-amber-300">
          [{formatSegmentTimestamp(segment.start)}]
        </span>
      ) : null}
      {highlightText(segment.text, query)}
    </p>
  ));
}

export function WorkspacePage() {
  const history = useHistory();
  const queue = useQueue();
  const settings = useSettings();
  const transcript = useTranscript(history.selectedItem);
  const [urlInputs, setUrlInputs] = useState([""]);
  const [labelDraft, setLabelDraft] = useState("");
  const [notesDraft, setNotesDraft] = useState("");
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [onboardingStep, setOnboardingStep] = useState(0);

  const selectedItem = history.selectedItem;
  const combinedError = transcript.error ?? history.error ?? settings.error;
  const summaryEnabled = settings.settings.huggingface_api_key !== "";

  useEffect(() => {
    if (!selectedItem && history.items.length > 0 && history.selectedId === null) {
      void history.selectHistoryItem(history.items[0].id);
    }
  }, [history, history.items, history.selectedId, selectedItem]);

  useEffect(() => {
    setLabelDraft(selectedItem?.label ?? "");
    setNotesDraft(selectedItem?.notes ?? "");
  }, [selectedItem]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void history.loadHistory(history.search);
    }, 250);

    return () => window.clearTimeout(timeout);
  }, [history, history.search]);

  async function handleFetch(event: FormEvent) {
    event.preventDefault();
    const results = await queue.enqueue(urlInputs);
    if (results.length > 0) {
      await history.loadHistory(history.search);
      await history.selectHistoryItem(results[0].id);
      setUrlInputs([""]);
    }
  }

  async function saveLabel() {
    if (!selectedItem) {
      return;
    }
    await history.patchHistoryItem(selectedItem.id, { label: labelDraft });
  }

  async function saveNotes() {
    if (!selectedItem) {
      return;
    }
    await history.patchHistoryItem(selectedItem.id, { notes: notesDraft });
  }

  async function handleSummary() {
    const summary = await transcript.summarize();
    if (selectedItem && summary) {
      history.setSelectedItem({ ...selectedItem, summary });
    }
  }

  async function handleExport(kind: "txt" | "pdf" | "docx" | "notion" | "gdocs") {
    const result = await transcript.runExport(kind);
    if (!result || !selectedItem) {
      return;
    }

    if (result instanceof Blob) {
      downloadBlob(result, `${selectedItem.title}.${kind}`);
      return;
    }

    if (typeof result === "object" && result !== null && "url" in result && typeof result.url === "string") {
      window.open(result.url, "_blank", "noopener,noreferrer");
    }
  }

  async function finishOnboarding() {
    await settings.saveSetting("onboarding_shown", "true");
  }

  return (
    <div className="relative min-h-screen px-4 py-4 sm:px-6">
      {settings.settings.onboarding_shown === "false" ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur">
          <div className="w-full max-w-2xl rounded-[2rem] border border-white/10 bg-slate-950/90 p-8 shadow-panel">
            <p className="text-xs uppercase tracking-[0.3em] text-amber-300">Onboarding</p>
            <h2 className="mt-3 text-3xl font-semibold">Step {onboardingStep + 1}</h2>
            <p className="mt-4 text-base leading-7 text-slate-200">{ONBOARDING_STEPS[onboardingStep]}</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <button
                className="rounded-full bg-amber-500 px-5 py-3 text-sm font-medium text-slate-950 transition hover:bg-amber-400"
                onClick={() => {
                  if (onboardingStep < ONBOARDING_STEPS.length - 1) {
                    setOnboardingStep((currentStep) => currentStep + 1);
                    return;
                  }
                  void finishOnboarding();
                }}
                type="button"
              >
                {onboardingStep < ONBOARDING_STEPS.length - 1 ? "Next" : "Finish"}
              </button>
              <button
                className="rounded-full border border-white/10 px-5 py-3 text-sm text-slate-200 transition hover:bg-white/5"
                onClick={() => void finishOnboarding()}
                type="button"
              >
                Skip
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-7xl grid-cols-1 gap-4 lg:grid-cols-[300px_1fr]">
        <aside className="flex flex-col rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-5 shadow-panel backdrop-blur">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-[var(--accent-strong)]">Local transcript lab</p>
            <div className="mt-3 flex items-center justify-between gap-3">
              <h1 className="text-3xl font-semibold">Scriptly</h1>
              <Link
                className="rounded-full border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/5"
                to="/settings"
              >
                Settings
              </Link>
            </div>
          </div>

          <label className="mt-6 flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-4 py-3">
            <Search size={16} className="text-[var(--muted)]" />
            <input
              className="w-full border-none bg-transparent text-sm outline-none placeholder:text-[var(--muted)]"
              onChange={(event) => history.setSearch(event.target.value)}
              placeholder="Search title, channel or label"
              type="search"
              value={history.search}
            />
          </label>

          <div className="mt-4 flex-1 space-y-2 overflow-y-auto pr-1">
            {history.loading ? (
              <div className="rounded-3xl border border-white/10 bg-white/5 p-4 text-sm text-[var(--muted)]">Loading history…</div>
            ) : null}

            {!history.loading && history.items.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-white/10 bg-white/5 p-4 text-sm text-[var(--muted)]">
                No transcripts yet. Paste a YouTube link to get started.
              </div>
            ) : null}

            {history.items.map((item) => (
              <button
                className={`w-full rounded-3xl border p-3 text-left transition ${
                  history.selectedId === item.id
                    ? "border-amber-400/60 bg-amber-400/10"
                    : "border-white/10 bg-white/5 hover:bg-white/10"
                }`}
                key={item.id}
                onClick={() => void history.selectHistoryItem(item.id)}
                type="button"
              >
                <div className="flex gap-3">
                  {item.thumbnail_base64 ? (
                    <img
                      alt={item.title}
                      className="h-14 w-20 rounded-2xl object-cover"
                      src={`data:image/jpeg;base64,${item.thumbnail_base64}`}
                    />
                  ) : (
                    <div className="flex h-14 w-20 items-center justify-center rounded-2xl bg-white/10 text-xs text-[var(--muted)]">
                      No image
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <p className="line-clamp-2 text-sm font-medium">{item.title}</p>
                      <button
                        className="rounded-full p-1 text-[var(--muted)] transition hover:bg-white/10 hover:text-red-300"
                        onClick={(event) => {
                          event.stopPropagation();
                          void history.removeHistoryItem(item.id);
                        }}
                        type="button"
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <p className="mt-1 text-xs text-[var(--muted)]">{item.channel}</p>
                    <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                      {item.label ? <span className="rounded-full bg-white/10 px-2 py-1">{item.label}</span> : null}
                      <span className="rounded-full bg-black/20 px-2 py-1">{formatDate(item.created_at)}</span>
                    </div>
                  </div>
                </div>
              </button>
            ))}
          </div>

          <div className="mt-4">
            <ThemeToggle />
          </div>
        </aside>

        <main className="space-y-4">
          <form className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-6 shadow-panel backdrop-blur" onSubmit={handleFetch}>
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.25em] text-amber-300">Fetch transcripts</p>
                <h2 className="mt-2 text-2xl font-semibold">Drop in one link or a whole stack</h2>
              </div>
              <button
                className="rounded-full border border-white/10 px-4 py-2 text-sm transition hover:bg-white/5"
                onClick={() => setUrlInputs((currentInputs) => [...currentInputs, ""])}
                type="button"
              >
                + Add another link
              </button>
            </div>

            <div className="mt-5 space-y-3">
              {urlInputs.map((url, index) => (
                <input
                  className="w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm outline-none transition placeholder:text-[var(--muted)] focus:border-amber-400/60"
                  key={index}
                  onChange={(event) =>
                    setUrlInputs((currentInputs) =>
                      currentInputs.map((currentUrl, currentIndex) => (currentIndex === index ? event.target.value : currentUrl)),
                    )
                  }
                  placeholder="https://youtube.com/watch?v=..."
                  value={url}
                />
              ))}
            </div>

            <div className="mt-5 flex flex-wrap gap-3">
              <button
                className="rounded-full bg-amber-500 px-5 py-3 text-sm font-medium text-slate-950 transition hover:bg-amber-400"
                type="submit"
              >
                Fetch
              </button>
              <p className="self-center text-sm text-[var(--muted)]">Shortcut: Ctrl+Enter</p>
            </div>
          </form>

          {queue.items.length > 0 ? (
            <section className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-6 shadow-panel backdrop-blur">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-xl font-semibold">Queue</h3>
                {queue.active ? <RefreshCw className="animate-spin text-amber-300" size={18} /> : null}
              </div>
              <div className="mt-4 space-y-3">
                {queue.items.map((item) => (
                  <div className="rounded-3xl border border-white/10 bg-black/20 p-4" key={item.id}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <p className="truncate text-sm font-medium">{item.url}</p>
                      <span className="rounded-full bg-white/10 px-3 py-1 text-xs">{queueStatusLabel(item.status)}</span>
                    </div>
                    {item.error ? <p className="mt-2 text-sm text-red-300">{item.error.message}</p> : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          <ErrorDisplay error={combinedError} />

          {selectedItem ? (
            <section className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-6 shadow-panel backdrop-blur">
              <div className="flex flex-col gap-5 xl:flex-row">
                {selectedItem.thumbnail_base64 ? (
                  <img
                    alt={selectedItem.title}
                    className="h-44 w-full max-w-xs rounded-[1.5rem] object-cover"
                    src={`data:image/jpeg;base64,${selectedItem.thumbnail_base64}`}
                  />
                ) : null}
                <div className="flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.25em] text-amber-300">{selectedItem.language}</p>
                      <h2 className="mt-2 text-3xl font-semibold">{selectedItem.title}</h2>
                      <p className="mt-2 text-[var(--muted)]">{selectedItem.channel}</p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs text-[var(--muted)]">
                      <span className="rounded-full bg-white/10 px-3 py-2">{formatDuration(selectedItem.duration)}</span>
                      <span className="rounded-full bg-white/10 px-3 py-2">{readingTime(selectedItem.transcript_text)} min read</span>
                      <span className="rounded-full bg-white/10 px-3 py-2">{formatDate(selectedItem.video_published_at)}</span>
                    </div>
                  </div>

                  <div className="mt-6 flex flex-wrap gap-3">
                    <label className="flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-sm">
                      <input
                        checked={transcript.includeTimestamps}
                        onChange={(event) => transcript.setIncludeTimestamps(event.target.checked)}
                        type="checkbox"
                      />
                      Show timestamps
                    </label>

                    <label className="flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-sm">
                      <Search size={14} />
                      <input
                        className="min-w-40 border-none bg-transparent outline-none placeholder:text-[var(--muted)]"
                        onChange={(event) => setTranscriptSearch(event.target.value)}
                        placeholder="Search transcript"
                        value={transcriptSearch}
                      />
                    </label>
                  </div>
                </div>
              </div>

              <div className="mt-6 grid gap-4 xl:grid-cols-[2fr_1fr]">
                <div className="space-y-4">
                  <div className="max-h-[420px] space-y-3 overflow-y-auto rounded-[1.5rem] border border-white/10 bg-black/20 p-5">
                    {renderTranscript(selectedItem.transcript_json, transcriptSearch, transcript.includeTimestamps)}
                  </div>

                  <div className="grid gap-4 md:grid-cols-2">
                    <div className="rounded-[1.5rem] border border-white/10 bg-black/20 p-4">
                      <p className="text-sm font-medium">Label</p>
                      <input
                        className="mt-3 w-full rounded-2xl border border-white/10 bg-transparent px-4 py-3 text-sm outline-none"
                        onBlur={() => void saveLabel()}
                        onChange={(event) => setLabelDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void saveLabel();
                          }
                        }}
                        placeholder="Add a label..."
                        value={labelDraft}
                      />
                    </div>

                    <div className="rounded-[1.5rem] border border-white/10 bg-black/20 p-4">
                      <p className="text-sm font-medium">Notes</p>
                      <textarea
                        className="mt-3 h-28 w-full rounded-2xl border border-white/10 bg-transparent px-4 py-3 text-sm outline-none"
                        onBlur={() => void saveNotes()}
                        onChange={(event) => setNotesDraft(event.target.value)}
                        placeholder="Write notes for this transcript..."
                        value={notesDraft}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="rounded-[1.5rem] border border-white/10 bg-black/20 p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">Translation</p>
                        <p className="mt-1 text-xs text-[var(--muted)]">Available only for Polish and English transcripts.</p>
                      </div>
                      <Languages size={18} className="text-amber-300" />
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <button
                        className="rounded-full border border-white/10 px-4 py-2 text-sm transition hover:bg-white/5"
                        disabled={transcript.translating}
                        onClick={() => void transcript.translate("en_to_pl")}
                        type="button"
                      >
                        EN → PL
                      </button>
                      <button
                        className="rounded-full border border-white/10 px-4 py-2 text-sm transition hover:bg-white/5"
                        disabled={transcript.translating}
                        onClick={() => void transcript.translate("pl_to_en")}
                        type="button"
                      >
                        PL → EN
                      </button>
                    </div>
                    {transcript.translatedText ? (
                      <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm leading-7 text-slate-100">
                        {transcript.translatedText}
                      </div>
                    ) : null}
                  </div>

                  <div className="rounded-[1.5rem] border border-white/10 bg-black/20 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium">Summary</p>
                        <p className="mt-1 text-xs text-[var(--muted)]">
                          {summaryEnabled ? "English-only summary using Hugging Face." : "Add a Hugging Face API key in Settings."}
                        </p>
                      </div>
                      <Sparkles size={18} className="text-amber-300" />
                    </div>
                    <button
                      className="mt-4 rounded-full bg-white/10 px-4 py-2 text-sm transition hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50"
                      disabled={!summaryEnabled || transcript.summarizing}
                      onClick={() => void handleSummary()}
                      type="button"
                    >
                      {transcript.summarizing ? "Summarizing..." : "Summarize"}
                    </button>
                    {transcript.summary ? (
                      <div className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-4 text-sm leading-7 text-slate-100">
                        {transcript.summary}
                      </div>
                    ) : null}
                  </div>

                  <div className="rounded-[1.5rem] border border-white/10 bg-black/20 p-4">
                    <p className="text-sm font-medium">Export</p>
                    <div className="mt-4 grid grid-cols-2 gap-2">
                      <button
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 px-4 py-3 text-sm transition hover:bg-white/5"
                        onClick={async () => {
                          await navigator.clipboard.writeText(selectedItem.transcript_text);
                        }}
                        type="button"
                      >
                        <Copy size={14} />
                        Copy
                      </button>
                      <button
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 px-4 py-3 text-sm transition hover:bg-white/5"
                        onClick={() => void handleExport("txt")}
                        type="button"
                      >
                        <FileText size={14} />
                        TXT
                      </button>
                      <button
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 px-4 py-3 text-sm transition hover:bg-white/5"
                        onClick={() => void handleExport("pdf")}
                        type="button"
                      >
                        <NotebookPen size={14} />
                        PDF
                      </button>
                      <button
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 px-4 py-3 text-sm transition hover:bg-white/5"
                        onClick={() => void handleExport("docx")}
                        type="button"
                      >
                        <FileText size={14} />
                        DOCX
                      </button>
                      <button
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 px-4 py-3 text-sm transition hover:bg-white/5"
                        onClick={() => void handleExport("notion")}
                        type="button"
                      >
                        <ExternalLink size={14} />
                        Notion
                      </button>
                      <button
                        className="flex items-center justify-center gap-2 rounded-2xl border border-white/10 px-4 py-3 text-sm transition hover:bg-white/5"
                        onClick={() => void handleExport("gdocs")}
                        type="button"
                      >
                        <Globe size={14} />
                        GDocs
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </section>
          ) : (
            <section className="rounded-[1.75rem] border border-dashed border-white/10 bg-[var(--panel)] p-10 text-center shadow-panel backdrop-blur">
              <p className="text-xs uppercase tracking-[0.3em] text-amber-300">Workspace</p>
              <h2 className="mt-4 text-3xl font-semibold">Pick a transcript or fetch a new one</h2>
              <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-[var(--muted)]">
                The main transcript view appears here with search, notes, translation, summary and export controls.
              </p>
            </section>
          )}
        </main>
      </div>
    </div>
  );
}
