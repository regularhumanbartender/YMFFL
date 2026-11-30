import { type Page, expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { cycleMetadata } from "../website/src/catalog";
import { legacyScenarioKey, scenarioKey, snapshotSchema } from "../website/src/model";

// Fictional, validated test publications only. Never export these or change public/data.
const fixture = (file: string) =>
  snapshotSchema.parse(
    JSON.parse(readFileSync(new URL(`../website/src/${file}`, import.meta.url), "utf8")),
  );
const old = fixture("demo.fixture.json");
const next = fixture("demo-2027.fixture.json");
const older = { ...cycleMetadata(old), file: "demo-2026.0123456789abcdef0123.json" };
const newer = { ...cycleMetadata(next), file: "demo-2027.0123456789abcdef0123.json" };
const manifest = { schemaVersion: 1, defaultLeagueId: "demo-2027", cycles: [newer, older] };
const tab = (page: Page, name: string) => page.getByRole("button", { name, exact: true }).click();
const browse = (page: Page) => tab(page, "Players");
const mode = (page: Page) => page.getByRole("button", { name: /What-if simulator/ }).click();
const selectYear = (page: Page, id: string) =>
  page.getByLabel("Season / keeper cycle").selectOption(id);
const search = (page: Page) => page.getByRole("searchbox", { name: "Search all players" });
const rows = (page: Page) => page.locator(".players-table tbody tr");
const open = (page: Page, name: string) =>
  page.getByRole("button", { name: `View ${name} details`, exact: true });
const modal = (page: Page, name: string) => page.getByRole("dialog", { name, exact: true });
const fact = (page: Page, name: string, label: string) =>
  modal(page, name).getByText(label, { exact: true }).locator("..").locator("dd");
const noOverflow = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
const start = async (page: Page) => {
  await page.goto("./");
  await selectYear(page, "demo-2026");
  await browse(page);
};

let errors: string[];
let external: string[];
let writes: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  external = [];
  writes = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (!request.url().startsWith("http://127.0.0.1:4175/")) external.push(request.url());
    if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method())) writes.push(request.url());
  });
  await page.route("**/data/manifest.json", (route) => route.fulfill({ json: manifest }));
  await page.route(`**/data/${older.file}`, (route) => route.fulfill({ json: old }));
  await page.route(`**/data/${newer.file}`, (route) => route.fulfill({ json: next }));
});
test.afterEach(async ({ page }) => {
  await noOverflow(page);
  expect(errors).toEqual([]);
  expect(external).toEqual([]);
  expect(writes).toEqual([]);
});

