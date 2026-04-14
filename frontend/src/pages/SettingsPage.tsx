import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound, Rocket, Sparkles, WandSparkles } from "lucide-react";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useSettings } from "@/hooks/useSettings";

type SettingDrafts = {
  huggingface_api_key: string;
  notion_api_key: string;
};

export function SettingsPage() {
  const { settings, loading, error, savingKey, saveSetting } = useSettings();
  const [drafts, setDrafts] = useState<SettingDrafts>({
    huggingface_api_key: "",
    notion_api_key: "",
  });

  useEffect(() => {
    setDrafts({
      huggingface_api_key: settings.huggingface_api_key,
      notion_api_key: settings.notion_api_key,
    });
  }, [settings]);

  return (
    <div className="min-h-screen px-4 py-4 sm:px-6">
      <div className="mx-auto max-w-6xl space-y-5">
        <Card className="surface-panel overflow-hidden border-white/10">
          <CardContent className="grid gap-0 p-0 lg:grid-cols-[1.1fr_0.9fr]">
            <div className="relative overflow-hidden px-7 py-8 sm:px-8">
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,var(--hero-glow),transparent_52%)]" />
              <div className="relative">
                <Badge variant="secondary">Configuration</Badge>
                <h1 className="display-title mt-5 text-5xl leading-none">Tune the workspace, not the clutter.</h1>
                <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground">
                  Hook in the services you actually want, keep the UI aligned with your theme and reopen the guided tour whenever you need a quick refresher.
                </p>
              </div>
            </div>

            <div className="border-t border-white/10 px-6 py-6 lg:border-l lg:border-t-0">
              <div className="flex flex-wrap gap-2">
                <ThemeToggle />
                <Button asChild size="sm" variant="outline">
                  <Link to="/">Back to workspace</Link>
                </Button>
              </div>
              <div className="mt-6 rounded-[1.5rem] border border-white/10 bg-background/50 p-4">
                <p className="text-sm font-semibold">Current state</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Badge variant={settings.huggingface_api_key ? "default" : "outline"}>Hugging Face</Badge>
                  <Badge variant={settings.notion_api_key ? "default" : "outline"}>Notion</Badge>
                  <Badge variant={settings.google_refresh_token ? "default" : "outline"}>Google Docs</Badge>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <ErrorDisplay error={error} />

        <div className="grid gap-5 lg:grid-cols-2">
          <Card className="surface-panel border-white/10">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Hugging Face</p>
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">
                    Add an API key to unlock transcript summaries. Summary stays limited to English transcripts in this version.
                  </p>
                </div>
                <Sparkles className="text-primary" size={18} />
              </div>
              <Input
                onChange={(event) => setDrafts((currentDrafts) => ({ ...currentDrafts, huggingface_api_key: event.target.value }))}
                placeholder="hf_..."
                value={drafts.huggingface_api_key}
              />
              <Button
                disabled={loading || savingKey === "huggingface_api_key"}
                onClick={() => void saveSetting("huggingface_api_key", drafts.huggingface_api_key)}
                type="button"
              >
                {savingKey === "huggingface_api_key" ? "Saving..." : "Save Hugging Face key"}
              </Button>
            </CardContent>
          </Card>

          <Card className="surface-panel border-white/10">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Notion</p>
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">
                    Use a Notion integration token to create a fresh page directly from the export rail.
                  </p>
                </div>
                <KeyRound className="text-primary" size={18} />
              </div>
              <Input
                onChange={(event) => setDrafts((currentDrafts) => ({ ...currentDrafts, notion_api_key: event.target.value }))}
                placeholder="secret_..."
                value={drafts.notion_api_key}
              />
              <Button
                disabled={loading || savingKey === "notion_api_key"}
                onClick={() => void saveSetting("notion_api_key", drafts.notion_api_key)}
                type="button"
              >
                {savingKey === "notion_api_key" ? "Saving..." : "Save Notion key"}
              </Button>
            </CardContent>
          </Card>

          <Card className="surface-panel border-white/10">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Google Docs</p>
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">
                    Export uses a Google Cloud OAuth client configured in <code>backend/.env</code>. After the first auth flow only the refresh token is kept.
                  </p>
                </div>
                <Rocket className="text-primary" size={18} />
              </div>
              <Separator />
              <div className="rounded-[1.5rem] border border-white/10 bg-background/50 p-4 text-sm text-muted-foreground">
                Status: {settings.google_refresh_token ? "Connected and reusable" : "Not connected yet"}
              </div>
            </CardContent>
          </Card>

          <Card className="surface-panel border-white/10">
            <CardContent className="space-y-4 p-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold">Guided tour</p>
                  <p className="mt-1 text-sm leading-7 text-muted-foreground">
                    Bring back the anchored onboarding coachmarks on the workspace the next time you open it.
                  </p>
                </div>
                <WandSparkles className="text-primary" size={18} />
              </div>
              <Button
                disabled={savingKey === "onboarding_shown"}
                onClick={() => void saveSetting("onboarding_shown", "false")}
                type="button"
                variant="outline"
              >
                {savingKey === "onboarding_shown" ? "Saving..." : "Show guided tour again"}
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
