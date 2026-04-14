import { useEffect, useState } from "react";
import { Settings2 } from "lucide-react";
import { Link } from "react-router-dom";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSettings } from "@/hooks/useSettings";
import { cn } from "@/lib/utils";

type SettingDrafts = {
  gemini_api_key: string;
  huggingface_api_key: string;
};

export function SettingsPage() {
  const { settings, loading, error, savingKey, saveSetting } = useSettings();
  const [drafts, setDrafts] = useState<SettingDrafts>({
    gemini_api_key: "",
    huggingface_api_key: "",
  });

  useEffect(() => {
    setDrafts({
      gemini_api_key: "",
      huggingface_api_key: "",
    });
  }, [settings.gemini_api_key, settings.huggingface_api_key]);

  return (
    <div className="min-h-screen overflow-y-auto bg-background text-foreground">
      <div className="mx-auto max-w-4xl space-y-10 px-6 py-10">
        <div className="flex flex-col gap-4 border-b border-border/70 pb-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <h1 className="text-xl font-bold tracking-tight text-foreground">System Settings</h1>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-foreground/60">
              Service Integrations and Environment Configuration
            </p>
          </div>

          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Button asChild size="sm" className="h-8 px-3 text-[11px] font-bold uppercase tracking-widest" variant="outline">
              <Link to="/">Back to Workspace</Link>
            </Button>
          </div>
        </div>

        {error ? <div className="mb-6"><ErrorDisplay error={error} /></div> : null}

        <div className="grid gap-10 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-4">
            <p className="px-1 text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">System Health</p>
            <div className="space-y-1">
              {[
                { label: "Gemini", status: settings.gemini_api_key },
                { label: "Hugging Face", status: settings.huggingface_api_key },
                { label: "Google Cloud", status: settings.google_refresh_token },
              ].map((item) => (
                <div key={item.label} className="flex items-center justify-between rounded border border-border/60 bg-card/50 p-3">
                  <span className="text-[11px] font-bold text-foreground">{item.label}</span>
                  <div className="flex items-center gap-2">
                    <div className={cn("h-1.5 w-1.5 rounded-full", item.status ? "bg-emerald-500" : "bg-muted-foreground/20")} />
                    <span className="text-[9px] font-bold uppercase tracking-tighter text-foreground/55">
                      {item.status ? "Linked" : "Offline"}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-8 lg:col-span-8">
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">AI Analysis Credentials</p>
                  <Badge variant="outline" className="h-4 border-border/60 text-[8px] text-foreground/55">
                    {settings.summary_provider === "huggingface" ? "Hugging Face" : "Gemini"}
                  </Badge>
                </div>
                <div className="space-y-4 rounded border border-border/60 bg-card/50 p-4">
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">Summary Provider</p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        className="h-8 px-3 text-[10px] font-bold uppercase tracking-wide"
                        onClick={() => void saveSetting("summary_provider", "gemini")}
                        type="button"
                        variant={settings.summary_provider === "gemini" ? "default" : "outline"}
                      >
                        Gemini
                      </Button>
                      <Button
                        className="h-8 px-3 text-[10px] font-bold uppercase tracking-wide"
                        onClick={() => void saveSetting("summary_provider", "huggingface")}
                        type="button"
                        variant={settings.summary_provider === "huggingface" ? "default" : "outline"}
                      >
                        Hugging Face
                      </Button>
                    </div>
                    <p className="text-[11px] leading-relaxed text-foreground/70">
                      Gemini is the recommended default for summaries. Hugging Face stays available as an alternative provider.
                    </p>
                  </div>

                  <div className="space-y-2 border-t border-border/60 pt-4">
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">Gemini API Key</p>
                    <p className="text-[11px] leading-relaxed text-foreground/70">
                      Add a Google AI Studio key to use Gemini summaries.
                    </p>
                    <div className="flex gap-2">
                      <Input
                        className="h-8 border-border/50 bg-background font-mono text-[11px]"
                        onChange={(event) => setDrafts((current) => ({ ...current, gemini_api_key: event.target.value }))}
                        placeholder={settings.gemini_api_key ? `${settings.gemini_api_key} (saved)` : "AIza..."}
                        value={drafts.gemini_api_key}
                      />
                      <Button
                        className="h-8 px-4 text-[10px] font-bold uppercase"
                        disabled={loading || savingKey === "gemini_api_key"}
                        onClick={() => void saveSetting("gemini_api_key", drafts.gemini_api_key)}
                        type="button"
                      >
                        {savingKey === "gemini_api_key" ? "Saving..." : "Update"}
                      </Button>
                      <Button
                        className="h-8 px-4 text-[10px] font-bold uppercase"
                        disabled={loading || savingKey === "gemini_api_key" || !settings.gemini_api_key}
                        onClick={() => void saveSetting("gemini_api_key", "")}
                        type="button"
                        variant="outline"
                      >
                        Clear
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-border/60 pt-4">
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">Hugging Face API Key</p>
                    <p className="text-[11px] leading-relaxed text-foreground/70">
                      Add a Hugging Face Inference Providers token if you want to use the Hugging Face summary route instead.
                    </p>
                    <div className="flex gap-2">
                      <Input
                        className="h-8 border-border/50 bg-background font-mono text-[11px]"
                        onChange={(event) => setDrafts((current) => ({ ...current, huggingface_api_key: event.target.value }))}
                        placeholder={settings.huggingface_api_key ? `${settings.huggingface_api_key} (saved)` : "hf_..."}
                        value={drafts.huggingface_api_key}
                      />
                      <Button
                        className="h-8 px-4 text-[10px] font-bold uppercase"
                        disabled={loading || savingKey === "huggingface_api_key"}
                        onClick={() => void saveSetting("huggingface_api_key", drafts.huggingface_api_key)}
                        type="button"
                      >
                        {savingKey === "huggingface_api_key" ? "Saving..." : "Update"}
                      </Button>
                      <Button
                        className="h-8 px-4 text-[10px] font-bold uppercase"
                        disabled={loading || savingKey === "huggingface_api_key" || !settings.huggingface_api_key}
                        onClick={() => void saveSetting("huggingface_api_key", "")}
                        type="button"
                        variant="outline"
                      >
                        Clear
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">Document Architecture</p>
                <div className="rounded border border-dashed border-border/70 bg-card/40 p-4">
                  <p className="mb-1 text-[11px] font-bold uppercase tracking-tighter text-foreground">Google Docs Export Protocol</p>
                  <p className="text-[11px] leading-relaxed text-foreground/65">
                    Managed via local environment OAuth credentials. Authorization starts during the first export sequence.
                  </p>
                </div>
              </div>

              <div className="space-y-4 border-t pt-6">
                <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">System Diagnostics</p>
                <div className="flex items-center justify-between rounded border border-destructive/20 bg-destructive/5 p-4">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-bold text-foreground">Guided Tour Simulation</p>
                    <p className="text-[10px] leading-relaxed text-foreground/65">
                      Reset onboarding flags to trigger the interface walkthrough on next session.
                    </p>
                  </div>
                  <Button
                    className="h-7 px-3 text-[9px] font-bold uppercase tracking-widest"
                    disabled={savingKey === "onboarding_shown"}
                    onClick={() => void saveSetting("onboarding_shown", "false")}
                    variant="outline"
                  >
                    Reset Flags
                  </Button>
                </div>
              </div>

              <div className="rounded border border-border/60 bg-card/40 p-4 text-[11px] text-foreground/75">
                <div className="mb-2 flex items-center gap-2 text-foreground">
                  <Settings2 size={14} />
                  <span className="text-[10px] font-bold uppercase tracking-widest">Current Scope</span>
                </div>
                Scriptly keeps transcripts local and exposes Google Docs as the only optional cloud export.
              </div>
              <div className="rounded border border-border/60 bg-card/40 p-4 text-[11px] text-foreground/75">
                Default summary providers: `gemini-2.5-flash-lite` for Gemini and `facebook/bart-large-cnn` for Hugging Face.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
