import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";

type BackendDownProps = {
  apiUrl: string;
  retrying: boolean;
  onRetry: () => void;
};

function portOf(apiUrl: string) {
  try {
    const url = new URL(apiUrl);
    return url.port || (url.protocol === "https:" ? "443" : "80");
  } catch {
    return "8000";
  }
}

export function BackendDown({ apiUrl, retrying, onRetry }: BackendDownProps) {
  return (
    <div className="max-w-reader px-4 pb-16 pt-8 md:px-10 md:pt-12" role="alert">
      <h1 className="condensed text-[1.9rem] font-bold leading-[1.06] md:text-doc">Scriptly can't reach its backend</h1>
      <p className="mt-3 max-w-[60ch] text-read text-muted-foreground">
        Nothing answered at <span className="num text-[0.9em] text-foreground">{apiUrl}</span>. Your library is safe; it
        lives in the backend's SQLite file. Start the backend and try again:
      </p>
      <pre className="num mt-5 max-w-[60ch] overflow-x-auto rounded bg-muted px-4 py-3 text-[0.8125rem] leading-6">
        cd backend{"\n"}uvicorn main:app --port {portOf(apiUrl)}
      </pre>
      <p className="mt-2 text-sm text-muted-foreground">On Windows, start.bat starts both parts.</p>
      <Button className="mt-6" disabled={retrying} onClick={onRetry} variant="outline">
        <RefreshCw aria-hidden size={16} />
        {retrying ? "Trying…" : "Try again"}
      </Button>
    </div>
  );
}
