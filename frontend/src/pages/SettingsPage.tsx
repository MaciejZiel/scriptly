import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { ErrorDisplay } from "@/components/ErrorDisplay";
import { ThemeToggle } from "@/components/ThemeToggle";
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
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-6 shadow-panel backdrop-blur">
          <div>
            <p className="text-xs uppercase tracking-[0.3em] text-amber-300">Configuration</p>
            <h1 className="mt-2 text-3xl font-semibold">Settings</h1>
          </div>
          <div className="flex flex-wrap gap-3">
            <ThemeToggle />
            <Link
              className="rounded-full border border-white/10 px-4 py-2 text-sm transition hover:bg-white/5"
              to="/"
            >
              Back to workspace
            </Link>
          </div>
        </div>

        <ErrorDisplay error={error} />

        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-6 shadow-panel backdrop-blur">
            <h2 className="text-xl font-semibold">Hugging Face</h2>
            <p className="mt-2 text-sm leading-7 text-[var(--muted)]">
              Add an API key to enable transcript summarization. Summary is currently available only for English transcripts.
            </p>
            <input
              className="mt-5 w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm outline-none placeholder:text-[var(--muted)]"
              onChange={(event) => setDrafts((currentDrafts) => ({ ...currentDrafts, huggingface_api_key: event.target.value }))}
              placeholder="hf_..."
              value={drafts.huggingface_api_key}
            />
            <button
              className="mt-4 rounded-full bg-amber-500 px-5 py-3 text-sm font-medium text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
              disabled={loading || savingKey === "huggingface_api_key"}
              onClick={() => void saveSetting("huggingface_api_key", drafts.huggingface_api_key)}
              type="button"
            >
              {savingKey === "huggingface_api_key" ? "Saving..." : "Save Hugging Face key"}
            </button>
          </section>

          <section className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-6 shadow-panel backdrop-blur">
            <h2 className="text-xl font-semibold">Notion</h2>
            <p className="mt-2 text-sm leading-7 text-[var(--muted)]">
              Add a Notion integration token to export transcripts into a new workspace page.
            </p>
            <input
              className="mt-5 w-full rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm outline-none placeholder:text-[var(--muted)]"
              onChange={(event) => setDrafts((currentDrafts) => ({ ...currentDrafts, notion_api_key: event.target.value }))}
              placeholder="secret_..."
              value={drafts.notion_api_key}
            />
            <button
              className="mt-4 rounded-full bg-amber-500 px-5 py-3 text-sm font-medium text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
              disabled={loading || savingKey === "notion_api_key"}
              onClick={() => void saveSetting("notion_api_key", drafts.notion_api_key)}
              type="button"
            >
              {savingKey === "notion_api_key" ? "Saving..." : "Save Notion key"}
            </button>
          </section>

          <section className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-6 shadow-panel backdrop-blur">
            <h2 className="text-xl font-semibold">Google Docs</h2>
            <p className="mt-2 text-sm leading-7 text-[var(--muted)]">
              Export uses a Google Cloud OAuth client configured in <code>backend/.env</code>. The backend stores only the refresh token and reuses it on later exports.
            </p>
            <div className="mt-5 rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-[var(--muted)]">
              Status: {settings.google_refresh_token ? "Connected" : "Not connected yet"}
            </div>
          </section>

          <section className="rounded-[1.75rem] border border-white/10 bg-[var(--panel)] p-6 shadow-panel backdrop-blur">
            <h2 className="text-xl font-semibold">Tutorial</h2>
            <p className="mt-2 text-sm leading-7 text-[var(--muted)]">
              Show the onboarding overlay again on the next visit to the workspace.
            </p>
            <button
              className="mt-4 rounded-full border border-white/10 px-5 py-3 text-sm transition hover:bg-white/5 disabled:opacity-50"
              disabled={savingKey === "onboarding_shown"}
              onClick={() => void saveSetting("onboarding_shown", "false")}
              type="button"
            >
              {savingKey === "onboarding_shown" ? "Saving..." : "Show tutorial again"}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
