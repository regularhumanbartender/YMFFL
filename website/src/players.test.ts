import { describe, expect, it } from "vitest";
import fixture from "./demo.fixture.json";
import { type Player, type Snapshot, emptyScenario, keeperCost, snapshotSchema } from "./model";
import {
  defaultPlayerFilters,
  filterAndSortPlayers,
  isElitePlayer,
  normalizePlayerName,
  paginatePlayers,
  playerRows,
  positivePositionRank,
} from "./players";

// Every variant remains a valid, internally reconciled publication. Never change public JSON.
function snapshot(overrides: Record<string, Partial<Player>> = {}): Snapshot {
  const s = snapshotSchema.parse(fixture);
  s.players = s.players.map((p) => {
    const next = { ...p, ...overrides[p.playerId] };
    return { ...next, keeperCost: keeperCost(next, s.league) };
  });
  s.teams = s.teams.map((t) => {
    const kept = s.players.filter((p) => p.teamId === t.teamId && p.isKeeper);
    const spend = kept.reduce((n, p) => n + p.keeperCost, 0);
    return {
      ...t,
      keeperSpend: spend,
      keeperCount: kept.length,
      remainingBudget: s.league.baseBudget + t.budgetAdjustment - spend,
    };
  });
  return snapshotSchema.parse(s);
}
const ids = (rows: ReturnType<typeof playerRows>) => rows.map((row) => row.player.playerId);
const browse = (s: Snapshot, filters = {}) =>
  filterAndSortPlayers(playerRows(s, emptyScenario()), { ...defaultPlayerFilters(), ...filters });
function freeze<T>(value: T): T {
  if (value !== null && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
}

describe("league-wide player display helpers", () => {
  it("includes every team independently of any roster selection", () => {
    const s = snapshot();
    const rows = browse(s);
    expect(rows).toHaveLength(s.players.length);
    expect(new Set(rows.map((row) => row.team.teamId))).toEqual(
      new Set(s.teams.map((t) => t.teamId)),
    );
    expect(rows[0].player.playerName).toBe("Joe Burrow"); // Tied top points, name breaks tie.
  });
  it.each([
    ["D’Andre Swift", "dandre swift"],
    ["D'Andre Swift", "dandre swift"],
    ["  T.J. WATT ", "tj watt"],
    ["Odell Beckham Jr.", "odell beckham jr"],
    ["José Smith-Jones", "jose smith jones"],
    ["A‘Name", "aname"],
  ])("normalizes friendly name spelling %s", (name, normalized) => {
    expect(normalizePlayerName(name)).toBe(normalized);
  });
  it("combines name terms case-insensitively, including curly apostrophes", () => {
    const s = snapshot({ "demo-0-0": { playerName: "D’Andre Swift" } });
    for (const search of ["D'ANDRE", "dandre swift", " swift   d’andre "]) {
      expect(ids(browse(s, { search }))).toEqual(["demo-0-0"]);
    }
    expect(browse(s, { search: "Nobody On A Roster" })).toEqual([]);
  });
  it("combines all filters with AND and clear returns a fresh complete default", () => {
    const s = snapshot();
    const filters = {
      ...defaultPlayerFilters(),
      search: " ALLEN ",
      teamId: "team-0",
      position: "QB",
      elite: "elite" as const,
      keeper: "kept" as const,
      contract: "unlocked" as const,
      eligibility: "eligible" as const,
    };
    const rows = playerRows(s, emptyScenario());
    expect(ids(filterAndSortPlayers(rows, filters))).toEqual(["demo-0-0"]);
    expect(filterAndSortPlayers(rows, { ...filters, teamId: "team-1" })).toEqual([]);
    expect(filterAndSortPlayers(rows, { ...filters, position: "WR" })).toEqual([]);
    const cleared = defaultPlayerFilters();
    expect(filterAndSortPlayers(rows, cleared)).toHaveLength(s.players.length);
    expect(cleared).not.toBe(defaultPlayerFilters());
  });
  it.each([
    ["elite", "elite"],
    ["elite", "other"],
    ["keeper", "kept"],
    ["keeper", "not-kept"],
    ["contract", "locked"],
    ["contract", "unlocked"],
    ["eligibility", "eligible"],
    ["eligibility", "ineligible"],
  ] as const)("filters %s = %s without interpreting labels", (key, value) => {
    const s = snapshot();
    const rows = browse(s, { [key]: value });
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const expected =
        key === "elite"
          ? row.elite
          : key === "keeper"
            ? row.kept
            : key === "contract"
              ? row.player.underContract
              : row.player.keeperEligible;
      expect(expected).toBe(["elite", "kept", "locked", "eligible"].includes(value));
    }
  });
  it("uses underContract and eligibility flags separately, never guesses expired from label", () => {
    const s = snapshot({
      "demo-0-0": { contractLabel: "EXPIRED? source text is not policy", underContract: true },
    });
    expect(ids(browse(s, { contract: "locked", eligibility: "eligible" }))).toContain("demo-0-0");
    expect(ids(browse(s, { eligibility: "ineligible" }))).not.toContain("demo-0-0");
  });
  it("current ownership and keeper filters replay player packages, while baseline stays original", () => {
    const s = snapshot();
    const active = {
      keepers: { "demo-0-0": false },
      trades: [
        {
          id: "move",
          fromTeamId: "team-0",
          toTeamId: "team-1",
          fromPlayerIds: ["demo-0-0"],
          toPlayerIds: [],
          amount: 0,
          cashDirection: "fromTo" as const,
        },
      ],
    };
    const rows = playerRows(s, active);
    const moved = rows.find((r) => r.player.playerId === "demo-0-0")!;
    expect(moved.team.teamId).toBe("team-1");
    expect(moved.kept).toBe(false);
    expect(moved.player).toEqual(s.players[0]);
    expect(
      ids(filterAndSortPlayers(rows, { ...defaultPlayerFilters(), teamId: "team-0" })),
    ).not.toContain("demo-0-0");
    expect(
      ids(
        filterAndSortPlayers(rows, {
          ...defaultPlayerFilters(),
          teamId: "team-1",
          keeper: "not-kept",
        }),
      ),
    ).toContain("demo-0-0");
    expect(playerRows(s, emptyScenario())[0]).toMatchObject({
      team: { teamId: "team-0" },
      kept: true,
    });
  });
});

