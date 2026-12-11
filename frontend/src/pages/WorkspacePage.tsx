import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Library, Moon, Plus, Settings, Sun, X } from "lucide-react";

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
import { ToolsPanel, type ToolsPanelProps, type ToolsTab, toolsTabs } from "@/components/workspace/ToolsPanel";
import { TranscriptReader } from "@/components/workspace/TranscriptReader";
import { useAccess } from "@/hooks/useAccess";
import { useHistory } from "@/hooks/useHistory";
import { finishedTranscripts, type QueueItem, useQueue } from "@/hooks/useQueue";
import { useSettings } from "@/hooks/useSettings";
import { useTranscript } from "@/hooks/useTranscript";
import { apiBaseUrl, type ExportKind } from "@/lib/api";
import { useTheme } from "@/lib/theme";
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
  const access = useAccess();
  // Write controls appear once the backend has said they may be used (always, locally).
  const canWrite = access?.canWrite === true;
  const readOnly = !canWrite;
  const firstTab: ToolsTab = readOnly ? "summary" : "notes";
  const history = useHistory();
  const queue = useQueue();
  const settings = useSettings(canWrite);
  const transcript = useTranscript(history.selectedItem);
  const toast = useToast();
  const theme = useTheme();

  const [libraryOpen, setLibraryOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [exporting, setExporting] = useState<ExportKind | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [links, setLinks] = useState("");
  // Phones fold the composer away while reading; there is no room for both.
  const [composerOpen, setComposerOpen] = useState(false);
  const [toolsTab, setToolsTab] = useState<ToolsTab>(firstTab);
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

  // Each transcript starts on Notes (Summary on a read-only copy); Export only switches the tab
  // for the one in front of you.
  useEffect(() => setToolsTab(firstTab), [selectedId, firstTab]);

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
      onDelete={canWrite ? setDeleteId : undefined}
      onSearchChange={history.setSearch}
      onSelect={openTranscript}
      search={search}
      remote={access?.publicMode === true}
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
    readOnly,
  };

  const readerLoading = selectedId !== null && selectedItem?.id !== selectedId;
  const showDeck = !backendDown && ((canWrite && queue.items.length > 0) || history.error !== null);

  function openTools(tab?: ToolsTab) {
    if (tab) setToolsTab(tab);
    setToolsOpen(true);
  }

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 py-3 pl-4 pr-2 md:pl-[1.375rem] md:pr-4">
        <span className="condensed mr-auto text-[1.5rem] font-extrabold leading-none tracking-[0.005em] [font-stretch:70%] lg:mr-6">
          Scriptly
        </span>
        {backendDown || !canWrite ? null : (
          <div
            className={cn(
              "order-last basis-full lg:order-none lg:flex-1 lg:basis-auto",
              composerFolded && "max-lg:hidden",
            )}
            id="composer"
          >
            <Composer links={links} onLinksChange={setLinks} onSubmit={(urls, files) => void handleSubmit(urls, files)} />
          </div>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <Button aria-label="Library" className="lg:hidden" onClick={() => setLibraryOpen(true)} size="icon" variant="ghost">
            <Library aria-hidden size={19} />
          </Button>
          {selectedItem && !backendDown && canWrite ? (
            <Button
              aria-controls="composer"
              aria-expanded={!composerFolded}
              aria-label={composerFolded ? "Add links or files" : "Close the link box"}
              className="lg:hidden"
              onClick={() => (composerFolded ? focusComposer() : setComposerOpen(false))}
              size="icon"
              variant="ghost"
            >
              {composerFolded ? <Plus aria-hidden size={20} /> : <X aria-hidden size={20} />}
            </Button>
          ) : null}
          <Button
            aria-label={theme.dark ? "Switch to the light theme" : "Switch to the dark theme"}
            className="max-sm:hidden"
            onClick={() => theme.setPreference(theme.dark ? "light" : "dark")}
            size="icon"
            title={theme.dark ? "Light theme" : "Dark theme"}
            variant="ghost"
          >
            {theme.dark ? <Sun aria-hidden size={18} /> : <Moon aria-hidden size={18} />}
          </Button>
          {canWrite ? (
            <Button asChild className="max-sm:hidden" size="icon" variant="ghost">
              <Link aria-label="Settings" title="Settings" to="/settings">
                <Settings aria-hidden size={18} />
              </Link>
            </Button>
          ) : access?.publicMode ? (
            // A plain link: the sign-in form is served by the API, outside the app's routes.
            <a
              className="semi-condensed px-2.5 text-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
              href={`${apiBaseUrl()}/auth/login`}
            >
              Read-only copy · Owner sign-in
            </a>
          ) : null}
        </div>
      </header>

      {showDeck ? (
        <section
          aria-label="Upload queue"
          className="max-h-[11.5rem] shrink-0 space-y-2 overflow-y-auto bg-muted py-2.5 pl-4 pr-2 md:pl-[1.375rem] md:pr-4"
        >
          <QueueList
            items={queue.items}
            onCancel={(id) => void queue.cancelItem(id)}
            onDismiss={queue.removeItem}
            onEdit={handleEdit}
            onOpen={openTranscript}
            onRetry={(id) => void handleRetry(id)}
            refreshedIds={refreshedIds}
          />
          <ErrorNote className="max-w-3xl" error={history.error} />
        </section>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div className="hidden w-[18.5rem] shrink-0 lg:block">{rail()}</div>

        <main className="flex min-w-0 flex-1 flex-col">
          {backendDown ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <BackendDown apiUrl={apiBaseUrl()} onRetry={() => void handleRetryBackend()} retrying={retrying} />
            </div>
          ) : selectedItem ? (
            <TranscriptReader
              key={selectedItem.id}
              loading={readerLoading}
              onCopy={() => void copyText(selectedItem.transcript_text)}
              onOpenExport={() => {
                setToolsTab("export");
                // On wide screens the panel is already visible; smaller ones open it as a sheet.
                if (!window.matchMedia("(min-width: 1280px)").matches) setToolsOpen(true);
              }}
              onOpenTools={() => openTools()}
              transcript={selectedItem}
            />
          ) : readerLoading || (history.loading && items.length === 0) ? (
            <ReaderSkeleton />
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto">{items.length === 0 ? <EmptyState /> : null}</div>
          )}
        </main>

        {selectedItem && !backendDown ? (
          <aside aria-label="Transcript tools" className="hidden w-[21.25rem] shrink-0 xl:flex">
            <ToolsPanel key={selectedItem.id} transcript={selectedItem} {...toolsProps} />
          </aside>
        ) : null}
      </div>

      {selectedItem && !backendDown ? (
        <nav aria-label="Transcript tools" className="flex shrink-0 justify-around bg-muted px-2 py-1.5 md:hidden">
          {toolsTabs(readOnly).map(({ id, label }) => (
            <button
              className="h-11 rounded px-2.5 text-sm font-semibold text-muted-foreground transition-colors duration-150 active:bg-secondary"
              key={id}
              onClick={() => openTools(id)}
              type="button"
            >
              {label}
            </button>
          ))}
        </nav>
      ) : null}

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

/** The shape of a transcript while the first one loads: blank strip, a title, a few paragraphs. */
function ReaderSkeleton() {
  return (
    <div aria-label="Loading the transcript" className="grid min-h-0 flex-1 grid-cols-[2.75rem_minmax(0,1fr)] md:grid-cols-[5.5rem_minmax(0,1fr)]" role="status">
      <div className="flex justify-center py-5 md:pl-10">
        <div className="w-1.5 rounded-full bg-foreground/10 md:w-2" />
      </div>
      <div className="max-w-reader space-y-4 pl-1 pr-4 pt-7 md:pl-2 md:pr-10">
        <div className="h-3.5 w-40 rounded-sm bg-muted" />
        <div className="h-8 w-3/4 rounded-sm bg-muted" />
        <div className="h-3.5 w-56 rounded-sm bg-muted" />
        {[92, 84, 96, 70].map((width, index) => (
          <div className="space-y-2.5 pt-5 md:pl-[4.5rem]" key={index}>
            <div className="h-3.5 rounded-sm bg-muted" style={{ width: `${width}%` }} />
            <div className="h-3.5 rounded-sm bg-muted" style={{ width: `${width - 8}%` }} />
            <div className="h-3.5 w-1/2 rounded-sm bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}
