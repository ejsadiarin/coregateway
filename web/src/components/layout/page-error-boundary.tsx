import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

// PageErrorBoundary catches a page that throws while it renders, so the app
// around it (the header and the bottom bar) stays, and says what broke in
// place of a blank screen. The shell keys it by route, so moving to another
// page starts over.
export class PageErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("This page stopped:", error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const detail = `${error.name}: ${error.message}\n${(error.stack ?? "").split("\n").slice(1, 6).join("\n")}`;
    return (
      <div role="alert" className="mx-auto grid max-w-xl gap-4 px-4 py-10 md:px-6">
        <h1 className="text-xl font-semibold tracking-tight">This page stopped</h1>
        <p className="text-sm text-muted-foreground">
          Something on it broke while it was drawn. Nothing was lost: the rest of Core still works. Reloading often clears
          it; if not, the line below says what went wrong.
        </p>
        <pre className="max-h-64 overflow-auto rounded-lg border border-border bg-muted/40 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap [overflow-wrap:anywhere]">
          {detail}
        </pre>
        <div className="flex flex-wrap gap-2">
          <Button className="min-h-11" onClick={() => window.location.reload()}>
            Reload
          </Button>
          <Button variant="outline" className="min-h-11" onClick={() => void navigator.clipboard?.writeText(detail)}>
            Copy the error
          </Button>
        </div>
      </div>
    );
  }
}

// PartErrorBoundary is for a part of the shell around the page (the header,
// the bars, the palette, the message pop-up): one that throws logs it and
// drops out, so the page and the rest of the shell keep working
// (coregateway#236).
export class PartErrorBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`${this.props.name} stopped:`, error, info.componentStack);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
