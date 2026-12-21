# Groups

Status: implemented, web only. Decision: [ADR 0021](../adr/0021-groups-linked-players-and-surviving-sessions.md). Terms: Group, Group owner, Player, Session ([glossary](../../GLOSSARY.md)).

## Purpose

A User gathers Friends into a Group. Any member can record a Session for the Group, pick its Players from the members (or type a guest's name), and every current member sees the Group's Sessions.

## Behaviour

All routes need a valid bearer token ([AUTH-14](authentication.md)); otherwise `401`. A Group the caller is not in answers `404`, as if it did not exist.

- **GRP-1** `POST /groups` with `{ name }` creates a Group owned by the caller, with the caller as its only member, and returns `201` with `{ id, name, owner_id, members: [{ id, display_name }] }`.
  Tests: integration `a_group_is_made_of_the_owners_friends`, `group_names_are_checked`
- **GRP-2** A Group name is trimmed and must then be 1 to 50 characters; otherwise `422`. Names need not be unique, and a User can own and belong to any number of Groups.
  Tests: integration `group_names_are_checked`; unit `names_are_trimmed_and_counted_in_characters`
- **GRP-3** `GET /groups` returns the Groups the caller is in, A to Z by name, each with its members A to Z by display name; `GET /groups/{id}` returns one.
  Tests: integration `a_group_is_made_of_the_owners_friends`
- **GRP-4** `POST /groups/{id}/members` with `{ user_id }` adds one of the owner's Friends at once, with no acceptance step, and returns `201` with `{ id, display_name }`. Someone who is not the owner's Friend, or is already a member, gives `422` with a reason.
  Tests: integration `a_group_is_made_of_the_owners_friends`
- **GRP-5** Only the owner can add or remove members, rename (`PATCH /groups/{id}` with `{ name }`, `200` with the Group) or delete (`DELETE /groups/{id}`, `204`) the Group; any other member gets `403`.
  Tests: integration `only_the_owner_manages_a_group`
- **GRP-6** `DELETE /groups/{id}/members/{user_id}` returns `204`: the owner removes a member, or a member removes themselves (leaves). The owner cannot be removed or leave (`422`); their way out is deleting the Group.
  Tests: integration `only_the_owner_manages_a_group`, `a_member_can_leave_and_unfriending_does_not_remove_them`
- **GRP-7** Membership does not depend on friendship after it starts: a member who stops being the owner's Friend stays in the Group.
  Tests: integration `a_member_can_leave_and_unfriending_does_not_remove_them`
- **GRP-8** Any member can record a Session for the Group ([SES-2](sessions.md)); each Player is then either a member, linked by `player_users`, or a typed-in name. Linked members must be distinct members of that Group; a Session in no Group can link only its recorder ([SES-38](sessions.md)); otherwise `422`.
  Tests: integration `group_sessions_are_checked`, `without_a_group_the_recorder_can_link_only_themself`; unit `a_groups_links_are_distinct_members_in_it`, `without_a_group_only_the_recorder_can_be_linked`
- **GRP-9** Every current member sees all of the Group's Sessions, including those recorded before they joined. A User who leaves or is removed stops seeing the Group's Sessions, except the ones they recorded.
  Tests: integration `members_see_every_session_of_their_group`
- **GRP-10** The Group's owner can delete any of its Sessions; other members can delete only those they recorded.
  Tests: integration `the_group_owner_can_delete_any_group_session`
- **GRP-11** Deleting a Group keeps its Sessions, now in no Group, for whoever recorded them; a Session whose recorder's account is gone is deleted with the Group.
  Tests: integration `deleting_a_group_keeps_its_sessions_for_their_recorders`; the recorder-less case: integration `purging_a_member_keeps_their_group_sessions_under_a_generic_name`
- **GRP-12** When a User changes their display name, every Session they are linked in is rewritten in the same transaction: the players list, their key in the Result, and every partner field naming them. If another Player in that Session already has the new name, they get the first free "<name> (n)", starting at 2.
  Tests: integration `a_rename_reaches_every_linked_session`, `a_rename_follows_coalition_partners`; unit `a_clashing_name_gets_the_first_free_suffix`, `renames_a_player_key_and_every_player_field_naming_them`
- **GRP-13** When a User is purged ([ACC-8](accounts.md)): they are renamed "Deleted player" (with GRP-12's suffix on a clash) and unlinked in every Session; their memberships end; the Groups they owned are deleted (GRP-11); their Sessions in no Group are deleted; their Sessions in someone else's Group stay, with no recorder.
  Tests: integration `purging_a_member_keeps_their_group_sessions_under_a_generic_name`
- **GRP-14** A membership change sends `{"type":"groups"}` to every member and to the User who joined or left, who also gets `{"type":"sessions"}`; renaming a Group sends `groups` and `sessions` to its members; recording, changing or deleting a Session sends `sessions` to its recorder and its Group's members ([live updates](live-updates.md)).
  Tests: integration `ws_tells_members_about_group_changes_and_sessions`
- **GRP-15** The Groups tab lists the User's Groups as cards (name, then the members' names), or "No groups yet. Make one and add your friends." "New group" opens a popup with "Group name", "Create" (disabled while blank; a `422` reason is shown) and "Cancel"; creating opens the new Group.
  Tests: jest `Groups.test.tsx` `lists your groups and creates one`, `a group in the list shows its members and opens`
- **GRP-16** A Group page shows the name, the members (the owner marked "(owner)"), and the Group's results as Results cards ([SES-9](sessions.md)) or "No sessions in this group yet." The owner also sees "Remove <name>" for each other member (with confirmation), an "Add a friend" dropdown of their Friends not yet in the Group with "Add", a "Group name" box with "Rename", and "Delete group" (with confirmation). Any other member sees only "Leave group" (with confirmation). After leaving, deleting, or the Group disappearing, the page goes to the Groups tab.
  Tests: jest `Groups.test.tsx` `the owner adds a friend, removes a member, renames and deletes`, `a member sees the group and its results, and can leave but not manage it`, `the server's reason for a refused change is shown, and a group that is gone sends you back`, `a group that cannot be loaded says so`
- **GRP-17** The Groups tab and a Group page refetch on `groups` messages, and a Group page also refetches its results and stats ([STAT-7](stats.md)) on `sessions` and `groups`.
  Tests: jest `Groups.test.tsx` `live changes reload the group`

## Interfaces

| Route | Success | Other |
|---|---|---|
| `GET /groups` | `200` `[Group]` | `401`, `500` |
| `POST /groups` | `201` `Group` | `401`, `422`, `500` |
| `GET /groups/{id}` | `200` `Group` | `401`, `404`, `500` |
| `PATCH /groups/{id}` | `200` `Group` | `401`, `403`, `404`, `422`, `500` |
| `DELETE /groups/{id}` | `204` | `401`, `403`, `404`, `500` |
| `POST /groups/{id}/members` | `201` `Friend` | `401`, `403`, `404`, `422`, `500` |
| `DELETE /groups/{id}/members/{user_id}` | `204` | `401`, `403`, `404`, `422`, `500` |

Tables `groups(id, owner_id, name, created_at)` and `group_members(group_id, user_id, added_at)`; `sessions.group_id`, `sessions.player_users` (one entry per Player, `NULL` for a typed-in name) and a nullable `sessions.owner_id` (the recorder). Triggers `users_deleting`, `groups_deleting`, `group_members_changed`, `groups_renamed`, `sessions_changed`. Migration `0006_groups.sql`.

## Not yet

Passing ownership to another member; moving a Session into or out of a Group after it is recorded; invitations that must be accepted; native apps.

## Code

`backend/src/groups.rs`, `backend/src/sessions.rs` (`check_links`, `relabel`, `VISIBLE`), `backend/src/users.rs` (`update_me`, `purge_expired`), `backend/games/core` (`rename_player`), `db/migrations/0006_groups.sql`, `frontend/src/app/(app)/groups/`, `frontend/src/components/sessions.tsx`, `frontend/src/games/GameForm.tsx` (member picker).