describe("ranking-only elite, never a cost / ECR inference", () => {
  it.each(["QB", "RB", "WR", "TE"])("uses the snapshot's %s cutoff inclusively", (position) => {
    const s = snapshot();
    const cutoff = {
      QB: s.league.qbEliteRank,
      RB: s.league.rbEliteRank,
      WR: s.league.wrEliteRank,
      TE: s.league.teEliteRank,
    }[position]!;
    const p = { ...s.players[0], position };
    expect(isElitePlayer({ ...p, positionRank: 1 }, s.league)).toBe(true);
    expect(isElitePlayer({ ...p, positionRank: cutoff }, s.league)).toBe(true);
    expect(isElitePlayer({ ...p, positionRank: cutoff + 1 }, s.league)).toBe(false);
    expect(isElitePlayer({ ...p, positionRank: 0 }, s.league)).toBe(false);
    expect(isElitePlayer({ ...p, positionRank: undefined }, s.league)).toBe(false);
  });
  it.each(["K", "DEF", "LB", "", "DL"])("does not mark %s elite even with rank 1", (position) => {
    const s = snapshot();
    expect(isElitePlayer({ ...s.players[0], position, positionRank: 1 }, s.league)).toBe(false);
  });
  it("ignores manual cost, locked price and eligibility when showing ranking-based elite", () => {
    const s = snapshot({
      "demo-0-0": {
        overrideEnabled: true,
        overrideValue: 1,
        underContract: true,
        isKeeper: false,
        keeperEligible: false,
        eligibilityNote: "Expired",
      },
    });
    expect(isElitePlayer(s.players[0], s.league)).toBe(true);
    const expensive = snapshot({
      "demo-0-0": { positionRank: 99, overrideEnabled: true, overrideValue: 999 },
    });
    expect(isElitePlayer(expensive.players[0], expensive.league)).toBe(false);
    expect(isElitePlayer(s.players[0], { ...s.league, qbEliteRank: 0 })).toBe(false);
  });
});

