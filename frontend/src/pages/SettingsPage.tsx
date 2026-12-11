import { FormEvent, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";

import { ErrorNote } from "@/components/ErrorNote";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { useAccess } from "@/hooks/useAccess";
import { useSettings } from "@/hooks/useSettings";
import { type ThemePreference, useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const THEMES: { id: ThemePreference; label: string }[] = [
  { id: "system", label: "Match system" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
];

export function SettingsPage() {
  const access = useAccess();
  const { settings, loading, error, savingKey, saveSetting } = useSettings(access?.canWrite === true);
  const { preference, setPreference } = useTheme();
  const toast = useToast();
  const [draft, setDraft] = useState("");
  const [reveal, setReveal] = useState(false);

  const savedKey = settings.gemini_api_key;
  const saving = savingKey === "gemini_api_key";

  async function saveKey(event: FormEvent) {
    event.preventDefault();
    const value = draft.trim();
    if (!value) return;
    try {
      await saveSetting("gemini_api_key", value);
      setDraft("");
      toast.success("Gemini key saved");
    } catch {
      // useSettings keeps the error and the page shows it.
    }
  }

  async function removeKey() {
    try {
      await saveSetting("gemini_api_key", "", { allowClear: true });
      toast.success("Gemini key removed");
    } catch {
      // Shown by the ErrorNote below.
    }
  }

  // A read-only copy has nothing to set; its visitors go back to the library.
  if (access && !access.canWrite) return <Navigate replace to="/" />;

  return (
    <div className="h-full overflow-y-auto">
      <div className="max-w-2xl px-4 pb-16 pt-4 sm:px-10 sm:pt-6">
        <Link
          className="-ml-3 inline-flex h-10 items-center gap-2 rounded px-3 text-sm font-semibold text-muted-foreground transition-colors duration-150 hover:bg-secondary hover:text-foreground"
          to="/"
        >
          <ArrowLeft aria-hidden size={16} />
          Back to transcripts
        </Link>
        <h1 className="condensed mt-5 text-[1.9rem] font-bold leading-[1.06] sm:text-doc">Settings</h1>

        <ErrorNote className="mt-6" error={error} />

        <section aria-labelledby="gemini-heading" className="mt-10">
          <h2 className="condensed text-title font-bold" id="gemini-heading">
            Gemini API key
          </h2>
          <p className="mt-2 max-w-[60ch] text-ui text-muted-foreground">
            Summaries are written by Google Gemini (gemini-2.5-flash-lite) with your own key. You can create one for free
            in Google AI Studio. Without a key everything else still works.
          </p>

          <p className="mt-5 text-ui">
            {loading ? (
              "Checking…"
            ) : savedKey ? (
              <>
                A key is saved: <span className="num text-[0.8125rem]">{savedKey}</span>
              </>
            ) : (
              "No key saved."
            )}
          </p>

          <form className="mt-3 flex flex-wrap gap-2" onSubmit={saveKey}>
            <div className="relative min-w-[16rem] flex-1">
              <label className="sr-only" htmlFor="gemini-key">
                Gemini API key
              </label>
              <Input
                autoComplete="off"
                className="pr-11"
                id="gemini-key"
                onChange={(event) => setDraft(event.target.value)}
                placeholder={savedKey ? "Paste a new key to replace it" : "Paste your key"}
                spellCheck={false}
                type={reveal ? "text" : "password"}
                value={draft}
              />
              <button
                aria-label={reveal ? "Hide key" : "Show key"}
                className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded text-muted-foreground transition-colors duration-150 hover:text-foreground"
                onClick={() => setReveal((value) => !value)}
                type="button"
              >
                {reveal ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
            <Button disabled={saving || !draft.trim()} type="submit">
              {saving ? "Saving…" : "Save key"}
            </Button>
            {savedKey ? (
              <Button disabled={saving} onClick={() => void removeKey()} variant="ghost">
                Remove
              </Button>
            ) : null}
          </form>
          <p className="mt-3 max-w-[60ch] text-meta text-muted-foreground">
            The key is stored as plain text in Scriptly's local SQLite file and only sent to Google with summary
            requests. Anyone who can read that file can read the key.
          </p>
        </section>

        <section aria-labelledby="theme-heading" className="mt-12">
          <h2 className="condensed text-title font-bold" id="theme-heading">
            Appearance
          </h2>
          <p className="mt-2 max-w-[60ch] text-ui text-muted-foreground">Dark is the default. The moon and sun button at the top switches too.</p>
          <div aria-labelledby="theme-heading" className="mt-4 inline-flex rounded-[9px] bg-muted p-[3px]" role="radiogroup">
            {THEMES.map(({ id, label }) => (
              <button
                aria-checked={preference === id}
                className={cn(
                  "h-9 rounded-[7px] px-3.5 text-sm text-muted-foreground transition-colors duration-150 hover:text-foreground",
                  preference === id && "bg-background font-semibold text-foreground shadow-lift dark:bg-secondary",
                )}
                key={id}
                onClick={() => setPreference(id)}
                role="radio"
                type="button"
              >
                {label}
              </button>
            ))}
          </div>
        </section>

        <section aria-labelledby="data-heading" className="mt-12">
          <h2 className="condensed text-title font-bold" id="data-heading">
            Where your data is
          </h2>
          <p className="mt-2 max-w-[60ch] text-ui text-muted-foreground">
            Transcripts, notes, labels and summaries are kept in a SQLite file next to the backend (or in the app data
            folder in the desktop build). There is no account and no sync. Deleting a transcript removes it from that
            file.
          </p>
        </section>
      </div>
    </div>
  );
}
