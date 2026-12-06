import { KeyboardEvent, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Download, Loader2, X } from "lucide-react";

import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { TranslationDirection } from "@/hooks/useTranscript";
import type { ExportKind } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { ApiError, TranscriptRecord } from "@/types";

export type ToolsTab = "notes" | "translate" | "summary" | "export";

const TABS: { id: ToolsTab; label: string }[] = [
  { id: "notes", label: "Notes" },
  { id: "translate", label: "Translate" },
  { id: "summary", label: "Summary" },
  { id: "export", label: "Export" },
];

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
};

/** Notes, translation, summary and export for the open transcript. The parent owns the tab so
 * the reader's Export button can open it. Remount it per transcript (key). */
export function ToolsPanel(props: ToolsPanelProps) {
  const { transcript, tab, onTabChange, error, onDismissError, onClose } = props;
  const tabListRef = useRef<HTMLDivElement>(null);

  function handleTabKeys(event: KeyboardEvent<HTMLDivElement>) {
    const index = TABS.findIndex(({ id }) => id === tab);
    const last = TABS.length - 1;
    const next = { ArrowRight: index === last ? 0 : index + 1, ArrowLeft: index === 0 ? last : index - 1, Home: 0, End: last }[
      event.key
    ];
    if (next === undefined) return;
    event.preventDefault();
    onTabChange(TABS[next].id);
    tabListRef.current?.querySelector<HTMLButtonElement>(`#tools-tab-${TABS[next].id}`)?.focus();
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center border-b pl-2 pr-1">
        <div aria-label="Tools" className="flex flex-1" onKeyDown={handleTabKeys} ref={tabListRef} role="tablist">
          {TABS.map(({ id, label }) => (
            <button
              aria-controls={`tools-${id}`}
              aria-selected={tab === id}
              className={cn(
                "relative h-11 px-2.5 text-sm text-muted-foreground hover:text-foreground",
                tab === id && "font-medium text-foreground after:absolute after:inset-x-2.5 after:bottom-0 after:h-0.5 after:bg-foreground",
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
        </div>
        {onClose ? (
          <Button aria-label="Close tools" onClick={onClose} size="icon" variant="ghost">
            <X size={18} />
          </Button>
        ) : null}
      </div>

      <div
        aria-labelledby={`tools-tab-${tab}`}
        className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4"
        id={`tools-${tab}`}
        role="tabpanel"
      >
        <ErrorNote error={error} onDismiss={onDismissError} />
        {tab === "notes" ? <NotesTab {...props} key={transcript.id} /> : null}
        {tab === "translate" ? <TranslateTab {...props} /> : null}
        {tab === "summary" ? <SummaryTab {...props} /> : null}
        {tab === "export" ? <ExportTab {...props} /> : null}
      </div>
    </div>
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
          <label className="text-sm font-medium" htmlFor="transcript-label">
            Label
          </label>
          <SaveStatus state={labelState} />
        </div>
        <input
          className="h-10 w-full sm:h-9 rounded border border-input bg-background px-3 text-sm placeholder:text-muted-foreground"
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

      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between">
          <label className="text-sm font-medium" htmlFor="transcript-notes">
            Notes
          </label>
          <SaveStatus state={notesState} />
        </div>
        <Textarea
          className="min-h-[16rem] resize-y leading-relaxed"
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
      <p className="text-sm text-muted-foreground">
        Machine translation through Google Translate. The result is not saved: it is gone when you open another
        transcript.
      </p>
      <Button disabled={translating} onClick={() => onTranslate(direction)} variant="outline">
        {translating ? <Loader2 aria-hidden className="animate-spin" size={15} /> : null}
        {translating ? "Translating…" : direction === "en_to_pl" ? "Translate to Polish" : "Translate to English"}
      </Button>
      {translatedText ? (
        <div className="space-y-2">
          <div className="whitespace-pre-wrap rounded bg-muted p-3 text-base leading-relaxed">{translatedText}</div>
          <Button onClick={() => onCopyText(translatedText)} size="sm" variant="ghost">
            Copy translation
          </Button>
        </div>
      ) : null}
    </>
  );
}

function SummaryTab({ transcript, summary, summarizing, hasGeminiKey, onSummarize }: ToolsPanelProps) {
  const lang = transcript.language.toLowerCase();
  const supported = lang.startsWith("en") || lang.startsWith("pl");

  if (!hasGeminiKey) {
    return (
      <p className="text-sm text-muted-foreground">
        Summaries are written by Google Gemini with your own API key.{" "}
        <Link className="text-foreground underline underline-offset-2" to="/settings">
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
        <div className="whitespace-pre-wrap text-base leading-relaxed">{summary}</div>
      ) : (
        <p className="text-sm text-muted-foreground">
          The transcript is sent to Google Gemini and the summary is saved with it, in the transcript's language.
        </p>
      )}
      <Button disabled={summarizing} onClick={onSummarize} variant={summary ? "ghost" : "outline"}>
        {summarizing ? <Loader2 aria-hidden className="animate-spin" size={15} /> : null}
        {summarizing ? "Summarizing…" : summary ? "Summarize again" : "Summarize"}
      </Button>
    </>
  );
}

function ExportTab({ includeTimestamps, onIncludeTimestampsChange, exporting, onExport }: ToolsPanelProps) {
  return (
    <>
      <label className="flex items-center justify-between gap-3 text-sm" htmlFor="export-timestamps">
        Include timecodes
        <Switch checked={includeTimestamps} id="export-timestamps" onCheckedChange={onIncludeTimestampsChange} />
      </label>
      <ul className="divide-y rounded border">
        {EXPORTS.map(({ kind, label, hint }) => (
          <li key={kind}>
            <button
              className="flex w-full items-center gap-3 px-3 py-2.5 text-left hover:bg-muted disabled:opacity-50"
              disabled={exporting !== null}
              onClick={() => onExport(kind)}
              type="button"
            >
              <span className="flex-1">
                <span className="block text-sm font-medium">{label}</span>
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
