import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import Results from "../src/app/(app)/results";
import { api, useAuth } from "../src/auth";

jest.mock("../src/auth", () => ({ useAuth: jest.fn(), api: jest.fn(), auth: { signOut: jest.fn() } }));
const mockLive: Record<string, () => void> = {};
jest.mock("../src/live", () => ({ useLive: (type: string, cb: () => void) => { mockLive[type] = cb; } }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  // Like the real hook: runs again when the callback changes.
  useFocusEffect: (cb: () => void) => require("react").useEffect(cb, [cb]),
}));

const root = { id: "s1", game: "root", played_on: "2026-11-20", notes: null, duration_minutes: null, players: ["Ada", "Bo"], game_name: "Root", winners: ["Ada"], details: { setup: [], players: [] },
  result: { map: "autumn", deck: "standard", landmarks: [], victory: "points", players: { Ada: { faction: "lizard_cult", score: 30, winner: true, partner: null }, Bo: { faction: "vagabond", score: 3, winner: false, partner: null } } } };

const groups = [{ id: "g1", name: "Tuesday", owner_id: "me", members: [] }];

/** Answers /groups with `groups` and /sessions with `list`. */
function sessions(list: unknown[]) {
  (api as jest.Mock).mockImplementation(async (path: string) => ({ ok: true, json: async () => (path === "/groups" ? groups : list) }));
}

beforeEach(() => {
  (useAuth as jest.Mock).mockReturnValue({ session: { access_token: "t" }, me: { id: "me", display_name: "Ada" } });
  sessions([]);
});

test("shows the empty state", async () => {
  await render(<Results />);
  expect(await screen.findByText("No sessions yet.")).toBeTruthy();
});

test("lists recorded sessions with their winners", async () => {
  sessions([root]);
  await render(<Results />);
  expect(await screen.findByLabelText("Root, 2026-11-20, won by Ada")).toBeTruthy();
  expect(screen.getByText("Root")).toBeTruthy();
  expect(screen.getByText("2026-11-20")).toBeTruthy();
  expect(screen.getByText("Ada")).toBeTruthy();
});

test("cards show the group and who recorded the session", async () => {
  sessions([
    { ...root, id: "a", group_id: "g1", group_name: "Tuesday", recorder_id: "u2", recorded_by: "Bo" },
    { ...root, id: "b", group_id: null, group_name: null, recorder_id: "me", recorded_by: "Ada" },
    { ...root, id: "c", group_id: "g1", group_name: "Tuesday", recorder_id: null, recorded_by: null },
  ]);
  await render(<Results />);
  expect(await screen.findByText("Tuesday · Recorded by Bo")).toBeTruthy();
  expect(screen.getByText("Recorded by you")).toBeTruthy();
  expect(screen.getByText("Tuesday · Recorded by deleted player")).toBeTruthy();
});

test("the filter asks for one group's sessions, or those in no group, and live changes refetch", async () => {
  await render(<Results />);
  await fireEvent(await screen.findByLabelText("Show"), "valueChange", "g1");
  await waitFor(() => expect(api).toHaveBeenLastCalledWith("/sessions?group=g1", "t"));
  await fireEvent(screen.getByLabelText("Show"), "valueChange", "none");
  await waitFor(() => expect(api).toHaveBeenLastCalledWith("/sessions?group=none", "t"));
  (api as jest.Mock).mockClear();
  await act(async () => mockLive.sessions());
  expect(api).toHaveBeenCalledWith("/sessions?group=none", "t");
});
