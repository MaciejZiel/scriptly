import { ChangeEvent, FormEvent } from "react";
import { ArrowRight, FileAudio2, Film, Plus, Upload } from "lucide-react";

import { Badge } from "@/components/ui/badge";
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

export function ComposerCard({
  urlInputs,
  selectedFiles,
  onAddField,
  onChangeUrl,
  onFilesSelected,
  onRemoveFile,
  onSubmit,
}: ComposerCardProps) {
  const hasInputs = urlInputs.some((url) => url.trim().length > 0) || selectedFiles.length > 0;

  return (
    <Card className="surface-panel overflow-hidden border-white/10">
      <CardContent className="p-0">
        <div className="grid gap-0 lg:grid-cols-[1.15fr_0.85fr]">
          <div className="relative overflow-hidden px-7 py-8 sm:px-8">
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,var(--hero-glow),transparent_50%)]" />
            <div className="relative">
              <Badge className="mb-4" variant="secondary">
                Local-first workflow
              </Badge>
              <h2 className="display-title max-w-2xl text-4xl leading-[0.95] sm:text-5xl">
                Turn a YouTube link or local media file into something you can actually work with.
              </h2>
              <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground">
                Mix YouTube URLs with local uploads, reopen everything from history, annotate the text, translate it, summarize it and push it out to the tools you already use.
              </p>
              <div className="mt-8 flex flex-wrap gap-2">
                <Badge variant="outline">YouTube URLs</Badge>
                <Badge variant="outline">Local audio</Badge>
                <Badge variant="outline">Local video</Badge>
              </div>
            </div>
          </div>

          <div className="border-t border-white/10 px-6 py-6 lg:border-l lg:border-t-0">
            <form className="space-y-3" onSubmit={onSubmit}>
              {urlInputs.map((url, index) => (
                <Input
                  key={index}
                  onChange={(event) => onChangeUrl(index, event.target.value)}
                  placeholder="https://youtube.com/watch?v=..."
                  value={url}
                />
              ))}

              <label className="flex cursor-pointer items-center justify-between rounded-[1.4rem] border border-dashed border-white/15 bg-background/45 px-4 py-4 transition hover:border-primary/40 hover:bg-background/70">
                <div className="flex items-center gap-3">
                  <div className="rounded-full bg-primary/12 p-2 text-primary">
                    <Upload size={16} />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Add local media</p>
                    <p className="text-xs text-muted-foreground">Pick one or more .mp3 or .mp4 files</p>
                  </div>
                </div>
                <Badge variant="secondary">Upload</Badge>
                <input
                  accept=".mp3,.mp4,audio/mpeg,video/mp4"
                  className="hidden"
                  multiple
                  onChange={(event: ChangeEvent<HTMLInputElement>) => onFilesSelected(event.target.files)}
                  type="file"
                />
              </label>

              {selectedFiles.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {selectedFiles.map((file) => (
                    <button
                      className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-background/55 px-3 py-2 text-xs transition hover:bg-background/80"
                      key={fileSignature(file)}
                      onClick={() => onRemoveFile(fileSignature(file))}
                      type="button"
                    >
                      {file.type.startsWith("video") ? <Film size={14} /> : <FileAudio2 size={14} />}
                      <span>{file.name}</span>
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2 pt-1">
                <Button disabled={!hasInputs} type="submit">
                  Process inputs
                  <ArrowRight size={16} />
                </Button>
                <Button onClick={onAddField} type="button" variant="outline">
                  <Plus size={16} />
                  Add field
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">You can mix YouTube links with local files in the same session.</p>
            </form>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
