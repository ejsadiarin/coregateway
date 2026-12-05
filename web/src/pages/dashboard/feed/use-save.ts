import { useState } from "react";
import { download, type Attachment } from "@/lib/attachments";

// useSave downloads an attachment under its filename, saying while it
// does and when it couldn't (failed, the message to show).
export function useSave(failed = "Couldn't download this. Try again.") {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const save = (a: Attachment) => {
    setSaving(true);
    setError("");
    download(a)
      .catch(() => setError(failed))
      .finally(() => setSaving(false));
  };
  return { save, saving, error, clearError: () => setError("") };
}
