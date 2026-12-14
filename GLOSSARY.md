# Glossary

**Project**:
A moon unit of the repo: `frontend`, `backend` or `db`.
_Avoid_: service

**Target**:
A moon task of a project, written `project:task` (for example `backend:test`).

**CI template**:
The shared composite action that every CI job uses, passing only variables such as the targets to run.

**User**:
A person with an account who signs in. All Users have the same role for now.
_Avoid_: account holder

**Friend**:
Another User a User has added by friend code. The friendship is shared by both, needs no acceptance, and either can end it.

**Friend code**:
A User's short random code that others enter to become their Friend. The User can replace it, which stops the old one working.

**Game**:
A title whose results the app knows how to record, such as Root.

**Session**:
One sitting of a Game on a play date, recorded by one User. The recorder sees it, and so does every current member of its Group, if it has one.
_Avoid_: match, play

**Player**:
A name on a Session. In a Group's Session a Player can be linked to a member, and in any Session to the recorder; a linked Player's name follows the User's display name and counts in their Stats. Otherwise it is a name typed in by the recorder.

**Stats**:
What a set of Sessions adds up to: Sessions, wins and time, per Game and per month, and each Game's own fields. A User's Stats count only the Players linked to them.
_Avoid_: statistics, analytics

**Group**:
A set of Users gathered by its owner from the owner's Friends. Every current member sees the Group's Sessions.
_Avoid_: team, club

**Group owner**:
The User who created a Group. Only they add or remove members, rename or delete it, and they are always a member.

**Result**:
What a Session records about how it ended. Its format belongs to the Game: Root records each Player's faction and score and who won, while a cooperative Game would record one shared outcome.

**Map**:
The Root board a Session was played on: Autumn, Winter, Lake, Mountain, Marsh or Gorge.

**Deck**:
The Root card deck in use: Standard, Exiles and Partisans, or Squires and Disciples.

**Landmark**:
An optional Root board piece added to the map; a Session can have any number.

**Points victory**:
A Root win by the first Player to reach 30 points.

**Dominance victory**:
A Root win by a Player who played a dominance card. Scores are still recorded but do not decide the win.

**Coalition**:
A Root Vagabond who wins together with the Player they chose as partner, beside that Player's own victory. The partner may be another Vagabond, so Coalitions can chain; each Player is the partner of at most one Vagabond.

**Scheduled deletion**:
The state of a User who asked to delete their account and can still restore it during the 30-day grace period.
