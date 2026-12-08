import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { api, useAuth } from "../../../auth";
import { Button, Field, Message, Popup, Screen, Text } from "../../../components/ui";
import type { Member } from "../../../games";
import { useLive } from "../../../live";
import { useTheme } from "../../../theme";

export type Group = { id: string; name: string; owner_id: string; members: Member[] };

export default function Groups() {
  const { session } = useAuth();
  const token = session!.access_token;
  const { c } = useTheme();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await api("/groups", token);
    if (res.ok) {
      setGroups(await res.json());
      setError(null);
    } else setError("Could not load your groups. Try again.");
  }, [token]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useLive("groups", load);

  function close() {
    setCreating(false);
    setName("");
    setCreateError(null);
  }

  async function create() {
    const res = await api("/groups", token, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }) });
    if (!res.ok) return setCreateError(res.status === 422 ? await res.text() : "Could not make the group. Try again.");
    const g: Group = await res.json();
    close();
    router.push(`/groups/${g.id}`);
  }

  return (
    <Screen>
      <Button title="New group" onPress={() => setCreating(true)} />
      <Message error text={error} />
      {groups?.length === 0 && <Message text="No groups yet. Make one and add your friends." />}
      {groups?.map((g) => {
        const names = g.members.map((m) => m.display_name).join(", ");
        return (
          <Pressable key={g.id} accessibilityRole="link" aria-label={`${g.name}, ${names}`} onPress={() => router.push(`/groups/${g.id}`)} style={[s.card, { backgroundColor: c.surface, borderColor: c.border }]}>
            <Text style={{ fontWeight: "600" }}>{g.name}</Text>
            <Text style={{ color: c.muted }}>{names}</Text>
          </Pressable>
        );
      })}

      <Popup title="New group" visible={creating} onClose={close}>
        <Field label="Group name" hint="e.g. Tuesday night" autoCapitalize="sentences" maxLength={50} value={name} onChangeText={setName} />
        <Message error text={createError} />
        <Button title="Create" onPress={create} disabled={!name.trim()} />
        <Button secondary title="Cancel" onPress={close} />
      </Popup>
    </Screen>
  );
}

const s = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 8, padding: 12, gap: 6 },
});
