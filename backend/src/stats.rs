//! Stats: what a User's or a Group's Sessions add up to. Game-specific stats come from each Game's `form`,
//! so no Game needs stats code. See docs/specs/stats.md and docs/adr/0022-stats-from-the-form-and-self-linking.md.
use crate::auth::{AppState, AuthUser};
use crate::friends::Friend;
use crate::groups;
use crate::sessions::{registry, Session, VISIBLE};
use axum::{extract::{Path, State}, http::StatusCode, Json};
use bgt_games::{Form, Kind};
use chrono::NaiveDate;
use serde::Serialize;
use serde_json::Value;
use std::collections::BTreeMap;
use utoipa::ToSchema;
use uuid::Uuid;

#[derive(Serialize, ToSchema, Default, Debug, PartialEq)]
pub struct Stats {
    /// Sessions with at least one counted Player.
    pub sessions: u32,
    /// Counted Players who won. For one User, the Sessions they won.
    pub wins: u32,
    /// Sum of the Sessions' durations, where one was entered.
    pub minutes: i64,
    pub last_played: Option<NaiveDate>,
    /// Most played first.
    pub games: Vec<GameStats>,
    /// Oldest first, months with no Sessions left out.
    pub months: Vec<Month>,
}

#[derive(Serialize, ToSchema, Debug, PartialEq)]
pub struct GameStats {
    pub id: String,
    pub name: String,
    pub sessions: u32,
    pub wins: u32,
    /// One per player field of the Game's form that is a list (`select`, `repeat`) or a `number`, when anyone has a value.
    pub fields: Vec<FieldStats>,
}

#[derive(Serialize, ToSchema, Debug, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum FieldStats {
    /// How often each option was played and won with, most played first.
    Tally { key: String, label: String, options: Vec<OptionStats> },
    Number { key: String, label: String, average: f64, best: f64 },
}

#[derive(Serialize, ToSchema, Debug, PartialEq)]
pub struct OptionStats {
    pub id: String,
    pub label: String,
    pub plays: u32,
    pub wins: u32,
}

#[derive(Serialize, ToSchema, Debug, PartialEq)]
pub struct Month {
    /// `YYYY-MM`.
    pub month: String,
    pub sessions: u32,
}

#[derive(Serialize, ToSchema)]
pub struct GroupStats {
    /// Every Player of every Session, guests included.
    pub all: Stats,
    /// Each member's own, A to Z.
    pub members: Vec<MemberStats>,
}

#[derive(Serialize, ToSchema)]
pub struct MemberStats {
    pub id: Uuid,
    pub display_name: String,
    pub stats: Stats,
}

/// One counted Player: their part of the Result and whether they won.
type Play<'a> = (&'a Value, bool);

/// The Stats of `sessions`, counting the Players linked to `who`, or every Player when `who` is None.
pub fn summarise(sessions: &[Session], who: Option<Uuid>) -> Stats {
    let mut s = Stats::default();
    let mut months: BTreeMap<String, u32> = BTreeMap::new();
    let mut by_game: BTreeMap<&str, (&str, u32, u32, Vec<Play>)> = BTreeMap::new();
    for x in sessions {
        let plays: Vec<Play> = x
            .players
            .iter()
            .zip(&x.player_users)
            .filter(|(_, u)| who.is_none() || **u == who)
            .map(|(p, _)| (&x.result["players"][p], x.winners.contains(p)))
            .collect();
        if plays.is_empty() {
            continue;
        }
        let won = plays.iter().filter(|(_, w)| *w).count() as u32;
        s.sessions += 1;
        s.wins += won;
        s.minutes += i64::from(x.duration_minutes.unwrap_or(0));
        s.last_played = s.last_played.max(Some(x.played_on));
        *months.entry(x.played_on.format("%Y-%m").to_string()).or_default() += 1;
        let g = by_game.entry(&x.game).or_insert((&x.game_name, 0, 0, Vec::new()));
        g.1 += 1;
        g.2 += won;
        g.3.extend(plays);
    }
    s.games = by_game
        .into_iter()
        .map(|(id, (name, sessions, wins, plays))| GameStats { id: id.into(), name: name.into(), sessions, wins, fields: fields(id, &plays) })
        .collect();
    s.games.sort_by(|a, b| b.sessions.cmp(&a.sessions).then_with(|| a.name.cmp(&b.name)));
    s.months = months.into_iter().map(|(month, sessions)| Month { month, sessions }).collect();
    s
}

