# Stats

Status: implemented, web only. Decision: [ADR 0022](../adr/0022-stats-from-the-form-and-self-linking.md). Terms: User, Group, Session, Player, Game ([glossary](../../GLOSSARY.md)).

## Purpose

A User sees what their Sessions add up to, overall and for each Game, on a Stats tab. A Group page shows the same for the whole Group and for each member.

## Behaviour

All routes need a valid bearer token ([AUTH-14](authentication.md)); otherwise `401`.

- **STAT-1** `GET /stats` counts the Sessions the caller can see ([SES-6](sessions.md)) in which a Player is linked to them, in a Group ([GRP-8](groups.md)) or as the recorder ([SES-38](sessions.md)). Typed-in names never count, even when they match the User's name.
  Tests: integration `my_stats_count_the_sessions_i_am_linked_in`; unit `one_users_stats_count_only_the_players_linked_to_them`
- **STAT-2** A Stats gives `sessions`, `wins` (counted Players who won, by the Game's own winners, so a Root coalition partner wins too), `minutes` (the sum of the entered durations), `last_played`, `games` (each with `sessions` and `wins`, most played first) and `months` (`YYYY-MM` with its Session count, oldest first, months with none left out).
  Tests: unit `one_users_stats_count_only_the_players_linked_to_them`, `games_are_most_played_first`
- **STAT-3** Each Game in a Stats has `fields`, worked out from its form: for each player `select` or `repeat` field a `tally` (each option played with its `plays` and `wins` and its label from the data file, most played first; a `repeat` counts every entry), and for each player `number` field its `average` and `best`. A field nobody has a value for is left out. Today: Root faction and score; Arcs power, leader and lore; Old King's Crown house and score.
  Tests: unit `one_users_stats_count_only_the_players_linked_to_them`, `a_repeat_field_counts_each_entry_and_empty_fields_are_left_out`
- **STAT-4** `GET /groups/{id}/stats` returns `{ all, members }`: `all` counts every Player of the Group's Sessions, guests included, and `members` gives each current member (A to Z) the Stats of the Group's Sessions they are linked in. It returns `404` unless the caller is a member.
  Tests: integration `group_stats_are_for_members_only`; unit `without_a_user_every_player_counts`
- **STAT-5** The Stats tab shows "Sessions played", "Wins" with the win rate, "Most played", "Last played" and "Time played" (only when some Session had a duration). It then shows a bar per Game ("n played · n won (n%)", the bar showing the win rate), a pie of Sessions per Game with a legend of percentages, a column per month, and a "Game" dropdown that picks which Game's fields to show: a bar per option for a tally, sized against the most played option, and "<Label>: average n, best n" for a number.
  Tests: jest `Stats.test.tsx` `shows your totals, each game, the months and the chosen game's own stats`, `leaves out time played when no session had a duration`, `the pie is sized to fit`, `pie slices are each count's share, clockwise from the top; a big one takes the long way round, and a whole pie is a circle`; e2e `a player's stats count the sessions they are linked in`
- **STAT-6** With nothing counted the Stats tab says "No sessions to count yet. A session counts once you are picked as one of its players."; when the stats cannot be loaded it says "Could not load your stats.".
  Tests: jest `Stats.test.tsx` `says what counts when there is nothing yet, and refetches on live changes`, `says when the stats cannot load`
- **STAT-7** Once a Group has a Session, its page shows a "Stats" section below its results, with a "Player" dropdown: "Everyone" (the default) shows a bar per member ("n played · n won (n%)") and the Group's stats without wins, its Game bars sized by Sessions played; picking a member shows that member's stats as on the Stats tab.
  Tests: jest `Stats.test.tsx` `a group's stats show every member, and narrow to one member`; `Groups.test.tsx` `a member sees the group, its results and its stats, and can leave but not manage it`, `live changes reload the group`
- **STAT-8** The Stats tab and a Group page's stats refetch on `sessions` and `groups` messages ([live updates](live-updates.md)).
  Tests: jest `Stats.test.tsx` `says what counts when there is nothing yet, and refetches on live changes`; `Groups.test.tsx` `live changes reload the group`

## Interfaces

| Route | Success | Other |
|---|---|---|
| `GET /stats` | `200` `Stats` | `401`, `500` |
| `GET /groups/{id}/stats` | `200` `GroupStats` | `401`, `404`, `500` |

`Stats` is `{ sessions, wins, minutes, last_played, games: [{ id, name, sessions, wins, fields }], months: [{ month, sessions }] }`; a field is `{ type: "tally", key, label, options: [{ id, label, plays, wins }] }` or `{ type: "number", key, label, average, best }`. `GroupStats` is `{ all: Stats, members: [{ id, display_name, stats: Stats }] }`. Computed on each request; no tables of its own.

## Not yet

Date filters; a stats page for a Friend outside a Group; stats over setup fields (Root map, deck, landmarks, victory; Arcs setup card); Game-specific stats the form cannot express (a `stats()` method on the `Game` trait); counting Sessions recorded before self-linking ([SES-38](sessions.md)); native apps.

## Code

`backend/src/stats.rs` (`summarise`, `my_stats`, `group_stats`), `frontend/src/components/stats.tsx` (`StatsView`, `GroupStatsView`, `slices`), `frontend/src/app/(app)/stats.tsx`, `frontend/src/app/(app)/groups/[id].tsx` (Stats section).
