import { useEffect, useState } from "react";
import { Eye, EyeOff, Settings2 } from "lucide-react";
import { Link } from "react-router-dom";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { ThemeToggle } from "@/components/ThemeToggle";
import { useToast } from "@/components/ui/toast";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useSettings } from "@/hooks/useSettings";
import { cn } from "@/lib/utils";

type SettingDrafts = {
  gemini_api_key: string;
};

export function SettingsPage() {
  const { settings, loading, error, savingKey, saveSetting } = useSettings();
  const toast = useToast();
  const [drafts, setDrafts] = useState<SettingDrafts>({
    gemini_api_key: "",
  });
  const [revealKey, setRevealKey] = useState(false);

  useEffect(() => {
    setDrafts({
      gemini_api_key: "",
    });
  }, [settings.gemini_api_key]);

  async function saveApiKey() {
    const value = drafts.gemini_api_key.trim();
    if (!value) {
      toast.error("Paste a Gemini key first or use Clear to remove it.");
      return;
    }
    if (!/^[A-Za-z0-9_\-]{20,}$/.test(value)) {
      // Heuristic — Gemini/AIza style keys are long & alphanumeric. Only warn, don't block.
      toast.info("Key format looks unusual — saving anyway.");
    }
    try {
      await saveSetting("gemini_api_key", value);
      toast.success("Gemini key saved");
    } catch {
      toast.error("Could not save key");
    }
  }

  async function clearApiKey() {
    if (!settings.gemini_api_key) return;
    try {
      await saveSetting("gemini_api_key", "", { allowClear: true });
      toast.success("Gemini key cleared");
    } catch {
      toast.error("Could not clear key");
    }
  }

  async function resetOnboarding() {
    try {
      await saveSetting("onboarding_shown", "false");
      toast.success("Onboarding reset — reload to see the tour");
    } catch {
      toast.error("Could not reset onboarding");
    }
  }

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
              {[{ label: "Gemini", status: settings.gemini_api_key }].map((item) => (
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

            <div className="rounded border border-border/60 bg-card/40 p-3 text-[11px] leading-relaxed text-foreground/70">
              <p className="mb-1 text-[9px] font-bold uppercase tracking-[0.15em] text-muted-foreground/70">Heads up</p>
              The Gemini key is stored in plain text in the local SQLite database. Keep the Scriptly data
              directory private — anyone with file access can read it.
            </div>
          </div>

          <div className="space-y-8 lg:col-span-8">
            <div className="space-y-6">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">AI Analysis Credentials</p>
                  <Badge variant="outline" className="h-4 border-border/60 text-[8px] text-foreground/55">Gemini</Badge>
                </div>
                <div className="space-y-4 rounded border border-border/60 bg-card/50 p-4">
                  <div className="space-y-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.15em] text-foreground/55">Gemini API Key</p>
                    <p className="text-[11px] leading-relaxed text-foreground/70">
                      Add a Google AI Studio key to enable Gemini summaries for English transcripts.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <div className="relative min-w-[220px] flex-1">
                        <Input
                          aria-label="Gemini API key"
                          autoComplete="off"
                          className="h-8 border-border/50 bg-background pr-9 font-mono text-[11px]"
                          onChange={(event) => setDrafts((current) => ({ ...current, gemini_api_key: event.target.value }))}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              void saveApiKey();
                            }
                          }}
                          placeholder={settings.gemini_api_key ? `${settings.gemini_api_key} (saved)` : "AIza..."}
                          type={revealKey ? "text" : "password"}
                          value={drafts.gemini_api_key}
                        />
                        <button
                          aria-label={revealKey ? "Hide API key" : "Show API key"}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground/50 transition-colors hover:text-foreground"
                          onClick={() => setRevealKey((current) => !current)}
                          type="button"
                        >
                          {revealKey ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                      </div>
                      <Button
                        className="h-8 px-4 text-[10px] font-bold uppercase"
                        disabled={loading || savingKey === "gemini_api_key"}
                        onClick={() => void saveApiKey()}
                        type="button"
                      >
                        {savingKey === "gemini_api_key" ? "Saving..." : "Update"}
                      </Button>
                      <Button
                        className="h-8 px-4 text-[10px] font-bold uppercase"
                        disabled={loading || savingKey === "gemini_api_key" || !settings.gemini_api_key}
                        onClick={() => void clearApiKey()}
                        type="button"
                        variant="outline"
                      >
                        Clear
                      </Button>
                    </div>
                  </div>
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
                    onClick={() => void resetOnboarding()}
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
                Scriptly keeps transcripts local with no cloud export integrations.
              </div>
              <div className="rounded border border-border/60 bg-card/40 p-4 text-[11px] text-foreground/75">
                Default summary model: `gemini-2.5-flash-lite`.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