/// The Game's player fields worth counting, over `plays`; none for a Game that is no longer known.
fn fields(game: &str, plays: &[Play]) -> Vec<FieldStats> {
    let Some(g) = registry().iter().find(|g| g.id == game) else { return Vec::new() };
    let data = (g.data)();
    let Ok(form) = serde_json::from_value::<Form>(data["form"].clone()) else { return Vec::new() };
    form.player
        .iter()
        .filter_map(|f| match (f.kind, &f.options) {
            (Kind::Select | Kind::Repeat, Some(list)) => tally(&f.key, &f.label, &data[list], plays),
            (Kind::Number, _) => number(&f.key, &f.label, plays),
            _ => None,
        })
        .collect()
}

fn tally(key: &str, label: &str, list: &Value, plays: &[Play]) -> Option<FieldStats> {
    let mut counts: BTreeMap<&str, (u32, u32)> = BTreeMap::new();
    for (p, won) in plays {
        // A select holds one id, a repeat a list of them.
        let ids: Vec<&str> = match &p[key] {
            Value::String(id) => vec![id],
            Value::Array(a) => a.iter().filter_map(Value::as_str).collect(),
            _ => vec![],
        };
        for id in ids {
            let c = counts.entry(id).or_default();
            c.0 += 1;
            c.1 += u32::from(*won);
        }
    }
    if counts.is_empty() {
        return None;
    }
    let label_of = |id: &str| list.as_array().and_then(|l| l.iter().find(|o| o["id"] == id)).and_then(|o| o["label"].as_str()).unwrap_or(id).to_owned();
    let mut options: Vec<OptionStats> = counts.into_iter().map(|(id, (plays, wins))| OptionStats { id: id.into(), label: label_of(id), plays, wins }).collect();
    options.sort_by(|a, b| b.plays.cmp(&a.plays).then_with(|| a.label.cmp(&b.label)));
    Some(FieldStats::Tally { key: key.into(), label: label.into(), options })
}

fn number(key: &str, label: &str, plays: &[Play]) -> Option<FieldStats> {
    let values: Vec<f64> = plays.iter().filter_map(|(p, _)| p[key].as_f64()).collect();
    let best = values.iter().copied().reduce(f64::max)?;
    Some(FieldStats::Number { key: key.into(), label: label.into(), average: values.iter().sum::<f64>() / values.len() as f64, best })
}

fn fail(_: sqlx::Error) -> StatusCode {
    StatusCode::INTERNAL_SERVER_ERROR
}

/// The signed-in User's Stats: the Sessions they can see and are a linked Player in.
#[utoipa::path(get, path = "/stats", responses((status = 200, body = Stats), (status = 401)))]
pub async fn my_stats(State(s): State<AppState>, u: AuthUser) -> Result<Json<Stats>, StatusCode> {
    let rows = sqlx::query_as::<_, Session>(&format!("{VISIBLE} AND $1 = ANY(s.player_users)")).bind(u.id).fetch_all(&s.db).await.map_err(fail)?;
    let rows: Vec<Session> = rows.into_iter().map(Session::described).collect();
    Ok(Json(summarise(&rows, Some(u.id))))
}

