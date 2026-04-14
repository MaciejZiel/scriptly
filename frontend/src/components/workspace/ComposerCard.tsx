import { FormEvent } from "react";
import { ArrowRight, Plus } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type ComposerCardProps = {
  urlInputs: string[];
  onChangeUrl: (index: number, value: string) => void;
  onAddField: () => void;
  onSubmit: (event: FormEvent) => void;
};

export function ComposerCard({ urlInputs, onAddField, onChangeUrl, onSubmit }: ComposerCardProps) {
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
                Turn a video transcript into something you can actually work with.
              </h2>
              <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground">
                Fetch multiple videos, reopen them from history, annotate the text, translate it, summarize it and push it out to the tools you already use.
              </p>
              <div className="mt-8 flex flex-wrap gap-2">
                <Badge variant="outline">YouTube metadata + transcript</Badge>
                <Badge variant="outline">Notes + labels</Badge>
                <Badge variant="outline">Export-ready</Badge>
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

              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="submit">
                  Fetch transcripts
                  <ArrowRight size={16} />
                </Button>
                <Button onClick={onAddField} type="button" variant="outline">
                  <Plus size={16} />
                  Add field
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Shortcut: press Ctrl+Enter while focused in the composer.</p>
            </form>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
