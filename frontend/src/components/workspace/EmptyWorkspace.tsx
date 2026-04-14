import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

export function EmptyWorkspace() {
  return (
    <Card className="surface-panel overflow-hidden border-white/10">
      <CardContent className="relative flex min-h-[520px] items-center justify-center p-8 text-center">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(245,158,11,0.12),transparent_35%)]" />
        <div className="relative max-w-2xl">
          <Badge variant="secondary">Workspace</Badge>
          <h2 className="display-title mt-6 text-5xl leading-none">Your reading surface is waiting.</h2>
          <p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-muted-foreground">
            Fetch a video to open the full canvas with transcript search, notes, translation, summary and export controls in one place.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