test("Players spans every team regardless of Roster selection; all five tabs fit and details navigate to the current roster", async ({
  page,
}) => {
  await page.goto("./");
  await selectYear(page, "demo-2026");
  await page.getByLabel("Select team", { exact: true }).selectOption("team-3");
  await expect(page.locator(".player-row")).toHaveCount(8);
  await browse(page);
  await expect(page.getByRole("status")).toContainText("32 of 32 players · Showing 1–25");
  await expect(rows(page)).toHaveCount(25);
  await expect(page.getByRole("combobox", { name: "Current team", exact: true })).toHaveValue("");
  for (const team of old.teams) {
    expect(
      await page.locator(".browser-team").filter({ hasText: team.teamName }).count(),
    ).toBeGreaterThan(0);
  }
  for (const name of ["Roster", "Players", "League budgets", "Trade lab", "Rules"]) {
    await tab(page, name);
    await noOverflow(page);
  }
  await browse(page);
  await search(page).fill("Lamar Jackson");
  await open(page, "Lamar Jackson").click();
  await expect(fact(page, "Lamar Jackson", "Current published team")).toHaveText(
    "Sunday Syndicate",
  );
  await modal(page, "Lamar Jackson")
    .getByRole("button", { name: "View current team roster →" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByLabel("Select team", { exact: true })).toHaveValue("team-1");
  await expect(
    page.getByRole("switch", { name: "Remove Lamar Jackson", exact: true }),
  ).toBeDisabled();
});

test("search and team/position/elite/keeper/price-lock/eligibility filters combine; clear recovers empty results", async ({
  page,
}) => {
  await start(page);
  await search(page).fill(" ALLEN josh ");
  await page.getByRole("combobox", { name: "Current team", exact: true }).selectOption("team-0");
  await page.getByRole("combobox", { name: "Player position", exact: true }).selectOption("QB");
  await page.getByRole("combobox", { name: "Elite status", exact: true }).selectOption("elite");
  await page.getByRole("combobox", { name: "Keeper selection", exact: true }).selectOption("kept");
  await page
    .getByRole("combobox", { name: "Contract price lock", exact: true })
    .selectOption("unlocked");
  await page
    .getByRole("combobox", { name: "Keeper eligibility", exact: true })
    .selectOption("eligible");
  await expect(rows(page)).toHaveCount(1);
  await expect(open(page, "Josh Allen")).toBeVisible();
  await page.getByRole("combobox", { name: "Current team", exact: true }).selectOption("team-1");
  await expect(page.getByText("No players match these filters.", { exact: false })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("0 of 32 players");
  await expect(page.getByRole("button", { name: "Previous players" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Next players" })).toBeDisabled();
  await page.getByRole("button", { name: "Show all players", exact: true }).click();
  await expect(page.getByRole("status")).toContainText("32 of 32 players");
  await expect(search(page)).toHaveValue("");
  for (const label of [
    "Elite status",
    "Keeper selection",
    "Contract price lock",
    "Keeper eligibility",
  ]) {
    await expect(page.getByRole("combobox", { name: label, exact: true })).toHaveValue("all");
  }
  await expect(page.getByRole("combobox", { name: "Player position", exact: true })).toHaveValue(
    "",
  );
  await expect(page.getByRole("combobox", { name: "Current team", exact: true })).toHaveValue("");
  await search(page).fill("de’von");
  await expect(open(page, "De'Von Achane")).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Clear player filters" }).click();
  await page.getByRole("combobox", { name: "Player position", exact: true }).selectOption("TE");
  await page.getByRole("combobox", { name: "Elite status", exact: true }).selectOption("other");
  await page.getByRole("combobox", { name: "Keeper selection", exact: true }).selectOption("kept");
  await page
    .getByRole("combobox", { name: "Contract price lock", exact: true })
    .selectOption("locked");
  await page
    .getByRole("combobox", { name: "Keeper eligibility", exact: true })
    .selectOption("eligible");
  await expect(rows(page)).toHaveCount(4);
  for (const row of await rows(page).all()) await expect(row).toContainText("Locked price");
  await page.getByRole("button", { name: "Clear player filters" }).click();
  await page.getByRole("combobox", { name: "Player position", exact: true }).selectOption("WR");
  await page.getByRole("combobox", { name: "Elite status", exact: true }).selectOption("elite");
  await page
    .getByRole("combobox", { name: "Keeper selection", exact: true })
    .selectOption("not-kept");
  await page
    .getByRole("combobox", { name: "Keeper eligibility", exact: true })
    .selectOption("ineligible");
  await expect(rows(page)).toHaveCount(4);
  for (const row of await rows(page).all()) await expect(row.getByRole("switch")).toBeDisabled();
  await page.getByRole("button", { name: "Clear player filters" }).click();
  for (const sort of ["points", "name", "cost", "rank"]) {
    await page.getByRole("combobox", { name: "Sort all players", exact: true }).selectOption(sort);
    await expect(rows(page)).toHaveCount(25);
  }
});

test("validated 292-player in-memory fixture pages stably at 25 and 50 without gaps or duplicates", async ({
  page,
}) => {
  const expanded = structuredClone(old);
  while (expanded.players.length < 292) {
    const index = expanded.players.length;
    expanded.players.push({
      ...expanded.players[0],
      playerId: `browser-only-${index}`,
      teamId: expanded.teams[index % expanded.teams.length].teamId,
      isKeeper: false,
    });
  }
  // Identical points exercise stable name tie-breaking across every page boundary.
  expanded.players.forEach((player, index) => {
    player.playerName = `Test player ${String(index).padStart(3, "0")}`;
    player.fantasyPoints = 370;
  });
  snapshotSchema.parse(expanded); // Keep source pricing and team reconciliation valid.
  await page.route(`**/data/${older.file}`, (route) => route.fulfill({ json: expanded }));
  await start(page);
  const expected = expanded.players.map((player) => player.playerName);
  for (const size of [25, 50]) {
    await page
      .getByRole("combobox", { name: "Players per page", exact: true })
      .selectOption(String(size));
    await expect(
      page.getByText(`Page 1 of ${Math.ceil(292 / size)}`, { exact: true }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Previous players" })).toBeDisabled();
    const seen: string[] = [];
    for (let index = 0; index < Math.ceil(292 / size); index++) {
      await expect(rows(page)).toHaveCount(Math.min(size, 292 - index * size));
      seen.push(...(await page.locator(".browser-player-name button").allTextContents()));
      if (index < Math.ceil(292 / size) - 1)
        await page.getByRole("button", { name: "Next players" }).click();
    }
    expect(seen).toEqual(expected);
    expect(new Set(seen).size).toBe(292);
    await expect(page.getByRole("button", { name: "Next players" })).toBeDisabled();
    await noOverflow(page);
  }
  await search(page).fill("Test player 291");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByText("Page 1 of 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("status")).toContainText("1 of 292 players · Showing 1–1");
});

test("native details in React StrictMode trap keyboard focus, Escape/Close restore it, and missing stats/unranked/empty fields stay readable", async ({
  page,
}) => {
  const sparse = structuredClone(old);
  const player = sparse.players.find((p) => p.playerName === "Puka Nacua")!;
  delete player.fantasyPoints;
  player.positionRank = 0;
  player.contractLabel = "";
  player.eligibilityNote = "";
  snapshotSchema.parse(sparse); // Ineligible player remains zero cost; no budget changes.
  await page.route(`**/data/${older.file}`, (route) => route.fulfill({ json: sparse }));
  await start(page);
  await search(page).fill("Puka");
  await expect(rows(page).locator('[data-label="Fantasy points"]')).toHaveText("—");
  await expect(rows(page).locator('[data-label="Position rank"]')).toHaveText("—");
  await open(page, "Puka Nacua").focus();
  await page.keyboard.press("Enter");
  const details = modal(page, "Puka Nacua");
  const close = details.getByRole("button", { name: "Close player details" });
  await expect(close).toBeFocused();
  await expect(fact(page, "Puka Nacua", "Fantasy points (2025)")).toHaveText("—");
  await expect(fact(page, "Puka Nacua", "Position rank (WR)")).toHaveText("—");
  await expect(fact(page, "Puka Nacua", "Ranking-based elite")).toHaveText("Not elite / unranked");
  await expect(fact(page, "Puka Nacua", "Contract")).toHaveText("No contract label");
  await expect(fact(page, "Puka Nacua", "Published eligibility note")).toHaveText(
    "No eligibility note",
  );
  await expect(details.getByRole("switch")).toBeDisabled();
  await expect(details.locator("input, select, textarea")).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(details.getByRole("button", { name: "View current team roster →" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await noOverflow(page);
  await page.keyboard.press("Escape");
  await expect(details).toHaveCount(0);
  await expect(open(page, "Puka Nacua")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(close).toBeFocused();
  await close.click();
  await expect(open(page, "Puka Nacua")).toBeFocused();
});

test("Published is read-only; What-if keeper changes share Roster/budgets/Trade lab and hidden-row modal close has a focus fallback", async ({
  page,
}) => {
  await start(page);
  await search(page).fill("Josh Allen");
  await expect(page.getByRole("switch", { name: "Remove Josh Allen", exact: true })).toBeDisabled();
  await open(page, "Josh Allen").click();
  await expect(modal(page, "Josh Allen").getByRole("switch")).toBeDisabled();
  await page.keyboard.press("Escape");
  expect(await page.evaluate((key) => localStorage.getItem(key), scenarioKey(old))).toBeNull();
  await mode(page);
  await page.getByRole("combobox", { name: "Keeper selection", exact: true }).selectOption("kept");
  await open(page, "Josh Allen").click();
  await modal(page, "Josh Allen")
    .getByRole("switch", { name: "Remove Josh Allen", exact: true })
    .click();
  await expect(modal(page, "Josh Allen")).toBeVisible();
  await expect(modal(page, "Josh Allen")).toContainText("Not kept · Changed in this scenario");
  await expect(fact(page, "Josh Allen", "Published keeper selection")).toHaveText("Kept");
  // The opener has been removed by the keeper filter; selected ID still drives this modal.
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(search(page)).toBeFocused();
  await expect(rows(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Clear player filters" }).click();
  await search(page).fill("Puka");
  await expect(page.getByRole("switch", { name: "Keep Puka Nacua", exact: true })).toBeDisabled();
  await tab(page, "Roster");
  await expect(page.locator(".metric.featured > strong")).toHaveText("$241");
  await expect(page.getByRole("switch", { name: "Keep Josh Allen", exact: true })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await tab(page, "League budgets");
  await expect(
    page.locator(".team-card").filter({ hasText: "Fourth & Forever" }).locator(".team-money"),
  ).toContainText("$241");
  await tab(page, "Trade lab");
  await expect(
    page.getByText("$241 remaining · 2 keepers · 8 players", { exact: true }),
  ).toBeVisible();
  await tab(page, "Published baseline");
  await browse(page);
  await search(page).fill("Josh");
  await expect(page.getByRole("switch", { name: "Remove Josh Allen", exact: true })).toBeDisabled();
  await tab(page, "Roster");
  await expect(page.locator(".metric.featured > strong")).toHaveText("$203");
  const saved = await page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    scenarioKey(old),
  );
  expect(saved).toMatchObject({
    version: 2,
    leagueId: "demo-2026",
    keepers: { "demo-0-0": false },
    trades: [],
  });
  expect(
    await page.evaluate((key) => localStorage.getItem(key), legacyScenarioKey(old)),
  ).toBeNull();
});

test("player-trade effective ownership drives Players team filters/details/current roster; Published restores source owner", async ({
  page,
}) => {
  await start(page);
  await mode(page);
  await tab(page, "Trade lab");
  await page.getByRole("checkbox", { name: "Team A sends Josh Allen", exact: true }).check();
  await page.getByRole("button", { name: "Add hypothetical trade" }).click();
  await browse(page);
  await search(page).fill("Josh Allen");
  await page.getByRole("combobox", { name: "Current team", exact: true }).selectOption("team-0");
  await expect(rows(page)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Current team", exact: true }).selectOption("team-1");
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).locator(".browser-team")).toHaveText("Sunday Syndicate");
  await expect(rows(page).getByRole("switch")).toHaveAttribute("aria-checked", "true");
  await open(page, "Josh Allen").click();
  await expect(fact(page, "Josh Allen", "Current simulated team")).toHaveText("Sunday Syndicate");
  await expect(fact(page, "Josh Allen", "Published team")).toHaveText("Fourth & Forever");
  await expect(fact(page, "Josh Allen", "Published keeper cost")).toHaveText("$38");
  await modal(page, "Josh Allen")
    .getByRole("button", { name: "View current team roster →" })
    .click();
  await expect(page.getByLabel("Select team", { exact: true })).toHaveValue("team-1");
  await expect(page.getByRole("switch", { name: "Remove Josh Allen", exact: true })).toBeEnabled();
  await browse(page);
  await search(page).fill("Josh Allen");
  await page.getByRole("combobox", { name: "Current team", exact: true }).selectOption("team-1");
  await tab(page, "Published baseline");
  await expect(rows(page)).toHaveCount(0);
  await page.getByRole("combobox", { name: "Current team", exact: true }).selectOption("team-0");
  await expect(rows(page).locator(".browser-team")).toHaveText("Fourth & Forever");
  await open(page, "Josh Allen").click();
  await expect(fact(page, "Josh Allen", "Current published team")).toHaveText("Fourth & Forever");
  await expect(modal(page, "Josh Allen").getByRole("switch")).toBeDisabled();
  await page.keyboard.press("Escape");
});

test("Players uses existing v2 reload/year isolation/reset; remount resets view filters, selection and mode", async ({
  page,
}) => {
  await start(page);
  await mode(page);
  await search(page).fill("Josh");
  await page.getByRole("switch", { name: "Remove Josh Allen", exact: true }).click();
  await page.getByRole("combobox", { name: "Current team", exact: true }).selectOption("team-0");
  await open(page, "Josh Allen").click();
  await page.keyboard.press("Escape");
  await selectYear(page, "demo-2027");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Roster", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(
    page.getByRole("button", { name: "Published baseline", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await browse(page);
  await expect(search(page)).toHaveValue("");
  await expect(page.getByRole("combobox", { name: "Current team", exact: true })).toHaveValue("");
  await expect(page.getByRole("status")).toContainText("32 of 32 players · Showing 1–25");
  await mode(page);
  await search(page).fill("Fictional 2027 Player 1");
  await page.getByRole("switch", { name: "Remove Fictional 2027 Player 1", exact: true }).click();
  await page.reload();
  await browse(page);
  await search(page).fill("Fictional 2027 Player 1");
  await expect(
    page.getByRole("switch", { name: "Remove Fictional 2027 Player 1", exact: true }),
  ).toBeDisabled();
  await mode(page);
  await expect(
    page.getByRole("switch", { name: "Keep Fictional 2027 Player 1", exact: true }),
  ).toHaveAttribute("aria-checked", "false");
  await selectYear(page, "demo-2026");
  await browse(page);
  await search(page).fill("Josh");
  await expect(page.getByRole("switch", { name: "Remove Josh Allen", exact: true })).toBeDisabled();
  await mode(page);
  await expect(page.getByRole("switch", { name: "Keep Josh Allen", exact: true })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Reset scenario" }).click();
  await expect(
    page.getByRole("switch", { name: "Remove Josh Allen", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  await page.reload();
  await selectYear(page, "demo-2026");
  await mode(page);
  await browse(page);
  await search(page).fill("Josh");
  await expect(
    page.getByRole("switch", { name: "Remove Josh Allen", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).keepers, scenarioKey(old)),
  ).toEqual({});
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).keepers, scenarioKey(next)),
  ).toEqual({ "demo-0-0": false });
});

test("a changed exact baseline does not reuse an old Players plan and reload resets player UI", async ({
  page,
}) => {
  await page.goto("./");
  await mode(page);
  await browse(page);
  await search(page).fill("Fictional 2027 Player 1");
  await page.getByRole("switch", { name: "Remove Fictional 2027 Player 1", exact: true }).click();
  await page
    .getByRole("combobox", { name: "Current team", exact: true })
    .selectOption(next.teams[0].teamId);
  const updated = snapshotSchema.parse({
    ...next,
    snapshotId: "fictional-players-exact-new-baseline",
    capturedAt: "2026-11-29T00:00:00Z",
  });
  const updatedCycle = { ...cycleMetadata(updated), file: "demo-2027.ffffffffffffffffffff.json" };
  await page.route("**/data/manifest.json", (route) =>
    route.fulfill({ json: { ...manifest, cycles: [updatedCycle, older] } }),
  );
  await page.route(`**/data/${updatedCycle.file}`, (route) => route.fulfill({ json: updated }));
  // Pinned publication: changing server fixtures does not silently rebase the open scenario.
  await expect(
    page.getByRole("switch", { name: "Keep Fictional 2027 Player 1", exact: true }),
  ).toHaveAttribute("aria-checked", "false");
  await page.reload();
  await expect(page.getByRole("button", { name: "Roster", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await browse(page);
  await expect(search(page)).toHaveValue("");
  await expect(page.getByRole("combobox", { name: "Current team", exact: true })).toHaveValue("");
  await expect(page.getByRole("status")).toContainText("Showing 1–25");
  await search(page).fill("Fictional 2027 Player 1");
  await expect(
    page.getByRole("switch", { name: "Remove Fictional 2027 Player 1", exact: true }),
  ).toBeDisabled();
  await mode(page);
  await expect(
    page.getByRole("switch", { name: "Remove Fictional 2027 Player 1", exact: true }),
  ).toHaveAttribute("aria-checked", "true");
  expect(await page.evaluate((key) => localStorage.getItem(key), scenarioKey(updated))).toBeNull();
  expect(
    await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).keepers, scenarioKey(next)),
  ).toEqual({ "demo-0-0": false });
});
