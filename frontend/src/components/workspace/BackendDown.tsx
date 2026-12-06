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
    <div className="mx-auto max-w-reader px-4 py-10 sm:px-8" role="alert">
      <h1 className="text-xl font-semibold">Scriptly can't reach its backend</h1>
      <p className="mt-2 max-w-prose text-base text-muted-foreground">
        Nothing answered at <span className="font-mono text-sm text-foreground">{apiUrl}</span>. Your library is safe;
        it lives in the backend's SQLite file. Start the backend and try again:
      </p>
      <pre className="mt-4 max-w-prose overflow-x-auto rounded bg-muted px-3 py-2.5 font-mono text-sm">
        cd backend{"\n"}uvicorn main:app --port {portOf(apiUrl)}
      </pre>
      <p className="mt-2 text-sm text-muted-foreground">On Windows, start.bat starts both parts.</p>
      <Button className="mt-5" disabled={retrying} onClick={onRetry} variant="outline">
        <RefreshCw aria-hidden className={retrying ? "animate-spin" : undefined} size={15} />
        Try again
      </Button>
    </div>
  );
}
