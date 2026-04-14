import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { OnboardingTour, type TourStep } from "@/components/OnboardingTour";
import { ComposerCard } from "@/components/workspace/ComposerCard";
import { DeleteHistoryDialog } from "@/components/workspace/DeleteHistoryDialog";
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
import type { ExportKind } from "@/lib/api";
import { cn } from "@/lib/utils";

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
  const [deleteCandidateId, setDeleteCandidateId] = useState<number | null>(null);
  const [tourOpenOverride, setTourOpenOverride] = useState(false);

  const guideAnchorRef = useRef<HTMLDivElement>(null);
  const settingsAnchorRef = useRef<HTMLDivElement>(null);
  const historyPanelRef = useRef<HTMLDivElement>(null);
  const historyAnchorRef = useRef<HTMLDivElement>(null);
  const fetchPanelRef = useRef<HTMLDivElement>(null);
  const workspacePanelRef = useRef<HTMLDivElement>(null);

  const selectedItem = history.selectedItem;
  const combinedError = transcript.error ?? history.error ?? settings.error;
  const summaryEnabled = settings.settings.summary_provider === "huggingface"
    ? settings.settings.huggingface_api_key !== ""
    : settings.settings.gemini_api_key !== "";
  const tourOpen = (settings.settings.onboarding_shown === "false" && !tourDismissed) || tourOpenOverride;
  const activeQueueCount = queue.items.filter((item) => item.status === "pending" || item.status === "fetching").length;
  const deleteCandidate = history.items.find((item) => item.id === deleteCandidateId) ?? null;

  const tourSteps = useMemo<TourStep[]>(
    () => [
      {
        id: "guide",
        title: "Guide is always available",
        description: "Use Guide at the bottom of the sidebar whenever you want to replay the walkthrough.",
        placement: "right",
        targetRef: guideAnchorRef,
      },
      {
        id: "settings",
        title: "Settings stay close to the workspace",
        description: "Service keys and environment controls live beside the guide so they are easy to find.",
        placement: "right",
        targetRef: settingsAnchorRef,
      },
      {
        id: "history",
        title: "Your library is the left rail",
        description: "Every processed transcript stays here so you can reopen work without losing context.",
        placement: "right",
        targetRef: historyAnchorRef,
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

  function handleRemoveUrlField(index: number) {
    setUrlInputs((current) => {
      if (current.length <= 1) {
        return [""];
      }

      const next = current.filter((_, currentIndex) => currentIndex !== index);
      return next.length > 0 ? next : [""];
    });
  }

  async function completeTour() {
    setTourDismissed(true);
    setTourOpenOverride(false);
    try {
      await settings.saveSetting("onboarding_shown", "true");
    } catch {
      return;
    }
  }

  async function openGuide() {
    setTourDismissed(false);
    setTourOpenOverride(true);
  }

  async function confirmDeleteHistoryItem() {
    if (deleteCandidateId === null) {
      return;
    }

    await history.removeHistoryItem(deleteCandidateId);
    setDeleteCandidateId(null);
  }

  async function handleExport(kind: ExportKind) {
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
      <DeleteHistoryDialog
        itemTitle={deleteCandidate?.title ?? "this transcript"}
        onCancel={() => setDeleteCandidateId(null)}
        onConfirm={() => void confirmDeleteHistoryItem()}
        open={deleteCandidate !== null}
      />

      <div className="flex h-screen overflow-hidden bg-background">
        <HistoryRail
          guideAnchorRef={guideAnchorRef}
          historyPanelRef={historyPanelRef}
          historyAnchorRef={historyAnchorRef}
          items={history.items}
          loading={history.loading}
          onDelete={(id) => setDeleteCandidateId(id)}
          onOpenGuide={() => void openGuide()}
          onSearchChange={history.setSearch}
          onSelect={(id) => void history.selectHistoryItem(id)}
          search={history.search}
          selectedId={history.selectedId}
          settingsAnchorRef={settingsAnchorRef}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          {/* Header */}
          <header className="flex h-12 shrink-0 items-center justify-between border-b bg-card/20 px-4">
            <div className="flex min-w-0 items-center gap-3">
              <h1 className="truncate text-xs font-bold tracking-tight text-foreground/90 uppercase">
                {selectedItem ? selectedItem.title : "Workspace"}
              </h1>
              {selectedItem && (
                <div className="h-4 w-[1px] bg-border/50" />
              )}
              {selectedItem && (
                <span className="text-[10px] font-medium text-muted-foreground uppercase tracking-widest">
                  {sourceLabel(selectedItem.source_type)}
                </span>
              )}
            </div>
            
            <div className="flex shrink-0 items-center gap-4">
              <div className="flex items-center gap-2">
                <div className={cn("h-1.5 w-1.5 rounded-full", history.items.length > 0 ? "bg-emerald-500" : "bg-muted")} />
                <span className="text-[10px] font-bold text-muted-foreground/60">
                  {history.items.length} ARCHIVED
                </span>
              </div>
              {activeQueueCount > 0 && (
                <Badge className="h-5 bg-primary/10 text-primary border-primary/20 text-[9px] font-bold rounded-sm">
                  {activeQueueCount} PROCESSING
                </Badge>
              )}
            </div>
          </header>

          {/* Content Area */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/10">
            {/* Input section (Structured Panel) */}
            <div className="shrink-0 border-b bg-background">
              {combinedError && (
                <div className="bg-destructive/5 border-b border-destructive/10 px-4 py-1.5">
                  <ErrorDisplay error={combinedError} />
                </div>
              )}
              <div ref={fetchPanelRef}>
                <ComposerCard
                  onAddField={() => setUrlInputs((cur) => [...cur, ""])}
                  onChangeUrl={(index, value) =>
                    setUrlInputs((cur) => cur.map((u, i) => (i === index ? value : u)))
                  }
                  onRemoveField={handleRemoveUrlField}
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

            {/* Workspace (Grounded Panel) */}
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
          </div>
        </main>
      </div>
    </TooltipProvider>
  );
}
