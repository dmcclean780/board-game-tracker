import { MaterialCommunityIcons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useAuth } from "../auth";
import type { Session } from "../games";
import { useTheme } from "../theme";
import { Text } from "./ui";

/** "Tuesday · Recorded by Bo": the Session's Group, if any, and who recorded it. */
export function recordedLine(x: Pick<Session, "group_name" | "recorder_id" | "recorded_by">, me?: string) {
  const by = x.recorder_id === null ? "deleted player" : x.recorder_id === me ? "you" : x.recorded_by;
  return [x.group_name, `Recorded by ${by}`].filter(Boolean).join(" · ");
}

/** One card per Session, opening the Session screen. */
export function SessionCards({ sessions }: { sessions: Session[] }) {
  const { c } = useTheme();
  const { me } = useAuth();
  return sessions.map((x) => (
    <Pressable key={x.id} accessibilityRole="link" aria-label={`${x.game_name}, ${x.played_on}${x.winners.length ? `, won by ${x.winners.join(", ")}` : ""}`} onPress={() => router.push(`/sessions/${x.id}`)} style={[s.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={s.row}>
        <Text style={s.game}>{x.game_name}</Text>
        <Text style={{ color: c.muted }}>{x.played_on}</Text>
      </View>
      {x.winners.length > 0 && (
        <View style={[s.row, { justifyContent: "flex-start", gap: 6 }]}>
          <MaterialCommunityIcons name="crown" size={18} color={c.gold} />
          <Text>{x.winners.join(", ")}</Text>
        </View>
      )}
      <Text style={{ color: c.muted, fontSize: 13 }}>{recordedLine(x, me?.id)}</Text>
    </Pressable>
  ));
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: 12, gap: 6 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  game: { fontWeight: "600" },
});
