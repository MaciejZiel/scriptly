import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { OnboardingTour, type TourStep } from "@/components/OnboardingTour";
import { ComposerCard } from "@/components/workspace/ComposerCard";
import { EmptyWorkspace } from "@/components/workspace/EmptyWorkspace";
import { HistoryRail } from "@/components/workspace/HistoryRail";
import { QueueRibbon } from "@/components/workspace/QueueRibbon";
import { TranscriptCanvas } from "@/components/workspace/TranscriptCanvas";
import { Badge } from "@/components/ui/badge";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useHistory } from "@/hooks/useHistory";
import { useQueue } from "@/hooks/useQueue";
import { useSettings } from "@/hooks/useSettings";
import { useTranscript } from "@/hooks/useTranscript";

function downloadBlob(blob: Blob, filename: string) {
  const objectUrl = window.URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.click();
  window.URL.revokeObjectURL(objectUrl);
}

function fileSignature(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function sourceLabel(sourceType: string) {
  switch (sourceType) {
    case "audio":
      return "Audio";
    case "video":
      return "Video";
    case "youtube":
    default:
      return "YouTube";
  }
}

export function WorkspacePage() {
  const history = useHistory();
  const queue = useQueue();
  const settings = useSettings();
  const transcript = useTranscript(history.selectedItem);

  const [urlInputs, setUrlInputs] = useState([""]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [labelDraft, setLabelDraft] = useState("");
  const [notesDraft, setNotesDraft] = useState("");
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [tourDismissed, setTourDismissed] = useState(false);

  const settingsButtonRef = useRef<HTMLAnchorElement>(null);
  const historyPanelRef = useRef<HTMLDivElement>(null);
  const fetchPanelRef = useRef<HTMLDivElement>(null);
  const workspacePanelRef = useRef<HTMLDivElement>(null);

  const selectedItem = history.selectedItem;
  const combinedError = transcript.error ?? history.error ?? settings.error;
  const summaryEnabled = settings.settings.huggingface_api_key !== "";
  const tourOpen = settings.settings.onboarding_shown === "false" && !tourDismissed;
  const activeQueueCount = queue.items.filter((item) => item.status === "pending" || item.status === "fetching").length;

  const tourSteps = useMemo<TourStep[]>(
    () => [
      {
        id: "settings",
        title: "Settings stay close to the workspace",
        description: "Service keys, theme controls, and the guided tour live in one predictable place at the bottom of the sidebar.",
        placement: "top",
        targetRef: settingsButtonRef,
      },
      {
        id: "history",
        title: "Your library is the left rail",
        description: "Every processed transcript stays here so you can reopen work without losing context.",
        placement: "right",
        targetRef: historyPanelRef,
      },
      {
        id: "fetch",
        title: "Start from links or local media",
        description: "Paste YouTube URLs, upload mp3 or mp4 files, then process them from the same input area.",
        placement: "bottom",
        targetRef: fetchPanelRef,
      },
      {
        id: "workspace",
        title: "The workspace is the main focus",
        description: "Reading, notes, translation, summary, and export all stay centered around the transcript itself.",
        placement: "top",
        targetRef: workspacePanelRef,
      },
    ],
    [],
  );

  useEffect(() => {
    if (!selectedItem && history.items.length > 0 && history.selectedId === null) {
      void history.selectHistoryItem(history.items[0].id);
    }
  }, [history.items, history.selectedId, history.selectHistoryItem, selectedItem]);

  useEffect(() => {
    setLabelDraft(selectedItem?.label ?? "");
    setNotesDraft(selectedItem?.notes ?? "");
  }, [selectedItem]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void history.loadHistory(history.search);
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [history.loadHistory, history.search]);

  async function handleFetch(event: FormEvent) {
    event.preventDefault();
    const urlResults = await queue.enqueue(urlInputs);
    const fileResults = await queue.enqueueFiles(selectedFiles);
    const results = [...urlResults, ...fileResults];

    if (results.length > 0) {
      await history.loadHistory(history.search);
      await history.selectHistoryItem(results[0].id);
      setUrlInputs([""]);
      setSelectedFiles([]);
    }
  }

  async function completeTour() {
    setTourDismissed(true);
    try {
      await settings.saveSetting("onboarding_shown", "true");
    } catch {
      return;
    }
  }

  async function handleExport(kind: "txt" | "pdf" | "docx" | "notion" | "gdocs") {
    const result = await transcript.runExport(kind);
    if (!result || !selectedItem) return;

    if (result instanceof Blob) {
      downloadBlob(result, `${selectedItem.title}.${kind}`);
      return;
    }

    if (typeof result === "object" && result !== null && "url" in result && typeof result.url === "string") {
      window.open(result.url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <TooltipProvider delayDuration={120}>
      <OnboardingTour onComplete={completeTour} open={tourOpen} steps={tourSteps} />

      <div className="flex h-screen overflow-hidden">
        <HistoryRail
          historyPanelRef={historyPanelRef}
          items={history.items}
          loading={history.loading}
          onDelete={(id) => void history.removeHistoryItem(id)}
          onSearchChange={history.setSearch}
          onSelect={(id) => void history.selectHistoryItem(id)}
          search={history.search}
          selectedId={history.selectedId}
          settingsButtonRef={settingsButtonRef}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Title bar */}
          <header className="flex h-10 shrink-0 items-center gap-2 border-b border-border bg-card/60 px-4">
            <span className="min-w-0 flex-1 truncate text-sm font-medium">
              {selectedItem ? selectedItem.title : "Transcript workspace"}
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <Badge variant="outline">{history.items.length} saved</Badge>
              {activeQueueCount > 0 ? <Badge variant="secondary">{activeQueueCount} processing</Badge> : null}
              {selectedItem ? <Badge variant="outline">{sourceLabel(selectedItem.source_type)}</Badge> : null}
            </div>
          </header>

          {/* Input section */}
          <div className="shrink-0">
            {combinedError ? (
              <div className="border-b border-border px-3 py-2">
                <ErrorDisplay error={combinedError} />
              </div>
            ) : null}
            <div ref={fetchPanelRef}>
              <ComposerCard
                onAddField={() => setUrlInputs((cur) => [...cur, ""])}
                onChangeUrl={(index, value) =>
                  setUrlInputs((cur) => cur.map((u, i) => (i === index ? value : u)))
                }
                onFilesSelected={(files) => {
                  if (!files) return;
                  setSelectedFiles((cur) => [...cur, ...Array.from(files)]);
                }}
                onRemoveFile={(signature) =>
                  setSelectedFiles((cur) => cur.filter((f) => fileSignature(f) !== signature))
                }
                onSubmit={handleFetch}
                selectedFiles={selectedFiles}
                urlInputs={urlInputs}
              />
            </div>
            <QueueRibbon items={queue.items} />
          </div>

          {/* Workspace */}
          <div className="min-h-0 flex-1 overflow-hidden" ref={workspacePanelRef}>
            {selectedItem ? (
              <TranscriptCanvas
                includeTimestamps={transcript.includeTimestamps}
                labelDraft={labelDraft}
                notesDraft={notesDraft}
                onCopy={async () => navigator.clipboard.writeText(selectedItem.transcript_text)}
                onExport={handleExport}
                onIncludeTimestampsChange={transcript.setIncludeTimestamps}
                onLabelChange={setLabelDraft}
                onNotesChange={setNotesDraft}
                onSaveLabel={() => void history.patchHistoryItem(selectedItem.id, { label: labelDraft })}
                onSaveNotes={() => void history.patchHistoryItem(selectedItem.id, { notes: notesDraft })}
                onSummarize={() =>
                  void transcript.summarize().then((summary) => summary && history.setSelectedItem({ ...selectedItem, summary }))
                }
                onTranscriptSearchChange={setTranscriptSearch}
                onTranslate={(direction) => void transcript.translate(direction)}
                summary={transcript.summary}
                summaryEnabled={summaryEnabled}
                summarizing={transcript.summarizing}
                transcriptItem={selectedItem}
                transcriptSearch={transcriptSearch}
                translatedText={transcript.translatedText}
                translating={transcript.translating}
              />
            ) : (
              <EmptyWorkspace items={history.items} onSelect={(id) => void history.selectHistoryItem(id)} />
            )}
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}
