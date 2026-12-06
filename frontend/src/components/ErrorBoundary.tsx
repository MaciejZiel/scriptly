import { Component, ErrorInfo, ReactNode } from "react";
import { RefreshCcw } from "lucide-react";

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
        <div className="mx-auto flex h-full max-w-lg flex-col justify-center px-6" role="alert">
          <h1 className="text-xl font-semibold">Something in the page broke</h1>
          <p className="mt-2 text-base text-muted-foreground">
            Your transcripts are fine; they are stored by the backend. Reload to start the page again. The error is also
            in the browser console.
          </p>
          {this.state.error.message ? (
            <pre className="mt-4 overflow-x-auto whitespace-pre-wrap rounded bg-muted px-3 py-2 font-mono text-sm text-muted-foreground">
              {this.state.error.message}
            </pre>
          ) : null}
          <div className="mt-5 flex gap-2">
            <Button onClick={this.handleReload}>
              <RefreshCcw aria-hidden size={15} />
              Reload
            </Button>
            <Button onClick={this.handleReset} variant="ghost">
              Try to continue
            </Button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
