import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import MyStats from "../src/app/(app)/stats";
import { GroupStatsView, slices, Stats, StatsView } from "../src/components/stats";
import { api, useAuth } from "../src/auth";

jest.mock("../src/auth", () => ({ useAuth: jest.fn(), api: jest.fn() }));
jest.mock("expo-router", () => ({ useFocusEffect: (cb: () => void) => require("react").useEffect(cb, []) }));
const mockLive: Record<string, () => void> = {};
jest.mock("../src/live", () => ({ useLive: (type: string, cb: () => void) => { mockLive[type] = cb; } }));

const root = {
  id: "root", name: "Root", sessions: 3, wins: 2,
  fields: [
    { type: "tally", key: "faction", label: "faction", options: [{ id: "marquise_de_cat", label: "Marquise de Cat", plays: 2, wins: 2 }, { id: "vagabond", label: "Vagabond", plays: 1, wins: 0 }] },
    { type: "number", key: "score", label: "score", average: 24.333, best: 30 },
  ],
};
const okc = { id: "old-kings-crown", name: "Old King's Crown", sessions: 1, wins: 0, fields: [{ type: "tally", key: "house", label: "house", options: [{ id: "h", label: "House Hart", plays: 1, wins: 0 }] }] };
const mine: Stats = { sessions: 4, wins: 2, minutes: 90, last_played: "2026-12-05", games: [root, okc] as Stats["games"], months: [{ month: "2026-11", sessions: 1 }, { month: "2026-12", sessions: 3 }] };
const none: Stats = { sessions: 0, wins: 0, minutes: 0, last_played: null, games: [], months: [] };

function serve(body: unknown, ok = true) {
  (api as jest.Mock).mockResolvedValue({ ok, status: ok ? 200 : 500, json: async () => body });
}

beforeEach(() => {
  jest.clearAllMocks();
  (useAuth as jest.Mock).mockReturnValue({ session: { access_token: "t" }, me: { id: "u1" } });
});

test("shows your totals, each game, the months and the chosen game's own stats", async () => {
  serve(mine);
  await render(<MyStats />);
  expect(await screen.findByText("Sessions played: 4")).toBeTruthy();
  expect(screen.getByText("Wins: 2 (50%)")).toBeTruthy();
  expect(screen.getByText("Most played: Root")).toBeTruthy();
  expect(screen.getByText("Last played: 2026-12-05")).toBeTruthy();
  expect(screen.getByText("Time played: 1 h 30 min")).toBeTruthy();
  expect(screen.getByLabelText("Root: 3 played · 2 won (67%)")).toHaveAccessibilityValue({ min: 0, max: 100, now: 67 });
  expect(screen.getByText("Root 75%")).toBeTruthy();
  expect(screen.getByLabelText("Dec 26: 3")).toHaveStyle({ height: 80 });
  expect(screen.getByLabelText("Nov 26: 1")).toHaveStyle({ height: 80 / 3 });
  expect(screen.getByText("Faction")).toBeTruthy();
  expect(screen.getByLabelText("Marquise de Cat: 2 played · 2 won (100%)")).toHaveAccessibilityValue({ now: 100 });
  expect(screen.getByLabelText("Vagabond: 1 played · 0 won (0%)")).toHaveAccessibilityValue({ now: 50 });
  expect(screen.getByText("Score: average 24.3, best 30")).toBeTruthy();
  await fireEvent(screen.getByLabelText("Game"), "onValueChange", "old-kings-crown");
  expect(screen.getByLabelText("House Hart: 1 played · 0 won (0%)")).toBeTruthy();
  expect(screen.queryByText("Faction")).toBeNull();
});

test("says what counts when there is nothing yet, and refetches on live changes", async () => {
  serve(none);
  await render(<MyStats />);
  expect(await screen.findByText(/No sessions to count yet/)).toBeTruthy();
  serve(mine);
  mockLive.sessions();
  expect(await screen.findByText("Sessions played: 4")).toBeTruthy();
  serve(none);
  mockLive.groups();
  await waitFor(() => expect(screen.queryByText("Sessions played: 4")).toBeNull());
});

test("says when the stats cannot load", async () => {
  serve(null, false);
  await render(<MyStats />);
  expect(await screen.findByText("Could not load your stats.")).toBeTruthy();
});

test("a group's stats show every member, and narrow to one member", async () => {
  const all: Stats = { ...mine, wins: 4 };
  const bo: Stats = { ...mine, sessions: 1, wins: 0, games: [okc] as Stats["games"] };
  const members = [{ id: "u1", display_name: "Ada", stats: mine }, { id: "u2", display_name: "Bo", stats: bo }, { id: "u3", display_name: "Cy", stats: none }];
  await render(<GroupStatsView stats={{ all, members }} />);
  expect(screen.getByLabelText("Ada: 4 played · 2 won (50%)")).toHaveAccessibilityValue({ now: 50 });
  expect(screen.getByLabelText("Cy: 0 played · 0 won (0%)")).toHaveAccessibilityValue({ now: 0 });
  // A whole Group's games are compared by how often they were played.
  expect(screen.getByLabelText("Root: 3 played")).toHaveAccessibilityValue({ now: 100 });
  expect(screen.getByLabelText("Old King's Crown: 1 played")).toHaveAccessibilityValue({ now: 33 });
  expect(screen.queryByText(/^Wins/)).toBeNull();
  await fireEvent(screen.getByLabelText("Player"), "onValueChange", "u2");
  expect(screen.getByText("Wins: 0 (0%)")).toBeTruthy();
  expect(screen.getByText("Most played: Old King's Crown")).toBeTruthy();
  expect(screen.queryByLabelText("Ada: 4 played · 2 won (50%)")).toBeNull();
});

test("leaves out time played when no session had a duration", async () => {
  await render(<StatsView stats={{ ...mine, minutes: 0 }} empty="" />);
  expect(screen.getByText("Sessions played: 4")).toBeTruthy();
  expect(screen.queryByText(/Time played/)).toBeNull();
  await render(<StatsView stats={{ ...mine, minutes: 1 }} empty="" />);
  expect(screen.getByText("Time played: 1 min")).toBeTruthy();
});

test("the pie is sized to fit", async () => {
  await render(<StatsView stats={mine} empty="" />);
  const pie = screen.getByLabelText("Sessions by game");
  expect(pie).toHaveProp("width", 120);
  expect(pie).toHaveProp("height", 120);
});

test("pie slices are each count's share, clockwise from the top; a big one takes the long way round, and a whole pie is a circle", () => {
  expect(slices([1, 3], 10)).toEqual(["M10,10 L10,0 A10,10 0 0 1 20,10 Z", "M10,10 L20,10 A10,10 0 1 1 10,0 Z"]);
  expect(slices([2, 2], 10)).toEqual(["M10,10 L10,0 A10,10 0 0 1 10,20 Z", "M10,10 L10,20 A10,10 0 0 1 10,0 Z"]);
  expect(slices([5], 10)).toEqual(["M10,0 A10,10 0 1 1 10,20 A10,10 0 1 1 10,0 Z"]);
});
