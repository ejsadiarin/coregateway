# Runbook: the coreban page vault and its worker

The page vault keeps one admin's Feed pages as plain Markdown files on the
disk of the machine holding `~/vault` (`homelab` today, `sirius` after
[`homelab-k3s.md`](./homelab-k3s.md) section 3.2), both ways, so they open in Obsidian or any editor and
Syncthing carries them to other devices (coreban#60, coreban ADR-0009). The
`coreban-vault-worker` keeps it. This runbook covers how it works, when it
syncs, how it runs on compose today, and how to move it to k3s.

> **Rule for agents:** read and write only inside `~/vault/core`
> (`/home/ejs/vault/core`). The journal's folders (section 9) allow
> scripts that print totals only, never a file's name or content.
> Everything else under `~/vault` is Syncthing's or the owner's and is
> off-limits, including `.stfolder`, `.stignore` and `.stversions`. Never
> change Syncthing's setup. See `AGENTS.md`.

## 1. What runs where

| Piece | What it is |
|---|---|
| `~/vault/core` on the host | The vault folder: pages as `*.md`, attachments in `attachments/`, archived pages in `archive/`. Owned by `ejs` (1000:1000). Syncthing shares the whole `~/vault`, and was set up outside this repo. |
| `coreban-vault-worker` | coreban's image (`coreban-api`) run with the argument `vault`. Serves nothing, so it has no port and no Service. Reads `DATABASE_URL`, the `S3_*` settings, and `VAULT_DIR` (default `/vault`). |
| Postgres (coreban schema) | The source of truth for pages. The vault's bookkeeping is the `vault`, `vault_pages` and `vault_attachments` tables (migrations `00035_page_vault` and `00036_conflict_copies`, which adds `vault_pages.base` and `note_conflicts`). |
| Attachment bucket (S3/R2) | The source of truth for attachment files. The worker copies them into `attachments/` and uploads files that pages in the vault link. |
| `coreban-api` | Serves Settings → Vault (`GET`/`PUT /api/coreban/vault`: admins turn it on; anyone may turn their own off) and `POST /notes/{id}/attachments`. Its attachment cleaner also sweeps uploads the worker reserved but never attached. |
| `coregateway-api` | Before an admin is demoted or deleted, it turns their vault off, as them (`PUT /api/coreban/vault {"mirror":false}` with their internal token). If coreban can't be reached, the role change or deletion is refused with a 503, so the vault is never left with an account that isn't an admin. |

The worker is the only thing that touches the folder. The API never does.

## 2. When it syncs: every interval

| What | Interval | Where it's set |
|---|---|---|
| **Sync pass** (disk to Core, then Core to disk) | **every 5 s** | `vault.Worker.Every`, defaulted in `Run`. No environment variable. |
| Worker heartbeat (`vault.worker_seen_at`) | at most once a minute | `Pass` |
| Settings says "The vault worker isn't running" | after 3 min with no heartbeat | `workerGone` in `internal/vault/handler.go` |
| Settings → Vault refreshes its status | every 30 s while open | `refetchInterval` in `web/src/pages/dashboard/vault-settings.tsx` |
| The running worker checks it still holds the lock | every 5 s; a pass stops at once if not | `lockCheck` in `internal/vault/worker.go` |
| A second worker waiting for the lock retries | every 30 s | `Run` |
| Lost database connection: the worker takes the lock again | after 30 s | `Run` |
| Reserved but unattached uploads (an attach that failed) are swept | after 24 h; the sweep runs hourly | `attachment.UploadTTL`, `sweepEvery` (in `coreban-api`) |
| Syncthing carries a change to other devices | Syncthing's own timing: its file watcher waits about 10 s, and a full rescan runs hourly by default | Syncthing settings (not this repo) |

So an edit takes up to about 5 s to cross between Core and the folder, plus
Syncthing's own delay to reach another device. Polling is deliberate: it
works the same on a bind mount, a `hostPath`, or NFS (where file events
don't arrive).

### What a quiet pass costs

A pass over a vault where nothing changed:
- walks the folder's directory entries (a `stat` per file, no reads);
- runs about six small queries: who holds the vault, the vault's file and
  attachment records, each live page's id and change time (never its text),
  and one query for every page's attachments.

A page's text is read only when its file must be written, and a file is
read only when its size or time changed. Memory is a map of the files'
sizes, times and hashes. At a few hundred pages that is well under a
millisecond of database time per pass, about 100,000 tiny queries a day.
That's nothing for the compose Postgres. On a database billed by compute
time that never idles (Neon, which this repo used before), a 5 s poll would
keep it awake: raise `Every` there.

### Passes are idempotent, and only one worker runs

- A pass over an unchanged vault changes nothing.
- A pass cut short (crash, restart, lost lock) is finished by the next one:
  - a new file gets its `core_id` written **before** its page is created,
    so it never becomes two pages;
  - a renamed page's file is moved **before** it is rewritten, so the next
    pass finds it as moved;
  - an upload reserved but not attached is swept by `coreban-api` after
    24 h, and the file is uploaded again on the next pass.
- Two or three workers (compose and k3s both up, or `replicas: 3`): one
  holds a Postgres advisory lock and syncs. The others log "another worker
  keeps the vault; waiting" and try again every 30 s. If the first one dies,
  its lock goes with its connection, and another takes over within 30 s.
  The running one checks every 5 s that it still holds the lock, and stops
  mid-pass if it doesn't. Extra replicas add nothing but standby.
- The lock is a **session** lock, so the worker needs a direct connection
  to Postgres. Behind a transaction-mode pooler (PgBouncer, as on k3s) it
  would be taken on one server connection and checked on another. On k3s
  its `DATABASE_URL` is the `coreban-api` Secret's `DATABASE_DIRECT_URL`
  (section 6.2).
- The lock means one worker per **database**, not one that sees the right
  **folder**. A worker that takes over on an out-of-date copy of the folder
  (a Compose worker left running on `homelab`, whose copy is receive-only;
  a rollback onto the wrong node) is kept from doing harm (coreban#66):
  - a page's file that changed but is **older** than the file the worker
    last wrote or read there (`vault_pages.file_mtime`) is not applied. Its
    text becomes a conflict copy of the page, and Core's text is written
    back. Syncthing keeps a file's modification time, so an edit made on
    another device after the worker's write is newer and goes in as usual;
  - a page's file that is missing archives the page only if **this
    process** saw the file before. On its first pass a worker writes
    missing files again instead. The cost: a file deleted while no worker
    ran comes back once.

  That is a safety net, not a way to run two workers on two folders: stop
  the old worker before the new one starts (section 6.2 step 3).

## 3. What one pass does

**Disk to Core (inbound), first:**

| On disk | In Core |
|---|---|
| A file the vault knows changed (its hash differs from what the worker last wrote or read) | Edits its page's text, from the text the file was last in step with (`vault_pages.base`). If Core's text hasn't changed since, the file's text applies. If it has, the two merge line by line; where both changed the same lines, the newer edit (the file's modification time against Core's edit time) becomes the text, and the other is kept as a **conflict copy** page (section 3.3). The page's text is written back to the file. |
| A Syncthing conflict file of a page (`Title.sync-conflict-<date>-<device>.md`) | Becomes a conflict copy of the page named by its `core_id`, or a new page if there is none, and the Syncthing file is removed. One holding the page's own text, or nothing, is just removed. |
| A new `*.md` without `core_id` | Becomes a page. The worker writes `core_id` into its front matter. An empty file waits until it has text. |
| A file whose `core_id` the vault knows at another path | Moved or renamed: the page keeps the file at its new path. If the old path still exists too, the file is a copy and becomes a new page. |
| A file whose `core_id` is one of the owner's pages the vault didn't hold | Restored: the page is made a page again and un-archived. |
| A file whose `core_id` is another account's | Left alone, and reported as a problem. |
| A known file gone | Its page is **archived**, never deleted, and the vault stops keeping a file for it. Only once this worker process has seen the file: on a worker's first pass, a missing file is written again (section 2). |
| A known file changed, but older than the file the worker last wrote or read there | Not applied: kept as a conflict copy of the page, and the page's text written back (section 2). |
| A file moved into `archive/` | Its page is archived. Edits to it there wait. |
| A file moved out of `archive/` | Its page is restored, with any edits made while it was archived. |
| A new file dropped into `archive/` | Becomes an archived page. |
| A file deleted from `archive/` | The page stays archived in Core, and the vault stops keeping it. |
| More than half of the known files gone at once (and more than 3) | Nothing is archived. The files are written again and a problem is reported: an unmounted or wiped folder looks like this. |
| A link or embed in a page's text (`![](attachments/x.png)`, `![[x.png]]`) to a vault file Core doesn't hold yet | Uploaded to the bucket and attached to the page, under the file's name, within the upload limits (section 3.1). |

**Core to disk (outbound), second:**

| In Core | On disk |
|---|---|
| A live page whose file is missing, or whose `updated_at` moved since the last write | Written as `Title.md` (the title is the first line), with its attachments in `attachments/`. Attachments the text doesn't embed are linked in the footer below `<!-- core:attachments -->`, which Core rewrites itself. |
| A page's title changed in Core | The file is renamed in its folder. A rename made in the vault is kept until the title changes in Core. |
| A page archived | Its file moves to `archive/`, and its attachments stay. |
| A page restored | Its file moves back to the top of the vault. |
| A page deleted for good, or made a plain note | Its file and its attachments' files are removed, unless the file changed since Core last wrote it, which is reported instead. |
| An attachment's file deleted from the vault | Written again: an attachment leaves a page only with the page. |
| A file pasted, dropped or picked into a page on the web (coregateway#166) | Uploaded to the bucket by the web and attached, under the name the web gave it: an image or video after the page and the time (`Trip plan 20261210-101500.webp`), a document by its own name, numbered on a clash (`invoice 2.pdf`, from `GET /api/coreban/vault/free-name`, coreban#64). The text links it on its own line as `attachments/<name>`, so the worker writes it there and leaves the link in place, with nothing added to the footer. |

**Ignored:** hidden files and folders (`.obsidian`, `.trash`, `.stversions`,
the worker's own `.core-*.tmp`), names starting or ending with `~`, `*.tmp`,
Syncthing's `*.sync-conflict-*` copies of anything but a page's `.md`
file, symbolic links, and a top-level
`README.md` with no `core_id`.

### 3.1 Upload limits

Every device Syncthing shares the folder with can add files to it, and an
admin has no attachment quota. So the vault caps what it uploads:

| Limit | Value | What happens past it |
|---|---|---|
| Size of one file | the Feed's own: images 5 MB, videos and files 25 MB | Refused by the file's size before a byte is read, and reported. |
| Uploaded in one pass | 256 MB (`MaxUploadPerPass`) | The rest wait for the next pass, 5 s later. A burst trickles in instead of flooding the bucket. |
| The holder's attachments in all | 10 GB (`MaxVaultStorage`) | The vault stops uploading, and reports it. Attachments uploaded from the web aren't affected. |

Both limits are constants in `internal/vault/worker.go`.

### 3.2 Staying inside the folder

Every file operation goes through Go's `os.Root` on the vault folder. A
symbolic link in the vault, even one swapped in for `attachments/`, can't
lead the worker to read or write outside it: the operation fails with
"path escapes from parent", and the problem is reported.

**Writes** go to a hidden temporary file in the same folder, which is then
renamed over the target. Neither Obsidian nor Syncthing ever sees half a
file.

**Problems** don't stop a pass. The first five are stored in
`vault.last_error`, which Settings → Vault shows. A clean pass clears it.

### 3.3 Edits from both sides: merge, or a conflict copy

coreban ADR-0010. Every text edit can say what text it started from (its
base): the web's queue sends the text the device showed, and the worker
sends `vault_pages.base`, the text Core last wrote to the file or read
from it.

| Case | Result |
|---|---|
| The base is the page's text now | The edit applies, whatever its time. |
| Both sides changed since the base, on different lines | Both changes stay. The merged text is written back to the file. |
| Both changed the same lines, or lines next to each other | The newer edit becomes the text. The other becomes a conflict copy: a page titled `Title (conflict copy, 8 Dec 2026 10:00 UTC)`, written to the vault like any page. Settings → Vault lists the copies, and each page shows its copies. Archive a copy once it's dealt with. |
| No base (an older client) | The newer edit wins whole, as before. |

Conflict copies live in `note_conflicts` (migration `00036`). Nothing is
dropped silently any more, so the only way to lose an edit is to archive
or delete its copy.

## 4. The file format

```markdown
---
core_id: 3f0c…-…
created: 2026-12-08T09:00:00Z
tags: [travel]            # any key you add is kept
---

# Trip plan
Day one…
![[Pasted image 1.png]]

<!-- core:attachments -->
![](attachments/coreban-20261208-ab12cd34.webp)
```

- `core_id` links the file to its page. Remove it and the file becomes a
  new page. Copy a file and the copy becomes a new page.
- `created` is written for people to read. The worker never reads it back.
- Everything from `<!-- core:attachments -->` down is Core's own section.
  Edits there are not read back.

## 5. Today: compose

The service in `compose.yml`:

```yaml
coreban-vault-worker:
  build: {context: ./services/coreban, dockerfile: Dockerfile.coreban-api, target: api}
  command: ["./coreban-api", "vault"]
  user: "1000:1000"
  env_file: [./services/coreban/.env]
  environment: [GODEBUG=netdns=go, VAULT_DIR=/vault]
  volumes:
    - {type: bind, source: ~/vault/core, target: /vault, bind: {create_host_path: false}}
```

- It runs as the folder's owner, so files stay `ejs`'s and Syncthing,
  which runs as `ejs`, can write them.
- `create_host_path: false`: if the folder is missing, the container fails
  to start. It never gets an empty folder created for it.
- `make stack-up` rebuilds it with the rest of the stack.

Checks:

```sh
docker compose -f compose.yml logs --tail 20 coreban-vault-worker   # "vault: keeping the vault dir=/vault", no repeating errors
docker compose -f compose.yml exec -T coreban-vault-worker id       # uid=1000 gid=1000
```

## 6. Moving it to k3s

The template is [`deploy/coreban-vault-worker.yaml`](../../deploy/coreban-vault-worker.yaml).
The folder lives on one node's disk, so the worker is pinned there. In the
homelab cluster that node is `sirius`, which keeps `~/vault` on its own disk
with Syncthing on the host ([`homelab-k3s.md`](./homelab-k3s.md) section 3.2).
`homelab` keeps a receive-only copy, so the worker must never run there.

### 6.1 Before

- [ ] Migrations up to `00041_vault_file_mtime` are applied to the database the cluster
      uses (`make migrate-up` in `services/coreban`, run by the user). Without them the worker logs
      `relation "vault" does not exist` or `column "file_mtime" … does not exist` every 5 s.
- [ ] `coreban-api` already runs on k3s with its `coreban-api` Secret, which
      the worker reuses (`S3_*`, and `DATABASE_DIRECT_URL`, the direct
      connection: [`homelab-k3s.md`](./homelab-k3s.md) section 15.2). It
      needs no JWT settings.
- [ ] `sirius` holds `/home/ejs/vault/core`, Syncthing runs on its host,
      outside the cluster, and the folder shows **Up to Date** there.
- [ ] That node's folder is owned by uid:gid `1000:1000`
      (`stat -c '%u:%g' /home/ejs/vault/core`).

### 6.2 Apply

1. Copy the template to `core-infra` as
   `apps/coregateway/coreban-vault-worker.yaml`. Set:
   - `nodeSelector.kubernetes.io/hostname` to the node holding the folder;
   - `image` to the same `coreban-api` tag the API runs;
   - `hostPath.path` if the folder is not `/home/ejs/vault/core` on that node.
2. What the template already does, and why:
   - `hostPath` of `type: Directory`: the pod waits rather than create an
     empty folder.
   - `runAsUser`/`runAsGroup: 1000`: `fsGroup` doesn't re-own a `hostPath`.
   - `replicas: 1` and `strategy: Recreate`: two never write at once during
     a rollout.
   - `readOnlyRootFilesystem: true` works, because the worker writes only
     under `/vault`, temporary files included.
3. **Stop the compose worker before the cluster's starts.** This is a
   step, not advice:
   `docker compose -f compose.yml stop coreban-vault-worker`, then check
   `docker compose ps coreban-vault-worker` shows nothing running. Then
   remove its service from `compose.yml`, or leave the compose stack behind
   entirely.
   - Two workers can't both sync at once: the second waits on the Postgres
     advisory lock and logs "another worker keeps the vault; waiting".
   - But a compose worker left running takes over whenever the cluster's
     worker loses the lock (a restart, a network blip), and once
     `homelab`'s copy is receive-only it is the wrong folder. Since
     coreban#66 it no longer reverts pages from it, but each page it finds
     older becomes a conflict copy to clean up.
4. Commit and let Flux apply it.

### 6.3 Check

```sh
kubectl -n coregateway get pods -l app=coreban-vault-worker -o wide      # Running, on the vault's node
kubectl -n coregateway logs deploy/coreban-vault-worker --tail 20         # "vault: keeping the vault dir=/vault"
kubectl -n coregateway exec deploy/coreban-vault-worker -- id             # uid=1000 gid=1000
```

Then:

1. Settings → Vault shows the page count and no "isn't running" warning.
   That takes up to a minute, for the first heartbeat.
2. Edit a page in Core. Within about 5 s its file in `~/vault/core`
   changes.

### 6.4 Moving the folder to another node

The vault's records hold paths relative to the folder, not the node. Move
the folder **whole** before the worker starts on the new node:

1. Stop the worker.
2. Copy `~/vault/core` with its contents to the new node, owned by
   `1000:1000`, and set Syncthing up there.
3. Change `nodeSelector` (and `hostPath.path`), and start the worker.

Starting on an empty folder is safe only for a large vault: more than half
of the files missing at once is written back, not archived. With 3 pages or
fewer, an empty folder **archives them**. Restore them from Settings, or
from the Feed's Archived view.

### 6.5 Rolling back

Scale the Deployment to 0, and start the compose service again on the
node with the folder. Nothing in the vault depends on where the worker runs.

## 7. Turning it off, or handing it to another admin

- Settings → Vault, switch off. The worker stops syncing within one pass.
  The files stay on disk, and nothing is deleted.
- Switching it on again for the same account picks up where it left off:
  - files edited meanwhile apply by their times;
  - pages changed in Core meanwhile are written.
- Another admin can switch it on only once the first has switched it off.
  - The new holder starts from what is on disk.
  - Files carrying the previous holder's `core_id`s are left alone and
    reported.
  - Files without a `core_id` become the new holder's pages.

## 8. Troubleshooting

| Symptom | Cause, and what to do |
|---|---|
| Logs repeat `relation "vault" does not exist` | Migration `00035` isn't applied: `make migrate-up` (the user runs it). |
| Logs repeat `column "base" does not exist` or `relation "note_conflicts" does not exist` | Migration `00036` isn't applied: `make migrate-up`. |
| Pages titled `… (conflict copy, …)` appear | Two edits of a page clashed (section 3.3). Copy what you need into the page, then archive the copy. |
| Container or pod won't start, the mount is missing | The folder doesn't exist on that host or node. Create it (owned 1000:1000), or fix the path or node. |
| Settings: "The vault worker isn't running" | No heartbeat for 3 min. Check the worker is up and its logs. |
| Settings shows "…went missing from the vault at once; they were written again" | The folder looked wiped or unmounted. Check the mount. If you really meant to delete many pages, archive them in Core instead. |
| Settings shows "…changed since Core last wrote it, so it was kept" | A page was archived or deleted in Core while its file had unsynced edits. Bring the edits back by hand, or delete the file. |
| Settings shows "…names another account's page; left alone" | A file from the previous holder. Delete it, or remove its `core_id` to adopt it as a new page. |
| Settings shows "…links …, but attachments aren't set up" | The worker has no `S3_ENDPOINT`: pages sync, attachments don't. |
| Settings shows "…stops uploading once your attachments reach 10 GB" | The holder's attachments hit `MaxVaultStorage`. Delete attachments you don't need, or raise the constant. |
| Settings shows "…path escapes from parent" | Something in the vault is a symbolic link to outside it. Replace it with a real folder. |
| Demoting or deleting an admin answers 503 "couldn't release what this admin holds" | The gateway couldn't reach coreban to turn their vault off. Bring coreban up and try again. |
| A `permission denied` writing a file | Something in the folder isn't owned by 1000:1000 (for example, created by root). `chown -R 1000:1000 ~/vault/core`. |
| Obsidian shows `.core-*.tmp` files briefly, or Syncthing syncs them | Harmless. They are renamed within milliseconds. To keep Syncthing from ever seeing them, the owner can add `.core-*.tmp` to `~/vault/.stignore`. Agents don't edit that file. |

## 9. The journal: read in place, no worker

The journal (coregateway#177, coreban ADR-0011) is different from the page
vault: it is an admin's Obsidian journal, and nothing syncs it. The journal
service, `coreban-journal` (coreban#71), reads and writes its files directly,
on every request, and `coreban-api` forwards the journal's routes to it. The
same split runs on Compose and on k3s.

| What | Where |
|---|---|
| Entries (`YYYYMMDD Title.md`, Templater's `date`/`tags` front matter) | `~/vault/Personal/Journal`, bound to `/journal` in `coreban-journal` (`JOURNAL_DIR`, default `/journal`) |
| Attachments (`<entry>-<YYYYMMDDHHmmssSSS>.<ext>`) | `~/vault/assets`, bound to `/assets` (`JOURNAL_ASSETS_DIR`, default `/assets`) |
| Who holds it | the `journal` table (migration `00039_journal`): one admin, switched on in Settings → Journal |

- `coreban-journal` runs as `1000:1000`, so what it writes stays the
  owner's. On Compose both binds use `create_host_path: false`: a missing
  folder stops the container (and `coreban-api`, which waits for it)
  rather than getting an empty one.
- Without migration `00039`, the journal answers 503 "needs its database
  migration" and nothing else changes; `make migrate-up` (the user runs it)
  turns it on.
- Without the folders (a host without them), Settings says coreban can't
  see the folder.
- **The journal service holds the folders, not `coreban-api`**
  (coreban#71). `coreban-api journal`, the same image, serves only the
  journal's routes from the two folders, on port 6973 with no host port.
  `coreban-api` gets `JOURNAL_URL=http://coreban-journal:6973` and forwards
  the journal's requests there unchanged, token included; it mounts nothing.
  On k3s the folders are `hostPath` volumes, pinned to their node like the
  vault worker (section 6): `sirius`, and `coreban-api` runs on any node.
  Two journal replicas on `sirius` are safe: each write takes a database
  lock (coreban#65). If the journal service is down, the journal answers 503
  and the rest of Core works. `homelab-k3s.md` section 15.4 has the
  manifests; `compose.yml` the Compose equivalent, and `scripts/e2e-up.sh`
  runs the same split for the browser tests. Without `JOURNAL_URL`,
  `coreban-api` reads the folders itself (a single-process fallback).
- Writes go to a hidden `.core-journal-*.tmp` file renamed over the entry.
  An edit that clashes with one made in Obsidian on the same lines leaves
  the entry as it is and is saved beside it as
  `<entry> (conflict copy YYYYMMDD-HHmmss).md`.
- Deleting an entry in Core moves its file to `~/vault/Personal/Journal/.trash`
  (named with the time if one of that name is already there); move it
  back to restore it. Its attachments stay.
- Attachments are served only to the holder, from disk, never uploaded to
  the bucket. nginx allows 30 MB bodies on `/api/coreban/journal/`, and the
  gateway gives attachments longer read and write deadlines.
