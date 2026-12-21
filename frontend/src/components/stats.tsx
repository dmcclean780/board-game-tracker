import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "../theme";
import { Heading, Message, Select, Text } from "./ui";

export type OptionStats = { id: string; label: string; plays: number; wins: number };
export type FieldStats =
  | { type: "tally"; key: string; label: string; options: OptionStats[] }
  | { type: "number"; key: string; label: string; average: number; best: number };
export type GameStats = { id: string; name: string; sessions: number; wins: number; fields: FieldStats[] };
export type Stats = { sessions: number; wins: number; minutes: number; last_played: string | null; games: GameStats[]; months: { month: string; sessions: number }[] };
export type MemberStats = { id: string; display_name: string; stats: Stats };
export type GroupStats = { all: Stats; members: MemberStats[] };

// Readable on both the light and dark background.
const PALETTE = ["#0F9488", "#D97706", "#6366F1", "#DB2777", "#2563EB", "#65A30D", "#9333EA", "#DC2626"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);
const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const played = (plays: number, wins: number) => `${plays} played · ${wins} won (${pct(wins, plays)}%)`;
const hours = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);
const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5)) - 1]} ${m.slice(2, 4)}`;

/** A labelled horizontal bar, `share` from 0 to 1; screen readers get it as a percentage. */
function Bar({ label, value, share }: { label: string; value: string; share: number }) {
  const { c } = useTheme();
  const now = Math.round(share * 100);
  return (
    <View style={s.bar} aria-label={`${label}: ${value}`} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now }}>
      <View style={s.row}>
        <Text>{label}</Text>
        <Text style={{ color: c.muted }}>{value}</Text>
      </View>
      <View style={[s.track, { backgroundColor: c.line }]}>
        <View style={{ width: `${now}%`, height: "100%", borderRadius: 4, backgroundColor: c.primary }} />
      </View>
    </View>
  );
}

const round = (n: number) => Math.round(n * 100) / 100;
/** The point on a circle of radius r around (r, r) at `turn` (0 to 1, clockwise from the top). */
const at = (r: number, turn: number) => [round(r + r * Math.sin(2 * Math.PI * turn)), round(r - r * Math.cos(2 * Math.PI * turn))];

/** SVG paths of a pie of radius r, one slice per count sized by its share of them all, clockwise from the top. */
export function slices(counts: number[], r: number): string[] {
  const total = counts.reduce((a, b) => a + b, 0);
  let start = 0;
  return counts.map((count) => {
    const share = count / total;
    // A whole circle has no edge to draw an arc between, so it is two half arcs.
    if (share >= 1) return `M${r},0 A${r},${r} 0 1 1 ${r},${2 * r} A${r},${r} 0 1 1 ${r},0 Z`;
    const [x1, y1] = at(r, start);
    start += share;
    const [x2, y2] = at(r, start);
    return `M${r},${r} L${x1},${y1} A${r},${r} 0 ${share > 0.5 ? 1 : 0} 1 ${x2},${y2} Z`;
  });
}

/** Share of Sessions per Game, as a pie with a legend. */
function Pie({ games, total }: { games: GameStats[]; total: number }) {
  const r = 60;
  const paths = slices(games.map((g) => g.sessions), r);
  return (
    <View style={s.pie}>
      <Svg width={r * 2} height={r * 2} aria-label="Sessions by game">
        {paths.map((d, i) => (
          <Path key={games[i].id} d={d} fill={PALETTE[i % PALETTE.length]} />
        ))}
      </Svg>
      <View style={{ gap: 4 }}>
        {games.map((g, i) => (
          <View key={g.id} style={s.legend}>
            <View style={[s.swatch, { backgroundColor: PALETTE[i % PALETTE.length] }]} />
            <Text>{`${g.name} ${pct(g.sessions, total)}%`}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Sessions per month as columns, oldest first. */
function Months({ months }: { months: Stats["months"] }) {
  const { c } = useTheme();
  const most = Math.max(...months.map((m) => m.sessions));
  return (
    <View style={s.months}>
      {months.map((m) => (
        <View key={m.month} style={s.month}>
          <Text style={{ color: c.muted, fontSize: 12 }}>{m.sessions}</Text>
          <View aria-label={`${monthLabel(m.month)}: ${m.sessions}`} style={{ width: 20, height: (80 * m.sessions) / most, borderRadius: 4, backgroundColor: c.primary }} />
          <Text style={{ color: c.muted, fontSize: 12 }}>{monthLabel(m.month)}</Text>
        </View>
      ))}
    </View>
  );
}

/** One Game's own stats: a bar per option of each list field, and average and best of each number field. */
function GameDetail({ game }: { game: GameStats }) {
  return (
    <>
      {game.fields.map((f) =>
        f.type === "tally" ? (
          <View key={f.key}>
            <Text style={s.sub}>{capital(f.label)}</Text>
            {f.options.map((o) => (
              <Bar key={o.id} label={o.label} value={played(o.plays, o.wins)} share={o.plays / f.options[0].plays} />
            ))}
          </View>
        ) : (
          <Text key={f.key}>{`${capital(f.label)}: average ${Number(f.average.toFixed(1))}, best ${f.best}`}</Text>
        ),
      )}
    </>
  );
}

/** Everything a Stats adds up to. `wins` is false for a whole Group, where every Session has a winner. */
export function StatsView({ stats, wins = true, empty }: { stats: Stats; wins?: boolean; empty: string }) {
  const [picked, setPicked] = useState("");
  if (stats.sessions === 0) return <Message text={empty} />;
  const game = stats.games.find((g) => g.id === picked) ?? stats.games[0];
  return (
    <>
      <Text>{`Sessions played: ${stats.sessions}`}</Text>
      {wins && <Text>{`Wins: ${stats.wins} (${pct(stats.wins, stats.sessions)}%)`}</Text>}
      <Text>{`Most played: ${stats.games[0].name}`}</Text>
      {stats.last_played && <Text>{`Last played: ${stats.last_played}`}</Text>}
      {stats.minutes > 0 && <Text>{`Time played: ${hours(stats.minutes)}`}</Text>}
      <Heading text="Games" />
      {stats.games.map((g) =>
        wins ? (
          <Bar key={g.id} label={g.name} value={played(g.sessions, g.wins)} share={g.wins / g.sessions} />
        ) : (
          <Bar key={g.id} label={g.name} value={`${g.sessions} played`} share={g.sessions / stats.games[0].sessions} />
        ),
      )}
      <Pie games={stats.games} total={stats.sessions} />
      <Heading text="By month" />
      <Months months={stats.months} />
      <Heading text="By game" />
      <Select label="Game" value={game.id} options={stats.games.map((g) => ({ value: g.id, label: g.name }))} onChange={setPicked} />
      <GameDetail game={game} />
    </>
  );
}

/** A Group's Stats: everyone's by default, or one member's. */
export function GroupStatsView({ stats }: { stats: GroupStats }) {
  const [who, setWho] = useState("");
  const member = stats.members.find((m) => m.id === who);
  return (
    <>
      <Select label="Player" value={who} options={[{ value: "", label: "Everyone" }, ...stats.members.map((m) => ({ value: m.id, label: m.display_name }))]} onChange={setWho} />
      {member ? (
        <StatsView key={member.id} stats={member.stats} empty={`${member.display_name} has not played in this group yet.`} />
      ) : (
        <>
          {stats.members.map((m) => <Bar key={m.id} label={m.display_name} value={played(m.stats.sessions, m.stats.wins)} share={m.stats.sessions ? m.stats.wins / m.stats.sessions : 0} />)}
          <StatsView stats={stats.all} wins={false} empty="No sessions in this group yet." />
        </>
      )}
    </>
  );
}

const s = StyleSheet.create({
  bar: { gap: 4, marginBottom: 8 },
  row: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  pie: { flexDirection: "row", alignItems: "center", gap: 16, marginVertical: 8, flexWrap: "wrap" },
  legend: { flexDirection: "row", alignItems: "center", gap: 6 },
  swatch: { width: 12, height: 12, borderRadius: 2 },
  months: { flexDirection: "row", alignItems: "flex-end", gap: 8, flexWrap: "wrap" },
  month: { alignItems: "center", gap: 2 },
  sub: { marginTop: 8, marginBottom: 4, fontWeight: "600" },
});
