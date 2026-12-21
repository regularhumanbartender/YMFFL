import { describe, expect, it } from "vitest";
import fixture from "./demo-2027.fixture.json";
import { emptyScenario, snapshotSchema } from "./model";
import { playerRows } from "./players";
import { playersCsv, playersCsvFilename } from "./playersCsv";

const rows = () => playerRows(snapshotSchema.parse(fixture), emptyScenario());

describe("players CSV", () => {
  it("writes a header and one line per given row, in the given order", () => {
    const input = rows().reverse();
    const lines = playersCsv(input).trimEnd().split("\r\n");
    expect(lines).toHaveLength(input.length + 1);
    expect(lines[0]).toBe(
      "Player,Position,Current team,Roster status,Fantasy points,Position rank,Elite,Prior price,Keeper cost,Contract,Locked price,Manual cost,Eligible to keep,Kept",
    );
    expect(lines[1].startsWith(input[0].player.playerName)).toBe(true);
    expect(playersCsv([]).trimEnd().split("\r\n")).toHaveLength(1);
  });
  it("quotes special characters, blocks formulas and leaves missing numbers blank", () => {
    const [row] = rows();
    const player = {
      ...row.player,
      playerName: 'Smith, "Ace" Jr.',
      position: "WR",
      contractLabel: "=1+1",
      fantasyPoints: undefined,
      positionRank: 0,
      auctionValue: 1234,
    };
    const line = playersCsv([{ ...row, player, team: { ...row.team, teamName: "Team" } }]).split(
      "\r\n",
    )[1];
    expect(line.startsWith('"Smith, ""Ace"" Jr.",WR,Team,Rostered,,,')).toBe(true);
    expect(line).toContain(",1234,");
    expect(line).toContain(",'=1+1,");
  });
  it("keeps a negative score numeric", () => {
    const [row] = rows();
    expect(playersCsv([{ ...row, player: { ...row.player, fantasyPoints: -2.504 } }])).toContain(
      ",-2.5,",
    );
  });
  it("names the file for its cycle and mode", () => {
    expect(playersCsvFilename(2027, false)).toBe("ymffl-players-2026-27.csv");
    expect(playersCsvFilename(2027, true)).toBe("ymffl-players-2026-27-what-if.csv");
  });
});
