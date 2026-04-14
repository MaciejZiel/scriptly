import type { ApiError } from "@/types";

export function ErrorDisplay({ error }: { error: ApiError | null }) {
  if (!error) {
    return null;
  }

  return (
    <div className="rounded-3xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-100">
      <p className="font-semibold">{error.error_type}</p>
      <p className="mt-1 text-red-50">{error.message}</p>
      {error.details ? <p className="mt-2 text-xs text-red-100/80">{error.details}</p> : null}
    </div>
  );
}
