import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/components/ui/toast';
import { feedKey, noteKey } from '@/lib/feed';
import { newId } from '@/lib/new-id';
import { lackOf, linkIn, needsPaste, saveLink, Unreadable } from '@/lib/save-link';

// SaveLinkDialog saves a post or article as a page (coregateway#287). For a
// site coreban can't read it asks for the text, and keeps the title and link
// around it.
export function SaveLinkDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Save a link</DialogTitle>
          <DialogDescription>
            Makes a page of a post or article, with a copy of its images and X's videos. Works with X, YouTube and most articles.
          </DialogDescription>
        </DialogHeader>
        <SaveLinkForm onSaved={onClose} />
      </DialogContent>
    </Dialog>
  );
}

function SaveLinkForm({ onSaved }: { onSaved: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { showToast } = useToast();
  // One id for as long as this is open, so trying again makes one page.
  const [id] = useState(newId);
  const [typed, setTyped] = useState('');
  const [text, setText] = useState('');
  const [wrong, setWrong] = useState(false);
  const link = linkIn(typed);
  const save = useMutation({
    mutationFn: (url: string) => saveLink({ id, url, text }),
    onSuccess: (saved) => {
      queryClient.setQueryData(noteKey(saved.note.id), saved.note);
      void queryClient.invalidateQueries({ queryKey: feedKey });
      const lack = lackOf(saved);
      if (lack) showToast(lack, 'info');
      onSaved();
      navigate(`/dashboard/feed/pages/${saved.note.id}`, { state: { back: 'Pages' } });
    }
  });
  const reddit = link !== null && needsPaste(link);
  const unreadable = save.error instanceof Unreadable && save.variables === link ? save.error.message : null;
  const paste = reddit || unreadable !== null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (save.isPending) return;
    setWrong(!link);
    if (link) save.mutate(link);
  };

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <div className="grid gap-2">
        <Label htmlFor="save-link-url">Link</Label>
        <Input
          id="save-link-url"
          type="url"
          inputMode="url"
          autoComplete="off"
          autoFocus
          placeholder="https://"
          className="min-h-11"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setWrong(false);
          }}
          aria-invalid={wrong || undefined}
          aria-describedby={wrong ? 'save-link-wrong' : undefined}
        />
        {wrong && (
          <p id="save-link-wrong" role="alert" className="text-sm text-destructive">
            Paste a full web link, such as https://example.com/post.
          </p>
        )}
      </div>
      {paste && (
        <div className="grid gap-2">
          <p role="status" className="text-sm text-muted-foreground">
            {reddit
              ? "Reddit only gives Core a post's title. Paste the post's text too, or leave it empty to save the title and link."
              : `Core couldn't read it: ${unreadable}. Paste the text to save it with the link.`}
          </p>
          <Label htmlFor="save-link-text">Text</Label>
          <Textarea id="save-link-text" rows={7} className="max-h-[40dvh]" value={text} onChange={(e) => setText(e.target.value)} />
        </div>
      )}
      {save.isError && !unreadable && !(save.error instanceof Unreadable) && (
        <p role="alert" className="text-sm text-destructive">
          {save.error.message}
        </p>
      )}
      <Button type="submit" className="min-h-11" disabled={save.isPending || (!!unreadable && !reddit && !text.trim())}>
        {save.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
        {save.isPending ? 'Saving it…' : 'Save as a page'}
      </Button>
      {save.isPending && (
        <p role="status" className="text-center text-sm text-muted-foreground">
          A video can take up to a minute.
        </p>
      )}
    </form>
  );
}
