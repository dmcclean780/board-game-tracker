import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { Fragment, useCallback, useState } from "react";
import { api, useAuth } from "../../../auth";
import { SessionCards } from "../../../components/sessions";
import { GroupStats, GroupStatsView } from "../../../components/stats";
import { Button, Field, Heading, Message, Screen, Select, Text } from "../../../components/ui";
import type { Member, Session } from "../../../games";
import { useLive } from "../../../live";
import type { Group } from "./index";

/** Sends a change; resolves true when it worked. */
type Change = (path: string, init: RequestInit, failed: string) => Promise<boolean>;
type Confirm = "leave" | "delete" | Member | null;

/** The Group, the owner's Friends and the Group's Sessions, kept fresh by live updates. */
function useGroupPage(id: string, token: string, me: string | undefined) {
  const [group, setGroup] = useState<Group | null>(null);
  const [friends, setFriends] = useState<Member[]>([]);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [stats, setStats] = useState<GroupStats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);

  const load = useCallback(async () => {
    const res = await api(`/groups/${id}`, token);
    // Removed, left or deleted elsewhere: the Group is gone for this User.
    if (res.status === 404) return router.replace("/groups");
    if (!res.ok) return setError("Could not load the group. Try again.");
    const g: Group = await res.json();
    setGroup(g);
    setError(null);
    if (g.owner_id !== me) return;
    const f = await api("/friends", token);
    if (f.ok) setFriends(await f.json());
  }, [id, token, me]);
  const loadSessions = useCallback(async () => {
    const [res, st] = await Promise.all([api(`/sessions?group=${id}`, token), api(`/groups/${id}/stats`, token)]);
    if (res.ok) setSessions(await res.json());
    if (st.ok) setStats(await st.json());
  }, [id, token]);
  useFocusEffect(useCallback(() => void load(), [load]));
  useFocusEffect(useCallback(() => void loadSessions(), [loadSessions]));
  // Membership changes also change who has stats.
  useLive("groups", useCallback(() => void Promise.all([load(), loadSessions()]), [load, loadSessions]));
  useLive("friends", load);
  useLive("sessions", loadSessions);
  // A 422 shows the server's reason.
  const change: Change = async (path, init, failed) => {
    const res = await api(path, token, { ...init, headers: { "Content-Type": "application/json" } });
    setConfirm(null);
    if (res.ok) return true;
    setError(res.status === 422 ? await res.text() : failed);
    return false;
  };
  return { group, friends, sessions, stats, error, load, change, ask: { confirm, setConfirm } };
}

/** One Group: its members, what the owner can change, and its results. */
export default function GroupDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, me } = useAuth();
  const token = session!.access_token;
  const { group, friends, sessions, stats, error, load, change, ask } = useGroupPage(id, token, me?.id);

  if (!group) return <Screen><Message error text={error} /></Screen>;
  const owner = group.owner_id === me?.id;
  return (
    <Screen>
      <Heading text={group.name} />
      <Message error text={error} />
      <Members group={group} owner={owner} change={change} reload={load} {...ask} />
      {owner ? <OwnerControls group={group} friends={friends} change={change} reload={load} {...ask} /> : <Leave group={group} me={me!.id} change={change} {...ask} />}
      <Results sessions={sessions} stats={stats} />
    </Screen>
  );
}

/** The Group's Sessions, then their stats once there are any. */
function Results({ sessions, stats }: { sessions: Session[] | null; stats: GroupStats | null }) {
  return (
    <>
      <Heading text="Results" />
      {sessions?.length === 0 && <Message text="No sessions in this group yet." />}
      {sessions && <SessionCards sessions={sessions} />}
      {stats && stats.all.sessions > 0 && (
        <>
          <Heading text="Stats" />
          <GroupStatsView stats={stats} />
        </>
      )}
    </>
  );
}

type Ask = { confirm: Confirm; setConfirm: (c: Confirm) => void };

