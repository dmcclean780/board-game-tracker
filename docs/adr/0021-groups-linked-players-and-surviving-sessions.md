# 0021. Groups: Players linked to members, renamed in place, and Sessions that outlive their recorder

- Status: accepted
- Date: 2026-12-01

## Context and problem statement

Groups let Friends share Sessions. A Session's Players were typed-in names, and each Game keys its Result by those names ([ADR 0016](0016-session-results-jsonb-per-game-crates.md)). Once a Player can be a member, two questions follow: what a Session shows when that member changes their display name, and what happens to a Group's Sessions when the person who recorded them deletes their account.

## Considered options

- Names as recorded: link the Player, never rename. Simplest, but Sessions show stale names.
- Current names on read: keep stored data, swap linked names for current ones on every read, including Result keys and partner fields.
- Rewrite on rename: when a User renames, rewrite every Session they are linked in.

For account deletion: delete everything the User recorded (as before), or keep their Group Sessions with no recorder.

## Decision

- **Link by position.** `sessions.player_users[i]` is the User behind `players[i]`, `NULL` for a guest. Results stay keyed by name, so Game crates are unchanged.
- **Rewrite on rename,** in the same transaction as `PATCH /me`. `games-core` renames a Player generically from the Game's form (the `players` key and every `player`-type field), so new Games need no code. A clash with another Player's name adds " (2)", " (3)"...
- **Group Sessions outlive their recorder.** `sessions.owner_id` becomes nullable and a check keeps every Session visible to someone (a recorder or a Group). The purge renames the User "Deleted player" and unlinks them; triggers delete their Groups and their ungrouped Sessions, and a Group's deletion drops Sessions nobody recorded.

## Consequences

- Reads stay simple and fast; a rename costs one update per linked Session.
- A name in a Session can carry a suffix the User never typed.
- The cleanup for a deleted User is split: renaming needs the Game crates, so it runs in Rust inside the purge's transaction; the structural cleanup is in triggers, so any delete of a User row keeps the invariant.
