import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Fragment, useCallback, useState } from "react";
import { View } from "react-native";
import { api, useAuth } from "../../../auth";
import { SessionCards } from "../../../components/sessions";
import { Button, Field, Heading, Message, Screen, Select, Text } from "../../../components/ui";
import type { Member, Session } from "../../../games";
import { useLive } from "../../../live";
import type { Group } from "./index";

/** One Group: its members, what the owner can change, and its results. */
export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, me } = useAuth();
  const token = session!.access_token;
  const [group, setGroup] = useState<Group | null>(null);
  const [friends, setFriends] = useState<Member[]>([]);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState("");
  const [name, setName] = useState("");
  const [confirm, setConfirm] = useState<"leave" | "delete" | Member | null>(null);

  const load = useCallback(async () => {
    const res = await api(`/groups/${id}`, token);
    // Removed, left or deleted elsewhere: the Group is gone for this User.
    if (res.status === 404) return router.replace("/groups");
    if (!res.ok) return setError("Could not load the group. Try again.");
    const g: Group = await res.json();
    setGroup(g);
    setName(g.name);
    setError(null);
    if (g.owner_id === me?.id) {
      const f = await api("/friends", token);
      if (f.ok) setFriends(await f.json());
    }
  }, [id, token, me?.id]);
  const loadSessions = useCallback(async () => {
    const res = await api(`/sessions?group=${id}`, token);
    if (res.ok) setSessions(await res.json());
  }, [id, token]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useFocusEffect(useCallback(() => void loadSessions(), [loadSessions]));
  useLive("groups", load);
  useLive("friends", load);
  useLive("sessions", loadSessions);

  /** Runs a change, then reloads; a 422 shows the server's reason. */
  async function change(path: string, init: RequestInit, failed: string) {
    const res = await api(path, token, { ...init, headers: { "Content-Type": "application/json" } });
    setConfirm(null);
    if (!res.ok) return setError(res.status === 422 ? await res.text() : failed), false;
    return true;
  }

  if (!group) return <Screen><Message error text={error} /></Screen>;
  const owner = group.owner_id === me?.id;
  const addable = friends.filter((f) => !group.members.some((m) => m.id === f.id));

  async function add() {
    if (await change(`/groups/${id}/members`, { method: "POST", body: JSON.stringify({ user_id: adding }) }, "Could not add the friend. Try again.")) {
      setAdding("");
      await load();
    }
  }
  async function remove(m: Member) {
    if (await change(`/groups/${id}/members/${m.id}`, { method: "DELETE" }, "Could not remove the member. Try again.")) await load();
  }
  async function rename() {
    if (await change(`/groups/${id}`, { method: "PATCH", body: JSON.stringify({ name }) }, "Could not rename the group. Try again.")) await load();
  }
  async function leave() {
    if (await change(`/groups/${id}/members/${me!.id}`, { method: "DELETE" }, "Could not leave the group. Try again.")) router.replace("/groups");
  }
  async function destroy() {
    if (await change(`/groups/${id}`, { method: "DELETE" }, "Could not delete the group. Try again.")) router.replace("/groups");
  }

  const confirmRow = (text: string, title: string, run: () => void) => (
    <>
      <Message text={text} />
      <Button title={title} onPress={run} />
      <Button secondary title="Cancel" onPress={() => setConfirm(null)} />
    </>
  );

  return (
    <Screen>
      <Heading text={group.name} />
      <Message error text={error} />
      <Heading text="Members" />
      {group.members.map((m) => (
        <Fragment key={m.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text>{m.display_name}{m.id === group.owner_id ? " (owner)" : ""}</Text>
          </View>
          {owner && m.id !== group.owner_id && (confirm === m
            ? confirmRow(`Remove ${m.display_name} from ${group.name}?`, "Confirm remove", () => remove(m))
            : <Button secondary title={`Remove ${m.display_name}`} onPress={() => setConfirm(m)} />)}
        </Fragment>
      ))}
      {owner && (
        addable.length > 0 ? (
          <>
            <Select label="Add a friend" value={adding} options={[{ value: "", label: "Choose a friend" }, ...addable.map((f) => ({ value: f.id, label: f.display_name }))]} onChange={setAdding} />
            <Button title="Add" onPress={add} disabled={!adding} />
          </>
        ) : <Message text="All your friends are in this group." />
      )}
      {owner && (
        <>
          <Heading text="Group" />
          <Field label="Group name" maxLength={50} value={name} onChangeText={setName} />
          <Button secondary title="Rename" onPress={rename} disabled={!name.trim() || name.trim() === group.name} />
          {confirm === "delete"
            ? confirmRow("Delete the group? Its sessions stay with whoever recorded them.", "Confirm delete", destroy)
            : <Button secondary title="Delete group" onPress={() => setConfirm("delete")} />}
        </>
      )}
      {!owner && (confirm === "leave"
        ? confirmRow(`Leave ${group.name}? You will stop seeing sessions others record in it.`, "Confirm leave", leave)
        : <Button secondary title="Leave group" onPress={() => setConfirm("leave")} />)}
      <Heading text="Results" />
      {sessions?.length === 0 && <Message text="No sessions in this group yet." />}
      {sessions && <SessionCards sessions={sessions} />}
    </Screen>
  );
}
