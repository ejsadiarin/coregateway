# Deleting a user waits a week, then erases them from every service

Deleting a user used to remove only the gateway's row. Their boards, photos and money stayed with no owner, their reminders kept ringing and their recurring rules kept adding entries, with no screen that showed any of it (#279). The gateway owns who exists, so it now also sees to it that a deleted user is gone everywhere.

**Decision**

1. `DELETE /api/users/{id}` marks the user (`delete_after`, 7 days on) and ends their sessions. From then on sign-in, sessions and API keys are refused. `POST /api/users/{id}/keep` takes it back.
2. When the wait is over the gateway's eraser, which runs every 10 minutes in each gateway, notes that erasing has started (no way back) and asks coreban, corefinance and coredraw to delete everything of the user's: `DELETE /api/<service>/owner`. It repeats that for as long as one fails, and the Users page names the ones it waits for.
3. At least 5 minutes after the first pass that every service finished, it asks them all once more, for what background work was writing meanwhile, and deletes the user's API keys and row.

The call carries the user's own internal token with the scope `gateway:erase`, which only the gateway mints and no API key can hold. A service erases the token's user and takes no id, so a mistake can't name someone else. It is safe to repeat.

**An admin can't be deleted.** Their role has to be changed first, which also lets go of the page vault and the journal. A check on the `users` table refuses the mark on an admin, whatever the code does.

**Consequences**: a new service that holds users' data needs the same route and a line in the gateway's `eraser` (`docs/adding-a-service.md`). In each service a test compares its list of tables with the schema, so a new table can't be forgotten. During the week reminders still ring and rules still add entries: the user may be kept, and should have missed nothing. Files on disk (the journal, the vault folder) are never touched. Backups keep the data until they expire: database backups 30 days, the Feed's photos in restic until pruned.

**Considered options**: erasing at once (rejected: a slip of the hand would be final); foreign keys to the gateway's users (rejected: each service owns its schema and could be moved to a database of its own); an event queue (rejected: three calls and a retry need no broker); pausing reminders during the wait (rejected for now: it needs a mark in coreban too, for one week).
