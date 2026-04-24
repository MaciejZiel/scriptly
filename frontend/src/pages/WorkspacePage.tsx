import { FormEvent, useEffect, useMemo, useRef, useState } from "react";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { OnboardingTour, type TourStep } from "@/components/OnboardingTour";
import { useToast } from "@/components/ui/toast";
import { ComposerCard } from "@/components/workspace/ComposerCard";
import { DeleteHistoryDialog } from "@/components/workspace/DeleteHistoryDialog";
import { EmptyWorkspace } from "@/components/workspace/EmptyWorkspace";
import { HistoryRail } from "@/components/workspace/HistoryRail";
import { QueueRibbon } from "@/components/workspace/QueueRibbon";
import { TranscriptCanvas } from "@/components/workspace/TranscriptCanvas";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useHistory } from "@/hooks/useHistory";
import { useQueue } from "@/hooks/useQueue";
import { useSettings } from "@/hooks/useSettings";
import { useTranscript } from "@/hooks/useTranscript";
import type { ExportKind } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { TranscriptBatchSuccess } from "@/types";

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

function mergeUniqueFiles(current: File[], incoming: File[]) {
  const known = new Set(current.map(fileSignature));
  const next = [...current];
  for (const file of incoming) {
    const signature = fileSignature(file);
    if (known.has(signature)) continue;
    known.add(signature);
    next.push(file);
  }
  return next;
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
  const toast = useToast();

  const [urlInputs, setUrlInputs] = useState([""]);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [labelDraft, setLabelDraft] = useState("");
  const [notesDraft, setNotesDraft] = useState("");
  const [transcriptSearch, setTranscriptSearch] = useState("");
  const [tourDismissed, setTourDismissed] = useState(false);
  const [deleteCandidateId, setDeleteCandidateId] = useState<number | null>(null);
  const [tourOpenOverride, setTourOpenOverride] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const headerActionsRef = useRef<HTMLDivElement>(null);
  const sidebarRailRef = useRef<HTMLElement | null>(null);
  const historyPanelRef = useRef<HTMLDivElement>(null);
  const historyAnchorRef = useRef<HTMLDivElement>(null);
  const fetchPanelRef = useRef<HTMLDivElement>(null);
  const workspacePanelRef = useRef<HTMLDivElement>(null);

  const selectedItem = history.selectedItem;
  const combinedError = transcript.error ?? history.error ?? settings.error;
  const summaryEnabled = settings.settings.gemini_api_key !== "";
  // Wait for the settings fetch to complete before deciding whether to pop the tour.
  // Without this guard the modal flickers open on first paint and then auto-dismisses.
  const shouldShowTour =
    !settings.loading && settings.settings.onboarding_shown === "false" && !tourDismissed;
  const tourOpen = shouldShowTour || tourOpenOverride;
  const activeQueueCount = queue.items.filter((item) => item.status === "pending" || item.status === "fetching").length;
  const queueErrorItems = queue.items.filter((item) => item.status === "error" && item.error);
  const deleteCandidate = history.items.find((item) => item.id === deleteCandidateId) ?? null;

  const tourSteps = useMemo<TourStep[]>(
    () => [
      {
        id: "header",
        title: "Help and settings",
        description: "Replay this tour with the ? button. The gear opens API keys and onboarding reset.",
        placement: "right",
        targetRef: headerActionsRef,
      },
      {
        id: "history",
        title: "Your library is the left rail",
        description: "Every processed transcript stays here so you can reopen work without losing context.",
        placement: "right",
        targetRef: sidebarRailRef,
      },
      {
        id: "fetch",
        title: "Start from links or local media",
        description: "Paste YouTube URLs, upload mp3 or mp4 files, or drop them onto the panel.",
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
    if (submitting) return;

    setSubmitting(true);
    try {
      const urlsToSubmit = urlInputs.map((url) => url.trim());
      const urlResults = await queue.enqueue(urlsToSubmit);
      const fileResults = await queue.enqueueFiles(selectedFiles);
      const results: TranscriptBatchSuccess[] = [...urlResults, ...fileResults];

      if (results.length > 0) {
        await history.loadHistory(history.search);
        await history.selectHistoryItem(results[0].id);
      }

      // Preserve inputs for failed URLs so users don't have to paste again. A URL
      // is considered "processed" if the queue returned a success row for it.
      const successfulUrls = new Set(urlResults.map((item) => item.url));
      const remainingUrls = urlsToSubmit.filter(
        (url) => url.length === 0 || !successfulUrls.has(url),
      );
      setUrlInputs(remainingUrls.length > 0 ? remainingUrls : [""]);

      const successfulFiles = new Set(fileResults.map((item) => item.original_filename));
      const remainingFiles = selectedFiles.filter(
        (file) => !successfulFiles.has(file.name),
      );
      setSelectedFiles(remainingFiles);

      const failedUrls = urlsToSubmit.filter((url) => url.length > 0 && !successfulUrls.has(url));
      const failedFiles = selectedFiles.filter((file) => !successfulFiles.has(file.name));
      const totalFailures = failedUrls.length + failedFiles.length;
      if (results.length > 0 && totalFailures === 0) {
        toast.success(`Processed ${results.length} item${results.length === 1 ? "" : "s"}`);
      } else if (totalFailures > 0 && results.length > 0) {
        toast.info(`${results.length} succeeded, ${totalFailures} failed — check the queue.`);
      } else if (totalFailures > 0) {
        toast.error(`${totalFailures} item${totalFailures === 1 ? "" : "s"} failed — see the queue for details.`);
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRetry(id: string) {
    const retried = await queue.retryItem(id);
    if (retried.length > 0) {
      await history.loadHistory(history.search);
      await history.selectHistoryItem(retried[0].id);
      toast.success("Retry succeeded");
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

    try {
      await history.removeHistoryItem(deleteCandidateId);
      toast.success("Transcript deleted");
    } catch {
      toast.error("Could not delete transcript");
    } finally {
      setDeleteCandidateId(null);
    }
  }

  async function handleExport(kind: ExportKind) {
    const result = await transcript.runExport(kind);
    if (!result || !selectedItem) return;

    const safeTitle = selectedItem.title.replace(/[\\/:*?"<>|]/g, "-").trim() || "transcript";
    downloadBlob(result, `${safeTitle}.${kind}`);
    toast.success(`Exported ${kind.toUpperCase()}`);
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
          headerActionsRef={headerActionsRef}
          historyAnchorRef={historyAnchorRef}
          historyPanelRef={historyPanelRef}
          railRef={sidebarRailRef}
          items={history.items}
          loading={history.loading}
          onDelete={(id) => setDeleteCandidateId(id)}
          onOpenGuide={() => void openGuide()}
          onSearchChange={history.setSearch}
          onSelect={(id) => void history.selectHistoryItem(id)}
          search={history.search}
          selectedId={history.selectedId}
        />

        <main className="flex min-w-0 flex-1 flex-col overflow-hidden">
          <header className="flex h-12 shrink-0 items-center justify-between border-b bg-card/20 px-4">
            <div className="flex min-w-0 items-center gap-3">
              <h1 className="truncate text-xs font-bold tracking-tight text-foreground/90 uppercase">
                {selectedItem ? selectedItem.title : "Workspace"}
              </h1>
              {selectedItem && <div className="h-4 w-[1px] bg-border/50" />}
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

          <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/10">
            <div className="shrink-0 border-b bg-background">
              {combinedError && (
                <div className="border-b border-destructive/20 bg-destructive/5 px-4 py-2 ring-1 ring-inset ring-destructive/10">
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
                    setSelectedFiles((cur) =>
                      mergeUniqueFiles(cur, Array.isArray(files) ? files : Array.from(files)),
                    );
                  }}
                  onRemoveFile={(signature) =>
                    setSelectedFiles((cur) => cur.filter((f) => fileSignature(f) !== signature))
                  }
                  onSubmit={handleFetch}
                  processing={submitting || queue.active}
                  selectedFiles={selectedFiles}
                  urlInputs={urlInputs}
                />
              </div>
              <QueueRibbon items={queue.items} onClearDone={queue.clearDone} />
              {queueErrorItems.length > 0 ? (
                <div aria-live="polite" className="border-t border-destructive/25 bg-destructive/[0.07] px-3 py-2.5" role="status">
                  <p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-destructive/90">
                    Processing issues ({queueErrorItems.length})
                  </p>
                  <div className="space-y-3">
                    {queueErrorItems.map((item) => (
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between" key={item.id}>
                        <div className="min-w-0 flex-1">
                          <p className="mb-1 truncate font-mono text-[10px] text-muted-foreground" title={item.label}>
                            {item.label}
                          </p>
                          <ErrorDisplay compact error={item.error ?? null} />
                        </div>
                        <div className="flex shrink-0 items-center gap-2 self-end sm:self-start">
                          {item.retryPayload ? (
                            <Button
                              className="h-7 text-[10px] font-bold uppercase tracking-tight"
                              onClick={() => void handleRetry(item.id)}
                              size="sm"
                              type="button"
                              variant="outline"
                            >
                              Retry
                            </Button>
                          ) : null}
                          <Button
                            className="h-7 text-[10px] font-bold uppercase tracking-tight"
                            onClick={() => queue.removeItem(item.id)}
                            size="sm"
                            type="button"
                            variant="ghost"
                          >
                            Dismiss
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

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
                  onSaveLabel={() => history.patchHistoryItem(selectedItem.id, { label: labelDraft })}
                  onSaveNotes={() => history.patchHistoryItem(selectedItem.id, { notes: notesDraft })}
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
