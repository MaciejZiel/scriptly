import { AlertTriangle } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import type { ApiError } from "@/types";

export function ErrorDisplay({ error }: { error: ApiError | null }) {
  if (!error) {
    return null;
  }

  return (
    <Card className="border-destructive/30 bg-destructive/10 text-destructive-foreground">
      <CardContent className="flex gap-4 p-5">
        <div className="mt-0.5 rounded-full bg-destructive/20 p-2 text-destructive">
          <AlertTriangle size={18} />
        </div>
        <div className="space-y-1">
          <p className="text-sm font-semibold text-destructive">{error.error_type}</p>
          <p className="text-sm text-foreground">{error.message}</p>
          {error.details ? <p className="text-xs text-muted-foreground">{error.details}</p> : null}
        </div>
      </CardContent>
    </Card>
  );
}
