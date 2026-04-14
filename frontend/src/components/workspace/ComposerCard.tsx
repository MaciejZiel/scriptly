import { ChangeEvent, FormEvent } from "react";
import { FileAudio2, Film, Link2, Plus, Upload, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type ComposerCardProps = {
  urlInputs: string[];
  selectedFiles: File[];
  onChangeUrl: (index: number, value: string) => void;
  onAddField: () => void;
  onFilesSelected: (files: FileList | null) => void;
  onRemoveFile: (fileSignature: string) => void;
  onSubmit: (event: FormEvent) => void;
};

function fileSignature(file: File) {
  return `${file.name}-${file.size}-${file.lastModified}`;
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ComposerCard({
  urlInputs,
  selectedFiles,
  onAddField,
  onChangeUrl,
  onFilesSelected,
  onRemoveFile,
  onSubmit,
}: ComposerCardProps) {
  const readySources = urlInputs.filter((url) => url.trim().length > 0).length + selectedFiles.length;
  const hasInputs = readySources > 0;

  return (
    <Card className="rounded-none border-0 border-b border-border shadow-none">
      <CardContent className="p-0">
        <form onSubmit={onSubmit}>
          <div className="grid xl:grid-cols-[1fr_260px] divide-x divide-border">
            {/* YouTube URLs */}
            <div className="px-3 py-2.5">
              <div className="flex items-center justify-between">
                <p className="section-label">YouTube URLs</p>
                <Button className="h-6 gap-1 px-1.5 text-[11px]" onClick={onAddField} size="sm" type="button" variant="ghost">
                  <Plus size={11} />
                  Add
                </Button>
              </div>
              <div className="mt-2 space-y-1.5">
                {urlInputs.map((url, index) => (
                  <div className="flex items-center gap-1.5" key={index}>
                    <Link2 className="shrink-0 text-muted-foreground/50" size={12} />
                    <Input
                      className="h-7 text-xs"
                      onChange={(event) => onChangeUrl(index, event.target.value)}
                      placeholder="https://youtube.com/watch?v=…"
                      value={url}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Local media */}
            <div className="px-3 py-2.5">
              <p className="section-label">Local media</p>
              <label className="mt-2 flex cursor-pointer items-center gap-2 rounded border border-dashed border-border px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-muted/20">
                <Upload className="shrink-0" size={12} />
                Choose .mp3 or .mp4
                <input
                  accept=".mp3,.mp4,audio/mpeg,video/mp4"
                  className="hidden"
                  multiple
                  onChange={(event: ChangeEvent<HTMLInputElement>) => onFilesSelected(event.target.files)}
                  type="file"
                />
              </label>

              {selectedFiles.length > 0 ? (
                <div className="mt-1.5 space-y-1">
                  {selectedFiles.map((file) => (
                    <div className="flex items-center gap-1.5 rounded border border-border px-2 py-1" key={fileSignature(file)}>
                      {file.type.startsWith("video") ? (
                        <Film className="shrink-0 text-muted-foreground" size={11} />
                      ) : (
                        <FileAudio2 className="shrink-0 text-muted-foreground" size={11} />
                      )}
                      <span className="flex-1 truncate text-[11px]">{file.name}</span>
                      <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{formatFileSize(file.size)}</span>
                      <Button
                        className="h-4 w-4"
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
              ) : null}
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between border-t border-border px-3 py-1.5">
            <span className="font-mono text-[10px] text-muted-foreground">{readySources} source{readySources === 1 ? "" : "s"} ready</span>
            <Button className="h-7 px-3 text-xs" disabled={!hasInputs} size="sm" type="submit">
              Process inputs
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