/// A Group's Stats, overall and per member; 404 unless the signed-in User is in it.
#[utoipa::path(get, path = "/groups/{id}/stats", params(("id" = Uuid, Path)), responses((status = 200, body = GroupStats), (status = 401), (status = 404)))]
pub async fn group_stats(State(s): State<AppState>, u: AuthUser, Path(id): Path<Uuid>) -> Result<Json<GroupStats>, StatusCode> {
    let group = groups::one(&s.db, id, u.id).await.map_err(|(code, _)| code)?;
    let rows = sqlx::query_as::<_, Session>(&format!("{VISIBLE} AND s.group_id = $2")).bind(u.id).bind(id).fetch_all(&s.db).await.map_err(fail)?;
    let rows: Vec<Session> = rows.into_iter().map(Session::described).collect();
    let members = group.members.0.into_iter().map(|Friend { id, display_name }| MemberStats { id, display_name, stats: summarise(&rows, Some(id)) }).collect();
    Ok(Json(GroupStats { all: summarise(&rows, None), members }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    fn session(game: &str, played_on: &str, minutes: Option<i32>, players: [(&str, Option<Uuid>); 2], result: Value) -> Session {
        Session {
            id: Uuid::new_v4(),
            game: game.into(),
            played_on: played_on.parse().unwrap(),
            notes: None,
            duration_minutes: minutes,
            players: players.iter().map(|p| p.0.to_owned()).collect(),
            player_users: players.iter().map(|p| p.1).collect(),
            result,
            created_at: chrono::Utc::now(),
            group_id: None,
            group_name: None,
            recorder_id: None,
            recorded_by: None,
            can_delete: false,
            game_name: String::new(),
            winners: Vec::new(),
            details: Default::default(),
        }
        .described()
    }

    /// Ada wins as the Marquise with 30; Bo plays the Vagabond for 12.
    fn root(played_on: &str, minutes: Option<i32>, ada: Option<Uuid>, bo: Option<Uuid>) -> Session {
        let result = json!({ "map": "autumn", "deck": "standard", "landmarks": [], "victory": "points", "players": {
            "Ada": { "faction": "marquise_de_cat", "score": 30, "winner": true },
            "Bo": { "faction": "vagabond", "score": 12, "winner": false } } });
        session("root", played_on, minutes, [("Ada", ada), ("Bo", bo)], result)
    }

    fn arcs(ada: Option<Uuid>) -> Session {
        let result = json!({ "setup": "2p_frontiers", "leaders": true, "players": {
            "Ada": { "power": 12, "winner": true, "leader": "elder", "lore": ["tool_priests", "galactic_rifles"] },
            "Bo": { "power": 9, "winner": false, "leader": "corsair" } } });
        session("arcs", "2026-12-01", None, [("Ada", ada), ("Bo", None)], result)
    }

    fn tally(label: &str, plays: u32, wins: u32) -> (String, u32, u32) {
        (label.into(), plays, wins)
    }

    fn options(f: &FieldStats) -> Vec<(String, u32, u32)> {
        match f {
            FieldStats::Tally { options, .. } => options.iter().map(|o| (o.label.clone(), o.plays, o.wins)).collect(),
            FieldStats::Number { .. } => panic!("not a tally"),
        }
    }

    #[test]
    fn one_users_stats_count_only_the_players_linked_to_them() {
        let me = Uuid::new_v4();
        let sessions = [root("2026-11-02", Some(60), Some(me), None), root("2026-12-05", None, None, Some(me)), arcs(None)];
        let s = summarise(&sessions, Some(me));
        assert_eq!((s.sessions, s.wins, s.minutes), (2, 1, 60));
        assert_eq!(s.last_played, Some("2026-12-05".parse().unwrap()));
        assert_eq!(s.months, [Month { month: "2026-11".into(), sessions: 1 }, Month { month: "2026-12".into(), sessions: 1 }]);
        assert_eq!(s.games.len(), 1);
        let g = &s.games[0];
        assert_eq!((g.id.as_str(), g.name.as_str(), g.sessions, g.wins), ("root", "Root", 2, 1));
        assert_eq!(options(&g.fields[0]), [tally("Marquise de Cat", 1, 1), tally("Vagabond", 1, 0)]);
        assert_eq!(g.fields[1], FieldStats::Number { key: "score".into(), label: "score".into(), average: 21.0, best: 30.0 });
    }

    #[test]
    fn without_a_user_every_player_counts() {
        let s = summarise(&[root("2026-11-02", None, None, None)], None);
        assert_eq!((s.sessions, s.wins), (1, 1));
        assert_eq!(options(&s.games[0].fields[0]), [tally("Marquise de Cat", 1, 1), tally("Vagabond", 1, 0)]);
    }

    #[test]
    fn a_repeat_field_counts_each_entry_and_empty_fields_are_left_out() {
        let me = Uuid::new_v4();
        let s = summarise(&[arcs(Some(me)), arcs(None)], Some(me));
        let keys: Vec<&str> = s.games[0].fields.iter().map(|f| match f { FieldStats::Tally { key, .. } | FieldStats::Number { key, .. } => key.as_str() }).collect();
        assert_eq!(keys, ["power", "leader", "lore"]);
        assert_eq!(options(&s.games[0].fields[2]), [tally("Galactic Rifles", 1, 1), tally("Tool-Priests", 1, 1)]);
        assert!(summarise(&[arcs(None)], Some(me)).games.is_empty());
    }

    #[test]
    fn games_are_most_played_first() {
        let s = summarise(&[arcs(None), root("2026-11-02", None, None, None), root("2026-11-03", None, None, None)], None);
        let ids: Vec<&str> = s.games.iter().map(|g| g.id.as_str()).collect();
        assert_eq!(ids, ["root", "arcs"]);
    }
}
