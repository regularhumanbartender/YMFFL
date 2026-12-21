import { type PlayerRow, playerRosterStatus, positivePositionRank } from "./players";

type Cell = string | number | undefined;
const yesNo = (value: boolean) => (value ? "Yes" : "No");
const columns: [string, (row: PlayerRow) => Cell][] = [
  ["Player", (r) => r.player.playerName],
  ["Position", (r) => r.player.position],
  ["Current team", (r) => r.team.teamName],
  ["Roster status", (r) => (playerRosterStatus(r) === "rostered" ? "Rostered" : "Free agent")],
  [
    "Fantasy points",
    (r) =>
      r.player.fantasyPoints === undefined
        ? undefined
        : Math.round(r.player.fantasyPoints * 100) / 100,
  ],
  ["Position rank", (r) => positivePositionRank(r.player)],
  ["Elite", (r) => yesNo(r.elite)],
  ["Prior price", (r) => r.player.auctionValue],
  ["Keeper cost", (r) => r.player.keeperCost],
  ["Contract", (r) => r.player.contractLabel],
  ["Locked price", (r) => yesNo(r.player.underContract)],
  ["Manual cost", (r) => yesNo(r.player.overrideEnabled)],
  ["Eligible to keep", (r) => yesNo(r.player.keeperEligible)],
  ["Kept", (r) => yesNo(r.kept)],
];
function csvCell(value: Cell): string {
  if (value === undefined) {
    return "";
  }
  if (typeof value === "number") {
    return String(value);
  }
  // Text that a spreadsheet would run as a formula is kept as text.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}
export function playersCsv(rows: readonly PlayerRow[]): string {
  return [
    columns.map(([label]) => csvCell(label)),
    ...rows.map((row) => columns.map(([, read]) => csvCell(read(row)))),
  ]
    .map((cells) => cells.join(",") + "\r\n")
    .join("");
}
export function playersCsvFilename(season: number, simulation: boolean): string {
  return `ymffl-players-${season - 1}-${String(season).slice(-2)}${simulation ? "-what-if" : ""}.csv`;
}
export function downloadPlayersCsv(rows: readonly PlayerRow[], filename: string): void {
  // The byte-order mark makes Excel read accented names as UTF-8.
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", playersCsv(rows)], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