describe("deterministic sorting and bounded pagination", () => {
  it("keeps missing points last, after negative and zero scores", () => {
    const s = snapshot({
      "demo-0-0": { fantasyPoints: undefined },
      "demo-0-1": { fantasyPoints: -10 },
      "demo-0-2": { fantasyPoints: 0 },
    });
    const rows = browse(s, { teamId: "team-0", sort: "points" });
    expect(ids(rows).slice(-3)).toEqual(["demo-0-2", "demo-0-1", "demo-0-0"]);
  });
  it("sorts positive ranks first and treats rank 0 as unranked", () => {
    const s = snapshot({
      "demo-0-0": { positionRank: undefined },
      "demo-0-1": { positionRank: 0 },
    });
    const rows = browse(s, { teamId: "team-0", sort: "rank" });
    expect(ids(rows).slice(-2)).toEqual(["demo-0-0", "demo-0-1"]); // Josh then Saquon
    expect(positivePositionRank(s.players[0])).toBeUndefined();
    expect(positivePositionRank(s.players[1])).toBeUndefined();
  });
  it("sorts by eligible keeper price ascending, with ineligible zero costs last", () => {
    const rows = browse(snapshot(), { sort: "cost" });
    const costs = rows.filter((r) => r.player.keeperEligible).map((r) => r.player.keeperCost);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
    expect(rows[rows.length - 1]?.player.keeperEligible).toBe(false);
  });
  it.each(["name", "points", "cost", "rank"] as const)(
    "breaks %s ties by name then stable ID, not input order",
    (sort) => {
      const s = snapshot({
        "demo-0-1": {
          playerName: "Josh Allen",
          position: "QB",
          positionRank: 1,
          auctionValue: 28,
          fantasyPoints: 370,
        },
      });
      const rows = playerRows(s, emptyScenario());
      const f = { ...defaultPlayerFilters(), sort };
      expect(ids(filterAndSortPlayers(rows, f))).toEqual(
        ids(filterAndSortPlayers([...rows].reverse(), f)),
      );
      const tied = ids(filterAndSortPlayers(rows, f)).filter((id) =>
        ["demo-0-0", "demo-0-1"].includes(id),
      );
      expect(tied).toEqual(["demo-0-0", "demo-0-1"]);
    },
  );
  it("pages a valid 292-player publication without gaps or duplicates, at 25 and 50 rows", () => {
    const s = snapshot();
    while (s.players.length < 292) {
      s.players.push({
        ...s.players[0],
        playerId: `test-only-${s.players.length}`,
        isKeeper: false,
      });
    }
    const rows = browse(snapshotSchema.parse(s));
    for (const size of [25, 50] as const) {
      const totalPages = Math.ceil(292 / size);
      const pages = Array.from({ length: totalPages }, (_, i) =>
        paginatePlayers(rows, i + 1, size),
      );
      expect(pages.flatMap((p) => ids(p.items))).toEqual(ids(rows));
      expect(pages.every((p) => p.items.length <= size)).toBe(true);
      expect(pages[pages.length - 1]).toMatchObject({ page: totalPages, totalPages, end: 292 });
      expect(paginatePlayers(rows, 999, size)).toEqual(pages[pages.length - 1]);
      expect(paginatePlayers(rows, -1, size)).toEqual(pages[0]);
    }
  });
  it("empty results have one empty page and zero row bounds", () => {
    expect(paginatePlayers([], 4, 25)).toEqual({
      items: [],
      page: 1,
      totalPages: 1,
      start: 0,
      end: 0,
    });
  });
  it("never mutates snapshot players, contracts, costs, rules, scenario, or source order", () => {
    const s = freeze(snapshot());
    const active = freeze({ keepers: { "demo-0-0": false }, trades: [] });
    const before = JSON.stringify({ s, active });
    const rows = freeze(playerRows(s, active));
    for (const sort of ["points", "cost", "rank", "name"] as const) {
      const sorted = filterAndSortPlayers(rows, { ...defaultPlayerFilters(), sort });
      paginatePlayers(sorted, 1, 25);
    }
    expect(JSON.stringify({ s, active })).toBe(before);
    expect(snapshotSchema.parse(s)).toEqual(s);
  });
});
