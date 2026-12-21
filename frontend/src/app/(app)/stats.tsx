import { useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { api, useAuth } from "../../auth";
import { Stats, StatsView } from "../../components/stats";
import { Message, Screen } from "../../components/ui";
import { useLive } from "../../live";

/** The User's own stats: the Sessions they are a linked Player in. */
export default function MyStats() {
  const { session } = useAuth();
  const token = session!.access_token;
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    api("/stats", token)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s) => {
        setStats(s);
        setError(null);
      })
      .catch(() => setError("Could not load your stats."));
  }, [token]);
  useFocusEffect(load);
  useLive("sessions", load);
  // Leaving a Group hides its Sessions, and so their stats.
  useLive("groups", load);
  return (
    <Screen>
      {stats && <StatsView stats={stats} empty="No sessions to count yet. A session counts once you are picked as one of its players." />}
      <Message error text={error} />
    </Screen>
  );
}
