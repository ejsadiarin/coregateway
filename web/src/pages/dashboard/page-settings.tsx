import { Textarea } from "@/components/ui/textarea";
import { SwitchRow } from "@/pages/dashboard/kanban/kanban-settings";
import { DEFAULT_VIMRC, setVimSettings, useVimSettings } from "@/lib/vim-settings";

// Settings → Pages (coregateway#168): Vim keys in a page's editor, and
// the mappings they start with, kept on this device.
export function PageSettings() {
  const { on, vimrc } = useVimSettings();
  return (
    <div className="space-y-6">
      <SwitchRow id="vim-keys" label="Vim keys" on={on} onToggle={() => setVimSettings({ on: !on })}>
        Edit pages with Vim motions: normal, insert and visual modes, operators, registers and search. Only on this
        device, so a phone keeps ordinary typing.
      </SwitchRow>
      <div className={on ? undefined : "opacity-60"}>
        <label htmlFor="vimrc" className="text-sm font-medium">
          Vim mappings
        </label>
        <p id="vimrc-hint" className="mt-1 max-w-[60ch] text-sm text-muted-foreground">
          One command a line, as in a .vimrc: <code className="font-mono">inoremap</code>,{" "}
          <code className="font-mono">nnoremap</code>, <code className="font-mono">map</code> and the like. A line
          starting with <code className="font-mono">&quot;</code> is a comment.
        </p>
        <Textarea
          id="vimrc"
          aria-describedby="vimrc-hint"
          value={vimrc}
          onChange={(e) => setVimSettings({ vimrc: e.target.value })}
          placeholder={DEFAULT_VIMRC}
          spellCheck={false}
          rows={4}
          className="mt-3 max-w-xl font-mono text-sm"
        />
      </div>
    </div>
  );
}
