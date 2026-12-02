export type Session = {
  id: string;
  game: string;
  played_on: string;
  notes: string | null;
  duration_minutes: number | null;
  players: string[];
  /** The Group member each Player is, by position; null for a typed-in name. */
  player_users: (string | null)[];
  result: unknown;
  group_id: string | null;
  group_name: string | null;
  /** Who recorded it; null once their account is deleted. */
  recorder_id: string | null;
  recorded_by: string | null;
  /** The signed-in User recorded it or owns its Group. */
  can_delete: boolean;
  /** Written by the server, so the app has no Game-specific code: the Game's name, the Results-list winners and the Session screen's setup items and Player lines. */
  game_name: string;
  winners: string[];
  details: { setup: { title: string; value: string }[]; players: { name: string; summary: string }[] };
};

/** The parts of a Game's form shown one screen at a time; "none" shows nothing but keeps the form's state. */
export type GameStep = "setup" | "players" | "save" | "none";

/** A Group member, as the player picker offers them. */
export type Member = { id: string; display_name: string };
