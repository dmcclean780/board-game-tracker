# 0022. Stats computed on the server from each Game's form, and Players linked to their recorder outside Groups

- Status: accepted
- Date: 2026-12-14

## Context and problem statement

Users want stats for themselves and for their Groups. Some stats apply to every Game (plays, wins), and some belong to one Game (which Root faction someone plays). The app has no Game-specific code ([ADR 0018](0018-server-driven-game-forms.md)). A User's stats need to know which Players were that User, but only Group Sessions could link a Player to a User ([ADR 0021](0021-groups-linked-players-and-surviving-sessions.md)).

## Considered options

Where to compute: in the app from `GET /sessions`, or in a backend endpoint.

How a Game defines its own stats: a list of fields in each `data.json`, a `stats()` method on the `Game` trait, or the field types already in the form.

Who counts as the User: linked Players only, linked Players plus name matches, or linked Players with the recorder able to link themself in any Session.

## Decision

- **The server computes stats** (`GET /stats`, `GET /groups/{id}/stats`) in one pure function, `summarise`, over the Sessions the caller can see. It counts either the Players linked to one User or every Player, so a User's stats, a Group's overall stats and each member's stats share one shape.
- **Game stats come from the form's field types.** Every player `select` or `repeat` field is tallied (plays and wins per option, labelled from the data file), and every player `number` field gets an average and a best. No Game crate or data file changes. A `stats()` trait method is added only when a Game needs stats the form cannot express.
- **A recorder can link themself** as a Player in a Session with no Group. Nobody else can be linked outside a Group, so who sees a Session does not change. Older Sessions are not linked after the fact.

## Consequences

- A new Game gets stats with no stats code. A number field that makes no sense to average still gets an average.
- The app only draws what it is given: bars from plain Views and a pie through `react-native-svg`.
- A User's stats leave out Sessions they played but were not linked in: typed-in names, and Sessions recorded before self-linking existed.
- Stats are worked out on every request. That is fine for the number of Sessions a person or Group records, and can be cached later if it is not.
