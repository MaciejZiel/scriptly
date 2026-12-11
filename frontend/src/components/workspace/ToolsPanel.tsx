import { KeyboardEvent, RefObject, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Copy, Download, Languages, Loader2, X } from "lucide-react";

import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { TranslationDirection } from "@/hooks/useTranscript";
import type { ExportKind } from "@/lib/api";
import { summaryBlocks } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { ApiError, TranscriptRecord } from "@/types";

export type ToolsTab = "notes" | "translate" | "summary" | "export";

export const TOOLS_TABS: { id: ToolsTab; label: string }[] = [
  { id: "notes", label: "Notes" },
  { id: "translate", label: "Translate" },
  { id: "summary", label: "Summary" },
  { id: "export", label: "Export" },
];

/** A read-only copy can show a saved summary and export, but not edit, translate or summarize. */
export function toolsTabs(readOnly: boolean) {
  return readOnly ? TOOLS_TABS.filter(({ id }) => id === "summary" || id === "export") : TOOLS_TABS;
}

const EXPORTS: { kind: ExportKind; label: string; hint: string }[] = [
  { kind: "txt", label: "Text", hint: ".txt" },
  { kind: "pdf", label: "PDF", hint: ".pdf, for printing" },
  { kind: "docx", label: "Word", hint: ".docx, for editing" },
];

type SaveState = "idle" | "saving" | "saved" | "failed";

function SaveStatus({ state }: { state: SaveState }) {
  const text = { idle: "", saving: "Saving…", saved: "Saved", failed: "Couldn't save" }[state];
  return (
    <span aria-live="polite" className={cn("text-meta text-muted-foreground", state === "failed" && "text-destructive")}>
      {text}
    </span>
  );
}

export type ToolsPanelProps = {
  transcript: TranscriptRecord;
  tab: ToolsTab;
  onTabChange: (tab: ToolsTab) => void;
  error: ApiError | null;
  onDismissError: () => void;
  onSave: (patch: { label?: string; notes?: string }) => Promise<unknown>;
  translatedText: string | null;
  translating: boolean;
  onTranslate: (direction: TranslationDirection) => void;
  summary: string | null;
  summarizing: boolean;
  hasGeminiKey: boolean;
  onSummarize: () => void;
  includeTimestamps: boolean;
  onIncludeTimestampsChange: (value: boolean) => void;
  exporting: ExportKind | null;
  onExport: (kind: ExportKind) => void;
  onCopyText: (text: string) => void;
  onClose?: () => void;
  readOnly?: boolean;
};

/** Notes, translation, summary and export for the open transcript. The parent owns the tab so
 * the reader's Export button can open it. Remount it per transcript (key). */
export function ToolsPanel(props: ToolsPanelProps) {
  const { transcript, tab, onTabChange, error, onDismissError, onClose, readOnly = false } = props;
  const tabListRef = useRef<HTMLDivElement>(null);
  const tabs = toolsTabs(readOnly);

  function handleTabKeys(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(({ id }) => id === tab);
    const last = tabs.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[
      event.key
    ];
    if (next === undefined) return;
    event.preventDefault();
    onTabChange(tabs[next].id);
    tabListRef.current?.querySelector<HTMLButtonElement>(`#tools-tab-${tabs[next].id}`)?.focus();
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-muted">
      <div className="flex shrink-0 items-center pl-3.5 pr-2 pt-3.5">
        <div aria-label="Tools" className="relative flex flex-1 gap-0.5" onKeyDown={handleTabKeys} ref={tabListRef} role="tablist">
          {tabs.map(({ id, label }) => (
            <button
              aria-controls={`tools-${id}`}
              aria-selected={tab === id}
              className={cn(
                "semi-condensed h-10 px-2.5 text-ui text-muted-foreground transition-colors duration-150 hover:text-foreground",
                tab === id && "font-bold text-foreground",
              )}
              id={`tools-tab-${id}`}
              key={id}
              onClick={() => onTabChange(id)}
              role="tab"
              tabIndex={tab === id ? 0 : -1}
              type="button"
            >
              {label}
            </button>
          ))}
          <TabIndicator listRef={tabListRef} tab={tab} />
        </div>
        {onClose ? (
          <Button aria-label="Close tools" onClick={onClose} size="icon" variant="ghost">
            <X aria-hidden size={18} />
          </Button>
        ) : null}
      </div>

      <div
        aria-labelledby={`tools-tab-${tab}`}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-6 pt-5"
        id={`tools-${tab}`}
        role="tabpanel"
      >
        <ErrorNote error={error} onDismiss={onDismissError} />
        {tab === "notes" && !readOnly ? <NotesTab {...props} key={transcript.id} /> : null}
        {tab === "translate" && !readOnly ? <TranslateTab {...props} /> : null}
        {tab === "summary" ? <SummaryTab {...props} /> : null}
        {tab === "export" ? <ExportTab {...props} /> : null}
      </div>
    </div>
  );
}

