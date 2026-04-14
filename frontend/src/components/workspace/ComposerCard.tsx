import { ChangeEvent, FormEvent } from "react";
import { FileAudio2, Film, Link2, Plus, Upload, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type ComposerCardProps = {
  urlInputs: string[];
  selectedFiles: File[];
  onChangeUrl: (index: number, value: string) => void;
  onAddField: () => void;
  onRemoveField: (index: number) => void;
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
  onRemoveField,
  onFilesSelected,
  onRemoveFile,
  onSubmit,
}: ComposerCardProps) {
  const readySources = urlInputs.filter((url) => url.trim().length > 0).length + selectedFiles.length;
  const hasInputs = readySources > 0;

  return (
    <form className="flex flex-col" onSubmit={onSubmit}>
      <div className="grid lg:grid-cols-[1fr_280px] divide-x border-b border-border/50">
        {/* YouTube URLs */}
        <div className="p-3">
          <div className="flex items-center justify-between mb-2">
            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50">YouTube Sources</p>
            <Button 
              className="h-6 gap-1 px-2 text-[10px] font-medium" 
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
                  className="h-8 bg-muted/20 border-border/50 pl-3 pr-14 text-xs focus-visible:ring-1"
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

        {/* Local media */}
        <div className="p-3 bg-muted/5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/50 mb-2">Local Media</p>
          
          <label className="flex h-8 cursor-pointer items-center justify-center gap-2 rounded border border-dashed border-border/60 bg-background px-3 transition-colors hover:border-primary/40 hover:bg-muted/20">
            <Upload className="text-muted-foreground/60" size={12} />
            <span className="text-[11px] font-medium text-muted-foreground">Choose files...</span>
            <input
              accept=".mp3,.mp4,audio/mpeg,video/mp4"
              className="hidden"
              multiple
              onChange={(event: ChangeEvent<HTMLInputElement>) => onFilesSelected(event.target.files)}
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
                    className="h-4 w-4 text-muted-foreground/40 hover:text-destructive"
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

      {/* Action Bar */}
      <div className="flex items-center justify-between bg-muted/10 px-4 py-2">
        <div className="flex items-center gap-2">
          <div className={cn(
            "h-1.5 w-1.5 rounded-full",
            hasInputs ? "bg-emerald-500 shadow-sm" : "bg-muted"
          )} />
          <span className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground/40">
            {readySources} ready to process
          </span>
        </div>
        <Button 
          className="h-8 h-8 px-4 text-[11px] font-bold uppercase tracking-tight" 
          disabled={!hasInputs} 
          size="sm" 
          type="submit"
        >
          Process Inputs
        </Button>
      </div>
    </form>
  );
}
