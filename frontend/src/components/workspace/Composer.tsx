import { DragEvent, useRef, useState } from "react";
import { FileAudio2, FileVideo, Link2, Paperclip, X } from "lucide-react";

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

type ComposerProps = {
  links: string;
  onLinksChange: (links: string) => void;
  /** Hands the links and files to the queue; the form is free again right away. */
  onSubmit: (urls: string[], files: File[]) => void;
  className?: string;
};

export function Composer({ links, onLinksChange: setLinks, onSubmit, className }: ComposerProps) {
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const urls = parseLinks(links);
  const disabled = urls.length === 0 && files.length === 0;

  function handleSubmit(event: { preventDefault: () => void }) {
    event.preventDefault();
    if (disabled) return;
    // Progress and failures live in the queue below; the form clears so more can be added.
    onSubmit(urls, files);
    setLinks("");
    setFiles([]);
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
    if (text) setLinks([links.trim(), text.trim()].filter(Boolean).join("\n"));
  }

  return (
    <form
      className={cn("flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-2", className)}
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
      <div
        className={cn(
          "flex min-h-10 min-w-0 flex-1 basis-[16rem] items-start gap-2.5 rounded bg-muted px-3 text-faint transition-colors duration-150 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ring lg:max-w-[40rem]",
          dragging && "bg-secondary outline-dashed outline-2 outline-signal",
        )}
      >
        <Link2 aria-hidden className="mt-3 shrink-0" size={16} />
        <label className="sr-only" htmlFor="composer-links">
          YouTube links
        </label>
        <textarea
          className="block max-h-36 min-h-10 w-full resize-none bg-transparent py-2 text-ui leading-6 text-foreground outline-none [field-sizing:content]"
          id="composer-links"
          onChange={(event) => setLinks(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) handleSubmit(event);
          }}
          placeholder={dragging ? "Drop mp3 or mp4 files, or a link" : "Paste YouTube links, one per line"}
          rows={1}
          spellCheck={false}
          value={links}
        />
      </div>

      <div className="flex shrink-0 items-center gap-1.5 max-sm:w-full">
        <Button
          onClick={() => fileInputRef.current?.click()}
          title="Transcribed on this computer with Whisper"
          variant="ghost"
        >
          <Paperclip aria-hidden size={16} />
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
        <Button className="max-sm:ml-auto" disabled={disabled} type="submit">
          Get transcripts
        </Button>
      </div>

      {files.length > 0 ? (
        <ul aria-label="Files to transcribe" className="flex basis-full flex-wrap gap-1.5">
          {files.map((file) => {
            const Icon = /\.mp4$/i.test(file.name) ? FileVideo : FileAudio2;
            return (
              <li className="flex h-9 max-w-full items-center gap-2 rounded bg-muted pl-3 text-sm" key={fileKey(file)}>
                <Icon aria-hidden className="shrink-0 text-muted-foreground" size={15} />
                <span className="truncate">{file.name}</span>
                <button
                  aria-label={`Remove ${file.name}`}
                  className="flex h-9 w-9 items-center justify-center rounded text-muted-foreground transition-colors duration-150 hover:text-foreground"
                  onClick={() => setFiles((current) => current.filter((f) => fileKey(f) !== fileKey(file)))}
                  type="button"
                >
                  <X aria-hidden size={14} />
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </form>
  );
}