/** A signal line under the selected tab that slides to the next one. It appears in place first, so
 * opening the panel does not animate; only switching tabs does. */
function TabIndicator({ listRef, tab }: { listRef: RefObject<HTMLDivElement>; tab: ToolsTab }) {
  const [box, setBox] = useState<{ left: number; width: number } | null>(null);
  const placedRef = useRef(false);

  useLayoutEffect(() => {
    const measure = () => {
      const button = listRef.current?.querySelector<HTMLElement>(`#tools-tab-${tab}`);
      // A hidden panel (display: none below xl) measures 0; keep the last box until it shows.
      if (button && button.offsetWidth > 0) setBox({ left: button.offsetLeft, width: button.offsetWidth });
    };
    measure();
    // Bold text widens the tab once the font has loaded.
    void document.fonts?.ready.then(measure);
    // The panel appears (or the tabs reflow) when the window is resized.
    const list = listRef.current;
    if (!list || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    return () => observer.disconnect();
  }, [listRef, tab]);

  useLayoutEffect(() => {
    if (box) requestAnimationFrame(() => (placedRef.current = true));
  }, [box]);

  if (!box) return null;
  return (
    <span
      aria-hidden
      className={cn("absolute bottom-0 left-0 h-0.5 w-px origin-left bg-signal", placedRef.current && "transition-transform duration-200 ease-out")}
      style={{ transform: `translateX(${box.left}px) scaleX(${box.width})` }}
    />
  );
}

function NotesTab({ transcript, onSave }: ToolsPanelProps) {
  const [label, setLabel] = useState(transcript.label ?? "");
  const [notes, setNotes] = useState(transcript.notes ?? "");
  const [labelState, setLabelState] = useState<SaveState>("idle");
  const [notesState, setNotesState] = useState<SaveState>("idle");

  async function save(field: "label" | "notes", value: string, setState: (state: SaveState) => void) {
    if (value === (transcript[field] ?? "")) return;
    setState("saving");
    try {
      await onSave({ [field]: value });
      setState("saved");
    } catch {
      setState("failed");
    }
  }

  return (
    <>
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <label className="text-sm font-semibold" htmlFor="transcript-label">
            Label
          </label>
          <SaveStatus state={labelState} />
        </div>
        <input
          className="h-10 w-full rounded bg-background px-3 text-ui"
          id="transcript-label"
          onBlur={() => void save("label", label.trim(), setLabelState)}
          onChange={(event) => setLabel(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          placeholder="e.g. thesis, interview, to quote"
          value={label}
        />
        <p className="text-meta text-muted-foreground">Library search also matches labels.</p>
      </div>

      <div className="space-y-1.5 pt-2">
        <div className="flex items-baseline justify-between">
          <label className="text-sm font-semibold" htmlFor="transcript-notes">
            Notes
          </label>
          <SaveStatus state={notesState} />
        </div>
        <Textarea
          className="min-h-[16rem] resize-y bg-background text-ui leading-relaxed"
          id="transcript-notes"
          onBlur={() => void save("notes", notes, setNotesState)}
          onChange={(event) => setNotes(event.target.value)}
          placeholder="Saved when you click outside the box."
          value={notes}
        />
      </div>
    </>
  );
}

function TranslateTab({ transcript, translatedText, translating, onTranslate, onCopyText }: ToolsPanelProps) {
  const lang = transcript.language.toLowerCase();
  const direction: TranslationDirection | null = lang.startsWith("en") ? "en_to_pl" : lang.startsWith("pl") ? "pl_to_en" : null;

  if (!direction) {
    return <p className="text-sm text-muted-foreground">Translation works for English and Polish transcripts only.</p>;
  }

  return (
    <>
      <div>
        <h2 className="text-ui font-bold">{direction === "en_to_pl" ? "Read it in Polish" : "Read it in English"}</h2>
        <p className="mt-1 text-meta text-muted-foreground">
          Google Translate. The result is not saved: it is gone when you open another transcript.
        </p>
      </div>
      <Button disabled={translating} onClick={() => onTranslate(direction)} variant="outline">
        {translating ? <Loader2 aria-hidden className="animate-spin" size={16} /> : <Languages aria-hidden size={16} />}
        {translating ? "Translating…" : direction === "en_to_pl" ? "Translate to Polish" : "Translate to English"}
      </Button>
      {translatedText ? (
        <div className="space-y-2">
          <div className="whitespace-pre-wrap rounded bg-background p-4 text-ui leading-relaxed">{translatedText}</div>
          <Button onClick={() => onCopyText(translatedText)} size="sm" variant="ghost">
            <Copy aria-hidden size={16} />
            Copy translation
          </Button>
        </div>
      ) : null}
    </>
  );
}

function SummaryTab({ transcript, summary, summarizing, hasGeminiKey, onSummarize, onCopyText, readOnly }: ToolsPanelProps) {
  const lang = transcript.language.toLowerCase();
  const supported = lang.startsWith("en") || lang.startsWith("pl");

  if (readOnly) {
    return summary ? (
      <>
        <SummaryBlocks summary={summary} />
        <div className="flex gap-2 pt-1">
          <Button onClick={() => onCopyText(summary)} variant="ghost">
            <Copy aria-hidden size={16} />
            Copy
          </Button>
        </div>
      </>
    ) : (
      <p className="text-sm text-muted-foreground">This transcript has no summary.</p>
    );
  }

  if (!hasGeminiKey) {
    return (
      <p className="text-sm text-muted-foreground">
        Summaries are written by Google Gemini with your own API key.{" "}
        <Link className="font-semibold text-foreground underline underline-offset-2" to="/settings">
          Add a key in Settings
        </Link>
        .
      </p>
    );
  }

  if (!supported) {
    return <p className="text-sm text-muted-foreground">Summaries work for English and Polish transcripts only.</p>;
  }

  return (
    <>
      {summary ? (
        <SummaryBlocks summary={summary} />
      ) : (
        <p className="text-sm text-muted-foreground">
          The transcript is sent to Google Gemini and the summary is saved with it, in the transcript's language.
        </p>
      )}
      <div className="flex gap-2 pt-1">
        <Button disabled={summarizing} onClick={onSummarize} variant="outline">
          {summarizing ? <Loader2 aria-hidden className="animate-spin" size={16} /> : null}
          {summarizing ? "Summarizing…" : summary ? "Summarize again" : "Summarize"}
        </Button>
        {summary && !summarizing ? (
          <Button onClick={() => onCopyText(summary)} variant="ghost">
            <Copy aria-hidden size={16} />
            Copy
          </Button>
        ) : null}
      </div>
    </>
  );
}

function SummaryBlocks({ summary }: { summary: string }) {
  return (
    <div className="space-y-3 text-ui leading-[1.55]">
      {summaryBlocks(summary).map((block, index) =>
        block.kind === "point" ? (
          <p
            className="relative pl-4 before:absolute before:left-0 before:top-[0.68em] before:h-0.5 before:w-1.5 before:bg-tape"
            key={index}
          >
            {block.text}
          </p>
        ) : (
          <p key={index}>{block.text}</p>
        ),
      )}
    </div>
  );
}

function ExportTab({ includeTimestamps, onIncludeTimestampsChange, exporting, onExport }: ToolsPanelProps) {
  return (
    <>
      <label className="flex items-center justify-between gap-3 text-sm font-semibold" htmlFor="export-timestamps">
        Include timecodes
        <Switch checked={includeTimestamps} id="export-timestamps" onCheckedChange={onIncludeTimestampsChange} />
      </label>
      <ul className="-mx-3 space-y-0.5">
        {EXPORTS.map(({ kind, label, hint }) => (
          <li key={kind}>
            <button
              className="flex w-full items-center gap-3 rounded px-3 py-2.5 text-left transition-colors duration-150 hover:bg-secondary disabled:opacity-50"
              disabled={exporting !== null}
              onClick={() => onExport(kind)}
              type="button"
            >
              <span className="flex-1">
                <span className="block text-ui font-semibold">{label}</span>
                <span className="block text-meta text-muted-foreground">{hint}</span>
              </span>
              {exporting === kind ? (
                <Loader2 aria-label="Exporting" className="animate-spin text-muted-foreground" size={16} />
              ) : (
                <Download aria-hidden className="text-muted-foreground" size={16} />
              )}
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}
