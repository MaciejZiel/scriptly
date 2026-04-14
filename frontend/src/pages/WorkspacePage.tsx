import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { OnboardingTour, type TourStep } from "@/components/OnboardingTour";
import { ComposerCard } from "@/components/workspace/ComposerCard";
import { EmptyWorkspace } from "@/components/workspace/EmptyWorkspace";
import { HistoryRail } from "@/components/workspace/HistoryRail";
import { QueueRibbon } from "@/components/workspace/QueueRibbon";
import { TranscriptCanvas } from "@/components/workspace/TranscriptCanvas";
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

  const tourSteps = useMemo<TourStep[]>(
    () => [
      {
        id: "settings",
        title: "Settings live in the rail",
        description: "Add your Hugging Face and Notion keys from here, then reopen the tour any time from the Settings page.",
        placement: "bottom",
        targetRef: settingsButtonRef,
      },
      {
        id: "history",
        title: "History stays one click away",
        description: "This rail keeps your past transcripts close so you can jump between videos without losing context.",
        placement: "right",
        targetRef: historyPanelRef,
      },
      {
        id: "fetch",
        title: "Mix links with uploads",
        description: "Drop in YouTube URLs, add local mp3 or mp4 files, then pull everything into one local library.",
        placement: "bottom",
        targetRef: fetchPanelRef,
      },
      {
        id: "workspace",
        title: "Read, annotate and export here",
        description: "The main canvas is where transcript reading, notes, translation, summary and exports all stay in one place.",
        placement: "left",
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

  return (
    <TooltipProvider delayDuration={120}>
      <div className="relative min-h-screen px-4 py-4 sm:px-6">
        <OnboardingTour onComplete={completeTour} open={tourOpen} steps={tourSteps} />

        <div className="mx-auto grid min-h-[calc(100vh-2rem)] max-w-[1580px] grid-cols-1 gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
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

          <main className="space-y-5">
            <div ref={fetchPanelRef}>
              <ComposerCard
                onAddField={() => setUrlInputs((currentInputs) => [...currentInputs, ""])}
                onChangeUrl={(index, value) =>
                  setUrlInputs((currentInputs) =>
                    currentInputs.map((currentUrl, currentIndex) => (currentIndex === index ? value : currentUrl)),
                  )
                }
                onFilesSelected={(files) => {
                  if (!files) {
                    return;
                  }
                  setSelectedFiles((currentFiles) => [...currentFiles, ...Array.from(files)]);
                }}
                onRemoveFile={(signature) =>
                  setSelectedFiles((currentFiles) => currentFiles.filter((file) => fileSignature(file) !== signature))
                }
                onSubmit={handleFetch}
                selectedFiles={selectedFiles}
                urlInputs={urlInputs}
              />
            </div>

            <QueueRibbon items={queue.items} />

            <ErrorDisplay error={combinedError} />

            <div ref={workspacePanelRef}>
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
                  onSummarize={() => void transcript.summarize().then((summary) => summary && history.setSelectedItem({ ...selectedItem, summary }))}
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
                <EmptyWorkspace />
              )}
            </div>
          </main>
        </div>
      </div>
    </TooltipProvider>
  );
}
