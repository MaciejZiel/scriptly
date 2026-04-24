import { ChangeEvent, DragEvent, FormEvent, useRef, useState } from "react";
import { FileAudio2, Film, Link2, Loader2, Plus, Upload, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type ComposerCardProps = {
  urlInputs: string[];
  selectedFiles: File[];
  processing?: boolean;
  onChangeUrl: (index: number, value: string) => void;
  onAddField: () => void;
  onRemoveField: (index: number) => void;
  onFilesSelected: (files: FileList | File[] | null) => void;
  onRemoveFile: (fileSignature: string) => void;
  onSubmit: (event: FormEvent) => void;
};

function fileSignature(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function hasAcceptedExtension(name: string) {
  const lower = name.toLowerCase();
  return lower.endsWith(".mp3") || lower.endsWith(".mp4");
}

function filterAcceptedFiles(files: FileList | File[]): File[] {
  return Array.from(files).filter((file) => hasAcceptedExtension(file.name));
}

export function ComposerCard({
  urlInputs,
  selectedFiles,
  processing = false,
  onAddField,
  onChangeUrl,
  onRemoveField,
  onFilesSelected,
  onRemoveFile,
  onSubmit,
}: ComposerCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setDragging] = useState(false);

  const readySources = urlInputs.filter((url) => url.trim().length > 0).length + selectedFiles.length;
  const hasInputs = readySources > 0;
  const submitDisabled = !hasInputs || processing;

  function handleDrop(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    setDragging(false);
    if (!event.dataTransfer?.files?.length) return;
    const accepted = filterAcceptedFiles(event.dataTransfer.files);
    if (accepted.length > 0) {
      onFilesSelected(accepted);
    }
  }

  function handleDragOver(event: DragEvent<HTMLFormElement>) {
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = "copy";
    }
    if (!isDragging) setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLFormElement>) {
    // Only flip off when we actually leave the form element entirely.
    if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
    setDragging(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitDisabled) return;
    onSubmit(event);
  }

  return (
    <form
      className={cn(
        "relative flex flex-col transition-colors",
        isDragging && "ring-1 ring-primary/40 ring-offset-0",
      )}
      onDragEnter={handleDragOver}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onSubmit={handleSubmit}
    >
      {isDragging ? (
        <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-primary/5 backdrop-blur-[1px]">
          <div className="rounded-md border border-primary/40 bg-background/90 px-4 py-2 text-[11px] font-bold uppercase tracking-widest text-primary">
            Drop mp3 or mp4 files to queue
          </div>
        </div>
      ) : null}
      <div className="grid lg:grid-cols-[1fr_280px] divide-x border-b border-border/50">
        <div className="p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50">YouTube Sources</p>
            <Button
              className="h-6 gap-1 px-2 text-[10px] font-medium"
              disabled={processing}
              onClick={onAddField}
              size="sm"
              type="button"
              variant="outline"
            >
              <Plus size={10} />
              Add URL
            </Button>
          </div>
          <div className="space-y-1.5">
            {urlInputs.map((url, index) => (
              <div className="relative group" key={index}>
                <Input
                  aria-label={`YouTube URL ${index + 1}`}
                  className="h-8 bg-muted/20 border-border/50 pl-3 pr-14 text-xs focus-visible:ring-1"
                  disabled={processing}
                  onChange={(event) => onChangeUrl(index, event.target.value)}
                  placeholder="Paste YouTube URL..."
                  value={url}
                />
                <div className="absolute right-8 top-1/2 -translate-y-1/2 text-muted-foreground/30">
                  <Link2 size={12} />
                </div>
                {urlInputs.length > 1 ? (
                  <Button
                    aria-label={`Remove URL field ${index + 1}`}
                    className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 text-muted-foreground/50 hover:text-destructive"
                    disabled={processing}
                    onClick={() => onRemoveField(index)}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <X size={11} />
                  </Button>
                ) : null}
              </div>
            ))}
          </div>
        </div>

        <div className="p-3 bg-muted/5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50 mb-2">Local Media</p>

          <label className={cn(
            "flex h-8 cursor-pointer items-center justify-center gap-2 rounded border border-dashed px-3 transition-colors",
            processing
              ? "cursor-not-allowed border-border/30 bg-muted/20 opacity-60"
              : "border-border/60 bg-background hover:border-primary/40 hover:bg-muted/20",
          )}>
            <Upload className="text-muted-foreground/60" size={12} />
            <span className="text-[11px] font-medium text-muted-foreground">
              {processing ? "Queue busy..." : "Choose or drop files..."}
            </span>
            <input
              accept=".mp3,.mp4,audio/mpeg,video/mp4"
              className="hidden"
              disabled={processing}
              multiple
              onChange={(event: ChangeEvent<HTMLInputElement>) => {
                onFilesSelected(event.target.files);
                event.target.value = "";
              }}
              ref={fileInputRef}
              type="file"
            />
          </label>

          {selectedFiles.length > 0 && (
            <div className="mt-2 space-y-1 max-h-[100px] overflow-y-auto">
              {selectedFiles.map((file) => (
                <div
                  className="flex items-center gap-2 rounded border border-border/30 bg-background px-2 py-1"
                  key={fileSignature(file)}
                >
                  <div className="shrink-0 text-muted-foreground/50">
                    {file.type.startsWith("video") ? <Film size={10} /> : <FileAudio2 size={10} />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[10px] font-medium text-foreground/80">{file.name}</p>
                  </div>
                  <Button
                    aria-label={`Remove ${file.name}`}
                    className="h-4 w-4 text-muted-foreground/40 hover:text-destructive"
                    disabled={processing}
                    onClick={() => onRemoveFile(fileSignature(file))}
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <X size={10} />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between bg-muted/10 px-4 py-2">
        <div className="flex items-center gap-2">
          <div className={cn(
            "h-1.5 w-1.5 rounded-full",
            hasInputs ? "bg-emerald-500 shadow-sm" : "bg-muted",
          )} />
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/40">
            {processing ? "Processing in progress" : `${readySources} ready to process`}
          </span>
        </div>
        <Button
          aria-busy={processing}
          className="h-8 px-4 text-[11px] font-bold uppercase tracking-tight"
          disabled={submitDisabled}
          size="sm"
          type="submit"
        >
          {processing ? (
            <>
              <Loader2 className="mr-1.5 size-3 animate-spin" />
              Processing...
            </>
          ) : (
            "Process Inputs"
          )}
        </Button>
      </div>
    </form>
  );
}
