import { DragEvent, useRef, useState } from "react";
import { FileAudio2, Film, Loader2, Paperclip, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { parseLinks } from "@/lib/transcript";
import { cn } from "@/lib/utils";

const ACCEPTED = /\.(mp3|mp4)$/i;

function fileKey(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function mergeFiles(current: File[], incoming: File[]) {
  const known = new Set(current.map(fileKey));
  return [...current, ...incoming.filter((file) => ACCEPTED.test(file.name) && !known.has(fileKey(file)))];
}

export type ComposerResult = { failedUrls: string[]; failedFiles: File[] };

type ComposerProps = {
  onSubmit: (urls: string[], files: File[]) => Promise<ComposerResult>;
};

export function Composer({ onSubmit }: ComposerProps) {
  const [links, setLinks] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const urls = parseLinks(links);
  const disabled = submitting || (urls.length === 0 && files.length === 0);

  async function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (disabled) return;
    setSubmitting(true);
    try {
      // Whatever failed stays in the form so it can be fixed or retried without pasting again.
      const { failedUrls, failedFiles } = await onSubmit(urls, files);
      setLinks(failedUrls.join("\n"));
      setFiles(failedFiles);
    } finally {
      setSubmitting(false);
    }
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    setDragging(false);
    const dropped = Array.from(event.dataTransfer.files);
    if (dropped.length > 0) {
      setFiles((current) => mergeFiles(current, dropped));
      return;
    }
    const text = event.dataTransfer.getData("text/plain");
    if (text) setLinks((current) => [current.trim(), text.trim()].filter(Boolean).join("\n"));
  }

  return (
    <form
      className={cn(
        "relative rounded border border-input bg-background has-[textarea:focus-visible]:outline has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-ring",
        dragging && "border-dashed border-ring bg-muted",
      )}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
      }}
      onDragOver={(event) => {
        event.preventDefault();
        setDragging(true);
      }}
      onDrop={handleDrop}
      onSubmit={handleSubmit}
    >
      <label className="sr-only" htmlFor="composer-links">
        YouTube links
      </label>
      <textarea
        className="block max-h-36 min-h-[2.75rem] w-full resize-none bg-transparent px-3 py-2.5 text-base leading-6 placeholder:text-muted-foreground focus-visible:outline-none [field-sizing:content]"
        id="composer-links"
        onChange={(event) => setLinks(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void handleSubmit(event);
        }}
        placeholder={dragging ? "Drop mp3 or mp4 files, or a link" : "Paste YouTube links, one per line"}
        rows={1}
        spellCheck={false}
        value={links}
      />

      {files.length > 0 ? (
        <ul aria-label="Files to transcribe" className="flex flex-wrap gap-1.5 px-3 pb-2">
          {files.map((file) => {
            const Icon = /\.mp4$/i.test(file.name) ? Film : FileAudio2;
            return (
              <li className="flex h-8 max-w-full items-center gap-1.5 rounded bg-muted pl-2.5 text-sm" key={fileKey(file)}>
                <Icon aria-hidden className="text-muted-foreground" size={14} />
                <span className="truncate">{file.name}</span>
                <button
                  aria-label={`Remove ${file.name}`}
                  className="flex h-8 w-8 items-center justify-center rounded text-muted-foreground hover:text-foreground"
                  onClick={() => setFiles((current) => current.filter((f) => fileKey(f) !== fileKey(file)))}
                  type="button"
                >
                  <X size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex items-center gap-2 border-t px-2 py-2">
        <Button onClick={() => fileInputRef.current?.click()} size="sm" variant="ghost">
          <Paperclip aria-hidden size={15} />
          Add mp3 or mp4
        </Button>
        <input
          accept=".mp3,.mp4,audio/mpeg,video/mp4"
          className="hidden"
          multiple
          onChange={(event) => {
            setFiles((current) => mergeFiles(current, Array.from(event.target.files ?? [])));
            event.target.value = "";
          }}
          ref={fileInputRef}
          tabIndex={-1}
          type="file"
        />
        <span className="hidden flex-1 text-meta text-muted-foreground md:block">
          Files are transcribed on this computer with Whisper.
        </span>
        <Button className="ml-auto" disabled={disabled} size="sm" type="submit">
          {submitting ? <Loader2 aria-hidden className="animate-spin" size={15} /> : null}
          {submitting ? "Fetching…" : "Get transcript"}
        </Button>
      </div>
    </form>
  );
}
