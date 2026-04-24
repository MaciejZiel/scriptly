import { Component, ErrorInfo, ReactNode } from "react";
import { AlertTriangle, RefreshCcw } from "lucide-react";

import { Button } from "@/components/ui/button";

type Props = {
  children: ReactNode;
};

type State = {
  error: Error | null;
};

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Left intentionally minimal — production would ship this to a log sink.
    console.error("Scriptly render error:", error, info);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleReset = () => {
    this.setState({ error: null });
  };

  render(): ReactNode {
    if (this.state.error) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-background p-6 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive ring-1 ring-destructive/25">
            <AlertTriangle size={22} />
          </div>

          <div className="max-w-md space-y-1.5">
            <h1 className="text-lg font-semibold tracking-tight">Something broke inside the UI.</h1>
            <p className="text-sm text-muted-foreground">
              The error has been logged to the console. Reload the app to start fresh, or dismiss this screen to try the
              previous action again.
            </p>
            {this.state.error.message ? (
              <p className="mt-3 rounded border border-border/50 bg-muted/20 px-3 py-2 text-left font-mono text-[11px] leading-relaxed text-muted-foreground">
                {this.state.error.message}
              </p>
            ) : null}
          </div>

          <div className="flex gap-2">
            <Button onClick={this.handleReset} size="sm" variant="outline">
              Dismiss
            </Button>
            <Button onClick={this.handleReload} size="sm">
              <RefreshCcw className="mr-1.5 size-3.5" />
              Reload
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