function ConfirmRow({ text, title, run, setConfirm }: { text: string; title: string; run: () => void; setConfirm: Ask["setConfirm"] }) {
  return (
    <>
      <Message text={text} />
      <Button title={title} onPress={run} />
      <Button secondary title="Cancel" onPress={() => setConfirm(null)} />
    </>
  );
}

/** The members, the owner marked; the owner can remove the others. */
function Members({ group, owner, change, reload, confirm, setConfirm }: { group: Group; owner: boolean; change: Change; reload: () => void } & Ask) {
  const remove = async (m: Member) => (await change(`/groups/${group.id}/members/${m.id}`, { method: "DELETE" }, "Could not remove the member. Try again.")) && reload();
  return (
    <>
      <Heading text="Members" />
      {group.members.map((m) => {
        const removable = owner && m.id !== group.owner_id;
        return (
          <Fragment key={m.id}>
            <Text>{m.display_name}{m.id === group.owner_id ? " (owner)" : ""}</Text>
            {removable && confirm === m && <ConfirmRow text={`Remove ${m.display_name} from ${group.name}?`} title="Confirm remove" run={() => remove(m)} setConfirm={setConfirm} />}
            {removable && confirm !== m && <Button secondary title={`Remove ${m.display_name}`} onPress={() => setConfirm(m)} />}
          </Fragment>
        );
      })}
    </>
  );
}

/** Adding Friends, renaming and deleting: the owner's part of the page. */
function OwnerControls({ group, friends, change, reload, confirm, setConfirm }: { group: Group; friends: Member[]; change: Change; reload: () => void } & Ask) {
  const [adding, setAdding] = useState("");
  const [name, setName] = useState(group.name);
  const addable = friends.filter((f) => !group.members.some((m) => m.id === f.id));
  const path = `/groups/${group.id}`;

  async function add() {
    if (!(await change(`${path}/members`, { method: "POST", body: JSON.stringify({ user_id: adding }) }, "Could not add the friend. Try again."))) return;
    setAdding("");
    reload();
  }
  const rename = async () => (await change(path, { method: "PATCH", body: JSON.stringify({ name }) }, "Could not rename the group. Try again.")) && reload();
  const destroy = async () => (await change(path, { method: "DELETE" }, "Could not delete the group. Try again.")) && router.replace("/groups");

  return (
    <>
      {addable.length === 0 && <Message text="All your friends are in this group." />}
      {addable.length > 0 && (
        <>
          <Select label="Add a friend" value={adding} options={[{ value: "", label: "Choose a friend" }, ...addable.map((f) => ({ value: f.id, label: f.display_name }))]} onChange={setAdding} />
          <Button title="Add" onPress={add} disabled={!adding} />
        </>
      )}
      <Heading text="Group" />
      <Field label="Group name" maxLength={50} value={name} onChangeText={setName} />
      <Button secondary title="Rename" onPress={rename} disabled={!name.trim() || name.trim() === group.name} />
      {confirm === "delete"
        ? <ConfirmRow text="Delete the group? Its sessions stay with whoever recorded them." title="Confirm delete" run={destroy} setConfirm={setConfirm} />
        : <Button secondary title="Delete group" onPress={() => setConfirm("delete")} />}
    </>
  );
}

/** A member who is not the owner can only leave. */
function Leave({ group, me, change, confirm, setConfirm }: { group: Group; me: string; change: Change } & Ask) {
  const leave = async () => (await change(`/groups/${group.id}/members/${me}`, { method: "DELETE" }, "Could not leave the group. Try again.")) && router.replace("/groups");
  return confirm === "leave"
    ? <ConfirmRow text={`Leave ${group.name}? You will stop seeing sessions others record in it.`} title="Confirm leave" run={leave} setConfirm={setConfirm} />
    : <Button secondary title="Leave group" onPress={() => setConfirm("leave")} />;
}
