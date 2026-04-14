import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { useSettings } from "@/hooks/useSettings";

type SettingDrafts = {
  huggingface_api_key: string;
  notion_api_key: string;
};

function connectionLabel(value: string) {
  return value ? "Connected" : "Not connected";
}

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
    <div className="app-shell min-h-screen px-5 py-6 sm:px-6">
      <div className="mx-auto max-w-[1120px] space-y-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="section-label">Settings</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight">Workspace settings</h1>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
              Manage service connections, product preferences, and guided tour behavior without leaving the app.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <Button asChild size="sm" variant="outline">
              <Link to="/">Back to workspace</Link>
            </Button>
          </div>
        </div>

        <ErrorDisplay error={error} />

        <Card className="surface-panel">
          <CardContent className="grid gap-3 p-4 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-background/60 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.04em] text-muted-foreground">Hugging Face</p>
              <p className="mt-2 text-sm font-medium tracking-tight">{connectionLabel(settings.huggingface_api_key)}</p>
            </div>
            <div className="rounded-lg border border-border bg-background/60 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.04em] text-muted-foreground">Notion</p>
              <p className="mt-2 text-sm font-medium tracking-tight">{connectionLabel(settings.notion_api_key)}</p>
            </div>
            <div className="rounded-lg border border-border bg-background/60 px-4 py-4">
              <p className="text-xs font-medium uppercase tracking-[0.04em] text-muted-foreground">Google Docs</p>
              <p className="mt-2 text-sm font-medium tracking-tight">{connectionLabel(settings.google_refresh_token)}</p>
            </div>
          </CardContent>
        </Card>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="surface-panel">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold tracking-tight">Hugging Face</CardTitle>
                  <CardDescription className="mt-1 leading-6">
                    Add an API key to enable transcript summaries for English transcripts.
                  </CardDescription>
                </div>
                <Badge variant={settings.huggingface_api_key ? "default" : "outline"}>{connectionLabel(settings.huggingface_api_key)}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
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

          <Card className="surface-panel">
            <CardHeader className="pb-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-semibold tracking-tight">Notion</CardTitle>
                  <CardDescription className="mt-1 leading-6">
                    Use a Notion integration token to create pages directly from transcript exports.
                  </CardDescription>
                </div>
                <Badge variant={settings.notion_api_key ? "default" : "outline"}>{connectionLabel(settings.notion_api_key)}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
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

          <Card className="surface-panel">
            <CardHeader className="pb-4">
              <CardTitle className="text-base font-semibold tracking-tight">Google Docs</CardTitle>
              <CardDescription className="mt-1 leading-6">
                Google Docs export uses the OAuth client configured in <code>backend/.env</code>. After the first auth flow only the refresh token is kept.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-border bg-background/60 px-4 py-4">
                <p className="text-sm font-medium tracking-tight">{settings.google_refresh_token ? "Connected and reusable" : "Not connected yet"}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">Run the first Google Docs export after configuring the OAuth credentials locally.</p>
              </div>
              <Separator />
              <p className="text-xs leading-5 text-muted-foreground">No key is entered here because the client credentials are managed through local environment variables.</p>
            </CardContent>
          </Card>

          <Card className="surface-panel">
            <CardHeader className="pb-4">
              <CardTitle className="text-base font-semibold tracking-tight">Guided tour</CardTitle>
              <CardDescription className="mt-1 leading-6">
                Show the anchored onboarding steps again the next time the workspace opens.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-border bg-background/60 px-4 py-4">
                <p className="text-sm font-medium tracking-tight">{settings.onboarding_shown === "false" ? "Tour will open on next visit" : "Tour is currently dismissed"}</p>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">The tour points to the actual sidebar, input area, and transcript workspace.</p>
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
