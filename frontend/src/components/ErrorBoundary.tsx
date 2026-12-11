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
          <h1 className="condensed text-[1.9rem] font-bold leading-[1.06]">Something in the page broke</h1>
          <p className="mt-3 text-read text-muted-foreground">
            Your transcripts are fine; they are stored by the backend. Reload to start the page again. The error is also
            in the browser console.
          </p>
          {this.state.error.message ? (
            <pre className="num mt-4 overflow-x-auto whitespace-pre-wrap rounded bg-muted px-4 py-3 text-[0.8125rem] text-muted-foreground">
              {this.state.error.message}
            </pre>
          ) : null}
          <div className="mt-6 flex gap-2">
            <Button onClick={this.handleReload}>
              <RefreshCcw aria-hidden size={16} />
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
