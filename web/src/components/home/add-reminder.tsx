import { useState } from "react";
import { BottomSheet, Field } from "@/components/budget/ledger/bottom-sheet";
import { useSheetClose } from "@/components/budget/ledger/use-sheet-close";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { addQuotes, linesOf } from "@/lib/quotes";

// AddReminder adds to the owner's own lines from Home; Settings → Home edits
// and removes them. Mount it only while it is open.
export function AddReminder({ onClose }: { onClose: () => void }) {
  const { showToast } = useToast();
  const sheet = useSheetClose(onClose);
  const [text, setText] = useState("");
  const count = linesOf(text).length;
  const add = () => {
    if (count === 0) return;
    if (!addQuotes(text)) return showToast("Couldn't save it: this browser is blocking storage.", "error");
    showToast(count === 1 ? "Added. Its day will come round." : `Added ${count} lines. Their days will come round.`, "success");
    sheet.close();
  };
  return (
    <BottomSheet
      open={sheet.open}
      onOpenChange={(open) => !open && onClose()}
      title="Add a reminder line"
      header={<h2 className="text-base font-semibold">Core reminds you</h2>}
      footer={
        <Button className="min-h-11 w-full" disabled={count === 0} onClick={add}>
          {count > 1 ? `Add ${count} lines` : "Add line"}
        </Button>
      }
    >
      <Field label="What should Core remind you of?" htmlFor="new-reminder">
        <Textarea
          id="new-reminder"
          autoFocus
          aria-describedby="new-reminder-hint"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) add();
          }}
          rows={3}
          className="text-base leading-relaxed"
        />
        <p id="new-reminder-hint" className="text-sm text-muted-foreground">
          One a line. Edit or remove them in Settings → Home. Kept on this device only.
        </p>
      </Field>
    </BottomSheet>
  );
}
