import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import Groups from "../src/app/(app)/groups";
import GroupDetail from "../src/app/(app)/groups/[id]";
import { api, useAuth } from "../src/auth";
import { router as mockRouter } from "expo-router";

jest.mock("../src/auth", () => ({ useAuth: jest.fn(), api: jest.fn() }));
jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: () => ({ id: "g1" }),
  useFocusEffect: (cb: () => void) => require("react").useEffect(cb, []),
}));
const mockLive: Record<string, () => void> = {};
jest.mock("../src/live", () => ({ useLive: (type: string, cb: () => void) => { mockLive[type] = cb; } }));

const ada = { id: "u1", display_name: "Ada" };
const bo = { id: "u2", display_name: "Bo" };
const cy = { id: "u3", display_name: "Cy" };
const tuesday = { id: "g1", name: "Tuesday", owner_id: "u1", members: [ada, bo] };

type Routes = Record<string, unknown>;
/** Answers each `METHOD path` (or just `path` for GET) from `routes`; anything else succeeds with no body. */
function serve(routes: Routes) {
  (api as jest.Mock).mockImplementation(async (path: string, _t: string, init?: { method?: string }) => {
    const key = init?.method && init.method !== "GET" ? `${init.method} ${path}` : path;
    const body = routes[key];
    const status = typeof body === "number" ? body : init?.method === "POST" ? 201 : init?.method === "DELETE" ? 204 : 200;
    return { ok: status < 300, status, json: async () => body, text: async () => String(body) };
  });
}
const calls = () => (api as jest.Mock).mock.calls.map(([p, , i]) => `${i?.method ?? "GET"} ${p}`);
const as = (id: string) => (useAuth as jest.Mock).mockReturnValue({ session: { access_token: "t" }, me: { id } });

beforeEach(() => {
  jest.clearAllMocks();
  as("u1");
});

test("lists your groups and creates one", async () => {
  serve({ "/groups": [] });
  await render(<Groups />);
  expect(await screen.findByText("No groups yet. Make one and add your friends.")).toBeTruthy();
  await fireEvent.press(screen.getByText("New group"));
  await fireEvent.changeText(screen.getByLabelText("Group name"), "Tuesday");
  serve({ "/groups": [tuesday], "POST /groups": tuesday });
  await fireEvent.press(screen.getByText("Create"));
  await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/groups/g1"));
  expect(JSON.parse((api as jest.Mock).mock.calls.find(([p, , i]) => p === "/groups" && i?.method === "POST")[2].body)).toEqual({ name: "Tuesday" });
});

test("a group in the list shows its members and opens", async () => {
  serve({ "/groups": [tuesday] });
  await render(<Groups />);
  await fireEvent.press(await screen.findByLabelText("Tuesday, Ada, Bo"));
  expect(mockRouter.push).toHaveBeenCalledWith("/groups/g1");
});

test("the owner adds a friend, removes a member, renames and deletes", async () => {
  serve({ "/groups/g1": tuesday, "/friends": [bo, cy], "/sessions?group=g1": [] });
  await render(<GroupDetail />);
  expect(await screen.findByText("Bo")).toBeTruthy();
  // Only friends not yet in the group are offered.
  await fireEvent(screen.getByLabelText("Add a friend"), "valueChange", "u3");
  await fireEvent.press(screen.getByText("Add"));
  await fireEvent.press(screen.getByText("Remove Bo"));
  await fireEvent.press(screen.getByText("Confirm remove"));
  await fireEvent.changeText(screen.getByLabelText("Group name"), "Wednesday");
  await fireEvent.press(screen.getByText("Rename"));
  await fireEvent.press(screen.getByText("Delete group"));
  await fireEvent.press(screen.getByText("Confirm delete"));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/groups"));
  expect(calls()).toEqual(expect.arrayContaining(["POST /groups/g1/members", "DELETE /groups/g1/members/u2", "PATCH /groups/g1", "DELETE /groups/g1"]));
  expect(screen.queryByText("Remove Ada")).toBeNull();
});

const oneRoot = { sessions: 1, wins: 1, minutes: 0, last_played: "2026-11-20", games: [{ id: "root", name: "Root", sessions: 1, wins: 1, fields: [] }], months: [{ month: "2026-11", sessions: 1 }] };
const tuesdayStats = { all: oneRoot, members: [{ ...ada, stats: oneRoot }, { ...bo, stats: { ...oneRoot, wins: 0 } }] };

test("a member sees the group, its results and its stats, and can leave but not manage it", async () => {
  as("u2");
  serve({ "/groups/g1": tuesday, "/friends": [], "/sessions?group=g1": [{ id: "s1", played_on: "2026-11-20", game_name: "Root", winners: ["Ada"], group_name: "Tuesday", recorder_id: "u1", recorded_by: "Ada" }], "/groups/g1/stats": tuesdayStats });
  await render(<GroupDetail />);
  expect(await screen.findByLabelText("Root, 2026-11-20, won by Ada")).toBeTruthy();
  expect(screen.getByText("Stats")).toBeTruthy();
  expect(screen.getByLabelText("Ada: 1 played · 1 won (100%)")).toBeTruthy();
  expect(screen.queryByText("Delete group")).toBeNull();
  expect(screen.queryByLabelText("Add a friend")).toBeNull();
  expect(screen.queryByText("Remove Ada")).toBeNull();
  await fireEvent.press(screen.getByText("Leave group"));
  await fireEvent.press(screen.getByText("Confirm leave"));
  await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/groups"));
  expect(calls()).toContain("DELETE /groups/g1/members/u2");
});

test("live changes reload the group", async () => {
  const noStats = { all: { ...oneRoot, sessions: 0 }, members: [] };
  serve({ "/groups/g1": tuesday, "/friends": [], "/sessions?group=g1": [], "/groups/g1/stats": noStats });
  await render(<GroupDetail />);
  await screen.findByText("Bo");
  // No stats until the Group has played.
  expect(screen.queryByText("Stats")).toBeNull();
  serve({ "/groups/g1": { ...tuesday, name: "Renamed" }, "/friends": [], "/sessions?group=g1": [] });
  await act(async () => mockLive.groups());
  expect(await screen.findByText("Renamed")).toBeTruthy();
  expect(calls().filter((c) => c === "GET /groups/g1/stats")).toHaveLength(2);
});

test("the server's reason for a refused change is shown, and a group that is gone sends you back", async () => {
  serve({ "/groups/g1": tuesday, "/friends": [cy], "/sessions?group=g1": [], "POST /groups/g1/members": 422 });
  await render(<GroupDetail />);
  await fireEvent(await screen.findByLabelText("Add a friend"), "valueChange", "u3");
  await fireEvent.press(screen.getByText("Add"));
  expect(await screen.findByText("422")).toBeTruthy();
  serve({ "/groups/g1": 404 });
  await act(async () => mockLive.groups());
  expect(mockRouter.replace).toHaveBeenCalledWith("/groups");
});

test("a group that cannot be loaded says so", async () => {
  serve({ "/groups/g1": 500, "/sessions?group=g1": [] });
  await render(<GroupDetail />);
  expect(await screen.findByText("Could not load the group. Try again.")).toBeTruthy();
});
