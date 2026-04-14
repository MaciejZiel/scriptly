import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

type DeleteHistoryDialogProps = {
  itemTitle: string;
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

export function DeleteHistoryDialog({
  itemTitle,
  open,
  onCancel,
  onConfirm,
}: DeleteHistoryDialogProps) {
  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-[110] flex items-center justify-center bg-background/75 px-4">
      <Card className="w-full max-w-md border-destructive/20 bg-background shadow-2xl">
        <CardHeader className="space-y-2">
          <CardTitle className="text-base">Delete transcript?</CardTitle>
          <CardDescription className="leading-6 text-muted-foreground">
            This will remove <span className="font-medium text-foreground">{itemTitle}</span> from your local history.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex justify-end gap-2">
          <Button onClick={onCancel} variant="outline">
            Cancel
          </Button>
          <Button onClick={onConfirm} variant="destructive">
            Delete
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
