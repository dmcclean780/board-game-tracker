import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api, useAuth } from "../../auth";
import { SessionCards } from "../../components/sessions";
import { Message, Screen, Select, Text } from "../../components/ui";
import { useLive } from "../../live";
import { useTheme } from "../../theme";
import type { Session } from "../../games";

/** "" shows every Session, "none" those in no Group, otherwise a Group id. */
const query = (show: string) => (show ? `/sessions?group=${show}` : "/sessions");

export default function Results() {
  const { session } = useAuth();
  const token = session!.access_token;
  const { c } = useTheme();
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([]);
  const [show, setShow] = useState("");

  const load = useCallback(() => {
    api(query(show), token)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((l) => {
        setSessions(l);
        setError(null);
      })
      .catch(() => setError("Could not load your sessions."));
  }, [token, show]);
  const loadGroups = useCallback(() => {
    api("/groups", token).then((r) => (r.ok ? r.json() : Promise.reject())).then(setGroups).catch(() => {});
  }, [token]);
  useFocusEffect(load);
  useFocusEffect(loadGroups);
  useLive("sessions", load);
  useLive("groups", loadGroups);

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        {groups.length > 0 && (
          <Select label="Show" value={show} options={[{ value: "", label: "All sessions" }, ...groups.map((g) => ({ value: g.id, label: g.name })), { value: "none", label: "No group" }]} onChange={setShow} />
        )}
        {sessions?.length === 0 && <Message text="No sessions yet." />}
        {sessions && <SessionCards sessions={sessions} />}
        <Message error text={error} />
      </Screen>
      <Pressable accessibilityRole="button" aria-label="Record session" onPress={() => router.push("/sessions/new")} style={[s.fab, { backgroundColor: c.primary }]}>
        <Text style={[s.plus, { color: c.onPrimary }]}>+</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  fab: { position: "absolute", right: 16, bottom: 16, width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  plus: { fontSize: 32, lineHeight: 36 },
});
