import {
  type League,
  type Player,
  type Scenario,
  type Snapshot,
  type Team,
  effectiveOwnership,
  isKept,
} from "./model";

// Display/query helpers only. Never infer pricing or contract policy from a label.
export type PlayerRow = { player: Player; team: Team; elite: boolean; kept: boolean };
export type RosterStatus = "rostered" | "free-agent";
export function playerRosterStatus(row: PlayerRow): RosterStatus {
  return row.player.yahooRostered === false || !row.team.teamId ? "free-agent" : "rostered";
}
export type PlayerFilters = {
  rosterStatus: RosterStatus[];
  search: string;
  teamId: string;
  position: string;
  elite: "all" | "elite" | "other";
  keeper: "all" | "kept" | "not-kept";
  contract: "all" | "locked" | "unlocked";
  eligibility: "all" | "eligible" | "ineligible";
  sort: "points" | "name" | "cost" | "rank";
};
export const defaultPlayerFilters = (): PlayerFilters => ({
  rosterStatus: ["rostered", "free-agent"],
  search: "",
  teamId: "",
  position: "",
  elite: "all",
  keeper: "all",
  contract: "all",
  eligibility: "all",
  sort: "points",
});

export function normalizePlayerName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("en-US")
    .replace(/['’‘`.]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}
export function positivePositionRank(p: Player): number | undefined {
  return p.positionRank !== undefined && p.positionRank > 0 ? p.positionRank : undefined;
}
export function isElitePlayer(p: Player, league: League): boolean {
  const cutoffs: Record<string, number> = {
    QB: league.qbEliteRank,
    RB: league.rbEliteRank,
    WR: league.wrEliteRank,
    TE: league.teEliteRank,
  };
  const rank = positivePositionRank(p);
  return rank !== undefined && rank <= (cutoffs[p.position] ?? 0);
}
export function playerRows(s: Snapshot, scenario: Scenario): PlayerRow[] {
  const owners = effectiveOwnership(s, scenario);
  const teams = new Map(s.teams.map((t) => [t.teamId, t]));
  return s.players.map((player) => ({
    player,
    // Retained Yahoo history has no fantasy team and never spends a team budget.
    team: teams.get(owners.get(player.playerId)!) ?? { teamId: "", teamName: "Free Agent", budgetAdjustment: 0, keeperSpend: 0, keeperCount: 0, remainingBudget: 0 },
    elite: isElitePlayer(player, s.league),
    kept: isKept(player, scenario),
  }));
}
const textOrder = (a: string, b: string) => a.localeCompare(b, "en-US");
// Missing points and unranked (including rank 0) are always last, not tied with zero.
const numberOrder = (a: number | undefined, b: number | undefined, descending = false) => {
  if (a === undefined) {
    return b === undefined ? 0 : 1;
  }
  if (b === undefined) {
    return -1;
  }
  return descending ? b - a : a - b;
};
export function filterAndSortPlayers(rows: readonly PlayerRow[], f: PlayerFilters): PlayerRow[] {
  const terms = normalizePlayerName(f.search).split(/\s+/).filter(Boolean);
  return rows
    .filter((row) => {
      const { player: p, team, elite, kept } = row;
      const name = normalizePlayerName(p.playerName);
      return (
        f.rosterStatus.includes(playerRosterStatus(row)) &&
        terms.every((term) => name.includes(term)) &&
        (!f.teamId || team.teamId === f.teamId) &&
        (!f.position || p.position === f.position) &&
        (f.elite === "all" || (f.elite === "elite" ? elite : !elite)) &&
        (f.keeper === "all" || (f.keeper === "kept" ? kept : !kept)) &&
        (f.contract === "all" || (f.contract === "locked" ? p.underContract : !p.underContract)) &&
        (f.eligibility === "all" ||
          (f.eligibility === "eligible" ? p.keeperEligible : !p.keeperEligible))
      );
    })
    .sort((a, b) => {
      const pa = a.player;
      const pb = b.player;
      const primary =
        f.sort === "points"
          ? numberOrder(pa.fantasyPoints, pb.fantasyPoints, true)
          : f.sort === "cost"
            ? numberOrder(
                pa.keeperEligible ? pa.keeperCost : undefined,
                pb.keeperEligible ? pb.keeperCost : undefined,
              )
            : f.sort === "rank"
              ? numberOrder(positivePositionRank(pa), positivePositionRank(pb))
              : 0;
      return (
        primary ||
        textOrder(normalizePlayerName(pa.playerName), normalizePlayerName(pb.playerName)) ||
        textOrder(pa.playerName, pb.playerName) ||
        textOrder(pa.playerId, pb.playerId)
      );
    });
}
export function paginatePlayers<T>(rows: readonly T[], requestedPage: number, pageSize: 25 | 50) {
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const page = Math.max(1, Math.min(totalPages, Math.floor(requestedPage) || 1));
  const offset = (page - 1) * pageSize;
  return {
    items: rows.slice(offset, offset + pageSize),
    page,
    totalPages,
    start: rows.length ? offset + 1 : 0,
    end: Math.min(offset + pageSize, rows.length),
  };
}
