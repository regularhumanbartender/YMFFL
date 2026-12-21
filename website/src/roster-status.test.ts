import { describe, expect, it } from "vitest";
import fixture from "./demo-2027.fixture.json";
import { budgets, emptyScenario, snapshotSchema } from "./model";
import { defaultPlayerFilters, filterAndSortPlayers, paginatePlayers, playerRosterStatus, playerRows } from "./players";

function publication() {
  const s = snapshotSchema.parse(fixture);
  const source = s.players.find(p => p.keeperEligible)!;
  s.players.push({ ...source, playerId: "test-free-agent", playerName: "Test Free Agent", teamId: "", yahooRostered: false, isKeeper: false });
  return snapshotSchema.parse(s);
}
describe("roster-status multi-select", () => {
  it("includes every rostered and free-agent player by default and clears to both groups", () => {
    const s = publication();
    const rows = playerRows(s, emptyScenario());
    expect(filterAndSortPlayers(rows, defaultPlayerFilters())).toHaveLength(s.players.length);
    expect(defaultPlayerFilters().rosterStatus).toEqual(["rostered", "free-agent"]);
    expect(defaultPlayerFilters().rosterStatus).not.toBe(defaultPlayerFilters().rosterStatus);
    expect(rows.find(r => r.player.playerId === "test-free-agent")?.team.teamName).toBe("Free Agent");
  });
  it("supports rostered only, free agents only, both, and neither without losing records", () => {
    const rows = playerRows(publication(), emptyScenario());
    const base = defaultPlayerFilters();
    const rostered = filterAndSortPlayers(rows, { ...base, rosterStatus: ["rostered"] });
    const free = filterAndSortPlayers(rows, { ...base, rosterStatus: ["free-agent"] });
    expect(rostered.length + free.length).toBe(rows.length);
    expect(free.map(r => r.player.playerId)).toEqual(["test-free-agent"]);
    expect(rostered.every(r => playerRosterStatus(r) === "rostered")).toBe(true);
    expect(filterAndSortPlayers(rows, { ...base, rosterStatus: [] })).toEqual([]);
  });
  it("combines status with search, position and team filters", () => {
    const rows = playerRows(publication(), emptyScenario());
    const f = { ...defaultPlayerFilters(), rosterStatus: ["free-agent"] as Array<"free-agent">, search: "test free" };
    expect(filterAndSortPlayers(rows, f)).toHaveLength(1);
    expect(filterAndSortPlayers(rows, { ...f, teamId: "not-a-free-agent-team" })).toHaveLength(0);
    expect(filterAndSortPlayers(rows, { ...f, position: "unmatched-position" })).toHaveLength(0);
  });
  it("keeps every player reachable across all result pages, with no budget or source mutations", () => {
    const s = publication();
    const before = JSON.stringify(s);
    const rows = filterAndSortPlayers(playerRows(s, emptyScenario()), defaultPlayerFilters());
    const ids: string[] = [];
    for (let page = 1; page <= paginatePlayers(rows, 1, 25).totalPages; page++) {
      ids.push(...paginatePlayers(rows, page, 25).items.map(r => r.player.playerId));
    }
    expect(new Set(ids)).toEqual(new Set(s.players.map(p => p.playerId)));
    expect(ids.length).toBe(s.players.length);
    expect(budgets(s, emptyScenario())).toEqual(budgets({ ...s, players: s.players.filter(p => p.playerId !== "test-free-agent") }, emptyScenario()));
    expect(JSON.stringify(s)).toBe(before);
  });
  it("treats legacy players with a team and no roster flag as rostered", () => {
    const s = snapshotSchema.parse(fixture);
    expect(playerRows(s, emptyScenario()).every(r => playerRosterStatus(r) === "rostered")).toBe(true);
  });
});
