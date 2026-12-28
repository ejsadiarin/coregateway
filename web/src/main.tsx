import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { AuthProvider } from "@/contexts/auth-context";
import { ToastProvider } from "@/components/ui/toast";
import { watchReach } from "@/hooks/use-reach";
import { fetchPage, fetchPagesLater } from "@/lib/lazy-page";
import App from "./App";
import { PageErrorBoundary } from "@/components/layout/page-error-boundary";
import "./app.css";

if (import.meta.env.PROD && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}

// Ask the browser not to clear the device's data when space runs low: the
// last-seen data and the Outbox's queued writes live there. Chrome decides
// on its own, silently; Firefox may ask once. Refused, nothing changes.
if (import.meta.env.PROD && navigator.storage?.persist) {
  navigator.storage
    .persisted()
    .then((kept) => kept || navigator.storage.persist())
    .catch(() => {});
}

// Before the first read, so the header can say when CORE stops answering.
watchReach();

// The page being opened is fetched now, beside the session check rather than
// after it; the others once this one is up.
fetchPage(window.location.pathname);
fetchPagesLater();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          {/* The last resort: a page's own boundary in the shell catches first. */}
          <PageErrorBoundary>
            <App />
          </PageErrorBoundary>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
);
