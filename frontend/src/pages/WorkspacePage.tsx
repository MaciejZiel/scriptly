import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronUp, Library, Plus } from "lucide-react";

import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useToast } from "@/components/ui/toast";
import { BackendDown } from "@/components/workspace/BackendDown";
import { Composer } from "@/components/workspace/Composer";
import { DeleteDialog } from "@/components/workspace/DeleteDialog";
import { EmptyState } from "@/components/workspace/EmptyState";
import { LibraryRail } from "@/components/workspace/LibraryRail";
import { QueueList } from "@/components/workspace/QueueList";
import { ToolsPanel, type ToolsPanelProps, type ToolsTab } from "@/components/workspace/ToolsPanel";
import { TranscriptReader } from "@/components/workspace/TranscriptReader";
import { useHistory } from "@/hooks/useHistory";
import { finishedTranscripts, type QueueItem, useQueue } from "@/hooks/useQueue";
import { useSettings } from "@/hooks/useSettings";
import { useTranscript } from "@/hooks/useTranscript";
import { apiBaseUrl, type ExportKind } from "@/lib/api";
import { BACKEND_UNREACHABLE, cn } from "@/lib/utils";

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function WorkspacePage() {
  const history = useHistory();
  const queue = useQueue();
  const settings = useSettings();
  const transcript = useTranscript(history.selectedItem);
  const toast = useToast();

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [links, setLinks] = useState("");
  // Phones fold the composer away while reading; there is no room for both.
  const [composerOpen, setComposerOpen] = useState(false);
  const [toolsTab, setToolsTab] = useState<ToolsTab>("notes");
  const [refreshedIds, setRefreshedIds] = useState<ReadonlySet<number>>(new Set());

  const { items, search, selectedId, selectedItem, loadHistory, selectHistoryItem } = history;
  const backendDown = history.error?.error_type === BACKEND_UNREACHABLE;
  const deleteTarget = items.find((item) => item.id === deleteId) ?? null;
  const composerFolded = selectedItem !== null && !composerOpen;
  // Read when a batch settles, to see whether the user opened something else meanwhile.
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  useEffect(() => {
    const timer = window.setTimeout(() => void loadHistory(search), 250);
    return () => window.clearTimeout(timer);
  }, [loadHistory, search]);

  // Open the newest transcript on start so the first screen is a transcript, not a blank page.
  useEffect(() => {
    if (selectedId === null && items.length > 0) void selectHistoryItem(items[0].id);
  }, [items, selectedId, selectHistoryItem]);

  // Each transcript starts on Notes; Export only switches the tab for the one in front of you.
  useEffect(() => setToolsTab("notes"), [selectedId]);

  const openTranscript = useCallback(
    (id: number) => {
      setLibraryOpen(false);
      setComposerOpen(false);
      void selectHistoryItem(id);
    },
    [selectHistoryItem],
  );

  function focusComposer() {
    setComposerOpen(true);
    // Wait a frame so a folded composer is visible before it takes focus.
    requestAnimationFrame(() => document.getElementById("composer-links")?.focus());
  }

  /** Shows the first new transcript, unless the user opened another one while the batch ran. */
  async function showFinished(settled: QueueItem[], selectedAtStart: number | null) {
    const done = finishedTranscripts(settled);
    if (done.length === 0) return;
    await loadHistory(search);
    if (selectedAtStart === null || selectedIdRef.current === selectedAtStart) await selectHistoryItem(done[0].id);
  }

  async function handleSubmit(urls: string[], files: File[]) {
    setComposerOpen(false);
    const selectedAtStart = selectedIdRef.current;
    const settled = (await Promise.all([queue.enqueue(urls), queue.enqueueFiles(files)])).flat();
    const refreshed = finishedTranscripts(settled).filter((item) => item.already_saved).map((item) => item.id);
    if (refreshed.length > 0) setRefreshedIds((current) => new Set([...current, ...refreshed]));
    await showFinished(settled, selectedAtStart);
  }

  // A link YouTube can't use goes back into the box to be fixed, instead of a Retry that would fail again.
  function handleEdit(queueId: string) {
    const item = queue.items.find((candidate) => candidate.id === queueId);
    if (item?.retry.kind !== "url") return;
    setLinks((current) => [current.trim(), item.retry.kind === "url" ? item.retry.url : ""].filter(Boolean).join("\n"));
    queue.removeItem(queueId);
    focusComposer();
  }

  async function handleRetry(queueId: string) {
    const selectedAtStart = selectedIdRef.current;
    await showFinished(await queue.retryItem(queueId), selectedAtStart);
  }

  async function handleRetryBackend() {
    setRetrying(true);
    try {
      await Promise.all([loadHistory(search), settings.refreshSettings()]);
    } finally {
      setRetrying(false);
    }
  }

  async function confirmDelete() {
    if (deleteId === null) return;
    try {
      await history.removeHistoryItem(deleteId);
      toast.success("Transcript deleted");
    } catch {
      toast.error("Couldn't delete the transcript. Is the backend running?");
    } finally {
      setDeleteId(null);
    }
  }

  async function copyText(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied to the clipboard");
    } catch {
      toast.error("The browser didn't allow copying.");
    }
  }

  async function handleExport(kind: ExportKind) {
    if (!selectedItem) return;
    setExporting(kind);
    try {
      const blob = await transcript.runExport(kind);
      if (!blob) return;
      const name = selectedItem.title.replace(/[\\/:*?"<>|]/g, "-").trim() || "transcript";
      downloadBlob(blob, `${name}.${kind}`);
    } finally {
      setExporting(null);
    }
  }

  const rail = (onClose?: () => void) => (
    <LibraryRail
      items={items}
      loading={history.loading}
      onClose={onClose}
      onDelete={setDeleteId}
      onSearchChange={history.setSearch}
      onSelect={openTranscript}
      search={search}
      selectedId={selectedId}
      unavailable={backendDown}
    />
  );

  const toolsProps: Omit<ToolsPanelProps, "transcript"> = {
    tab: toolsTab,
    onTabChange: setToolsTab,
    error: transcript.error,
    onDismissError: transcript.clearError,
    onSave: (patch) => history.patchHistoryItem(selectedItem!.id, patch),
    translatedText: transcript.translatedText,
    translating: transcript.translating,
    onTranslate: (direction) => void transcript.translate(direction),
    summary: transcript.summary,
    summarizing: transcript.summarizing,
    hasGeminiKey: settings.settings.gemini_api_key !== "",
    onSummarize: () => {
      const id = selectedItem?.id;
      void transcript.summarize().then((summary) => {
        // Functional update: notes saved while the summary was running must survive.
        if (summary) history.setSelectedItem((current) => (current && current.id === id ? { ...current, summary } : current));
      });
    },
    includeTimestamps: transcript.includeTimestamps,
    onIncludeTimestampsChange: transcript.setIncludeTimestamps,
    exporting,
    onExport: (kind) => void handleExport(kind),
    onCopyText: (text) => void copyText(text),
  };

  return (
    <div className="flex h-full">
      <div className="hidden w-[280px] shrink-0 lg:block">{rail()}</div>

      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-14 shrink-0 items-center gap-2 border-b px-2 lg:hidden">
          <Button onClick={() => setLibraryOpen(true)} variant="ghost">
            <Library aria-hidden size={18} />
            Library
          </Button>
          <span className="flex-1 text-center text-base font-bold tracking-tight">Scriptly</span>
          <div className="flex w-[6.5rem] justify-end">
            {selectedItem && !backendDown ? (
              <Button
                aria-controls="composer"
                aria-expanded={!composerFolded}
                className="sm:hidden"
                onClick={() => (composerFolded ? focusComposer() : setComposerOpen(false))}
                variant="ghost"
              >
                {composerFolded ? <Plus aria-hidden size={18} /> : <ChevronUp aria-hidden size={18} />}
                Add
              </Button>
            ) : null}
          </div>
        </div>

        {backendDown ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <BackendDown apiUrl={apiBaseUrl()} onRetry={() => void handleRetryBackend()} retrying={retrying} />
          </div>
        ) : (
          <div className="flex min-h-0 flex-1">
            <div className="flex min-w-0 flex-1 flex-col">
              <div
                className={cn(
                  "shrink-0 border-b bg-muted/60",
                  composerFolded && queue.items.length === 0 && !history.error && "max-sm:hidden",
                )}
              >
                <div className="mx-auto max-w-reader space-y-2 px-4 py-3 sm:px-8">
                  <div className={cn(composerFolded && "max-sm:hidden")} id="composer">
                    <Composer links={links} onLinksChange={setLinks} onSubmit={(urls, files) => void handleSubmit(urls, files)} />
                  </div>
                  <div className="max-h-32 overflow-y-auto sm:max-h-48">
                    <QueueList
                      items={queue.items}
                      onCancel={(id) => void queue.cancelItem(id)}
                      onDismiss={queue.removeItem}
                      onEdit={handleEdit}
                      onOpen={openTranscript}
                      onRetry={(id) => void handleRetry(id)}
                      refreshedIds={refreshedIds}
                    />
                  </div>
                  <ErrorNote error={history.error} />
                </div>
              </div>

              {selectedItem ? (
                <TranscriptReader
                  key={selectedItem.id}
                  onCopy={() => void copyText(selectedItem.transcript_text)}
                  onOpenExport={() => {
                    setToolsTab("export");
                    // On wide screens the panel is already visible; smaller ones open it as a sheet.
                    if (!window.matchMedia("(min-width: 1280px)").matches) setToolsOpen(true);
                  }}
                  onOpenTools={() => setToolsOpen(true)}
                  transcript={selectedItem}
                />
              ) : (
                <div className="min-h-0 flex-1 overflow-y-auto">
                  {items.length === 0 && !history.loading ? <EmptyState /> : null}
                </div>
              )}
            </div>

            {selectedItem ? (
              <aside aria-label="Transcript tools" className="hidden w-[340px] shrink-0 border-l xl:flex">
                <ToolsPanel key={selectedItem.id} transcript={selectedItem} {...toolsProps} />
              </aside>
            ) : null}
          </div>
        )}
      </div>

      <Sheet label="Library" onClose={() => setLibraryOpen(false)} open={libraryOpen} side="left">
        {rail(() => setLibraryOpen(false))}
      </Sheet>
      <Sheet label="Transcript tools" onClose={() => setToolsOpen(false)} open={toolsOpen && selectedItem !== null} side="bottom">
        {selectedItem ? (
          <ToolsPanel key={selectedItem.id} onClose={() => setToolsOpen(false)} transcript={selectedItem} {...toolsProps} />
        ) : null}
      </Sheet>
      <DeleteDialog onCancel={() => setDeleteId(null)} onConfirm={() => void confirmDelete()} title={deleteTarget?.title ?? null} />
    </div>
  );
}
