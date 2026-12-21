import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { type Scenario, type Snapshot } from "./model";
import RosterStatusSelect from "./RosterStatusSelect";
import {
  type PlayerFilters,
  type PlayerRow,
  defaultPlayerFilters,
  filterAndSortPlayers,
  paginatePlayers,
  playerRows,
  playerRosterStatus,
  positivePositionRank,
} from "./players";
import { downloadPlayersCsv, playersCsvFilename } from "./playersCsv";

const dollars = (n: number) => `$${n.toLocaleString("en-US")}`;
const points = (n: number | undefined) =>
  n === undefined ? "—" : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const rankLabel = (row: PlayerRow) => {
  const rank = positivePositionRank(row.player);
  return rank === undefined ? "—" : `#${rank}`;
};

export default function Players({
  snapshot: s,
  active,
  simulation,
  toggleKeeper,
  viewRoster,
}: {
  snapshot: Snapshot;
  active: Scenario;
  simulation: boolean;
  toggleKeeper: (playerId: string) => void;
  viewRoster: (teamId: string) => void;
}) {
  const [filters, setFilters] = useState(defaultPlayerFilters);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<25 | 50>(25);
  const [selectedId, setSelectedId] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => playerRows(s, active), [s, active]);
  const rosteredCount = rows.filter(row => playerRosterStatus(row) === "rostered").length;
  const results = useMemo(() => filterAndSortPlayers(rows, filters), [rows, filters]);
  const paged = paginatePlayers(results, page, pageSize);
  // Select by stable ID from ALL rows, not the page/filter results. A keeper toggle may hide its row.
  const selected = rows.find((row) => row.player.playerId === selectedId);
  const positions = [...new Set(s.players.map((p) => p.position).filter(Boolean))].sort();
  function update<K extends keyof PlayerFilters>(key: K, value: PlayerFilters[K]) {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
    setSelectedId("");
  }
  const clear = () => {
    setFilters(defaultPlayerFilters());
    setPage(1);
    setSelectedId("");
  };
  return (
    <>
      <div className="section-heading">
        <div>
          <div className="eyebrow">THE LEAGUE PLAYER ROOM</div>
          <h2>Every player. One playbook.</h2>
          <p>
            All players in {s.league.season - 1}–{String(s.league.season).slice(-2)} ·{" "}
            {simulation ? "Current simulated ownership" : "Published ownership"}
            {" · "}{rosteredCount} rostered · {rows.length - rosteredCount} free agents
          </p>
        </div>
        <span className="badge">{simulation ? "Scenario" : "Read-only baseline"}</span>
      </div>
      <section className="panel players-panel" aria-label="League-wide players">
        <div className="panel-heading">
          <div>
            <h3>Players</h3>
            <p>
              Select a name for actual published contracts and values. Real edits remain in
              Workshop; only eligible keeper decisions can change in What-if.
            </p>
          </div>
        </div>
        <div className="players-filters">
          <label className="players-search">
            Search all players
            <input
              ref={searchInput}
              type="search"
              placeholder="Name or part of a name…"
              value={filters.search}
              onChange={(e) => update("search", e.target.value)}
            />
          </label>
          <RosterStatusSelect value={filters.rosterStatus} onChange={(value) => update("rosterStatus", value)} rosteredCount={rosteredCount} freeAgentCount={rows.length - rosteredCount} />
          <label>
            Current team
            <select value={filters.teamId} onChange={(e) => update("teamId", e.target.value)}>
              <option value="">All teams + free agents</option>
              {s.teams.map((t) => (
                <option key={t.teamId} value={t.teamId}>
                  {t.teamName}
                </option>
              ))}
            </select>
          </label>
          <label>
            Player position
            <select value={filters.position} onChange={(e) => update("position", e.target.value)}>
              <option value="">All positions</option>
              {positions.map((p) => (
                <option key={p} value={p}>
                  {p || "Unspecified"}
                </option>
              ))}
            </select>
          </label>
          <label>
            Elite status
            <select
              value={filters.elite}
              onChange={(e) => update("elite", e.target.value as PlayerFilters["elite"])}
            >
              <option value="all">All elite statuses</option>
              <option value="elite">Elite only</option>
              <option value="other">Not elite / unranked</option>
            </select>
          </label>
          <label>
            Keeper selection
            <select
              value={filters.keeper}
              onChange={(e) => update("keeper", e.target.value as PlayerFilters["keeper"])}
            >
              <option value="all">All keeper decisions</option>
              <option value="kept">Selected keepers</option>
              <option value="not-kept">Not kept</option>
            </select>
          </label>
          <label>
            Contract price lock
            <select
              value={filters.contract}
              onChange={(e) => update("contract", e.target.value as PlayerFilters["contract"])}
            >
              <option value="all">All contracts</option>
              <option value="locked">Locked price</option>
              <option value="unlocked">Not price-locked</option>
            </select>
          </label>
          <label>
            Keeper eligibility
            <select
              value={filters.eligibility}
              onChange={(e) =>
                update("eligibility", e.target.value as PlayerFilters["eligibility"])
              }
            >
              <option value="all">All eligibility statuses</option>
              <option value="eligible">Eligible to keep</option>
              <option value="ineligible">Ineligible to keep</option>
            </select>
          </label>
          <label>
            Sort all players
            <select
              value={filters.sort}
              onChange={(e) => update("sort", e.target.value as PlayerFilters["sort"])}
            >
              <option value="points">Fantasy points ↓</option>
              <option value="name">Name A–Z</option>
              <option value="cost">Keeper cost ↑</option>
              <option value="rank">Position rank ↑</option>
            </select>
          </label>
          <button type="button" onClick={clear}>
            Clear player filters
          </button>
        </div>
        <div className="players-results">
          <p role="status" aria-live="polite" aria-atomic="true">
            <strong>
              {results.length} of {rows.length} players
            </strong>
            {results.length > 0 && ` · Showing ${paged.start}–${paged.end}`}
          </p>
          <button
            type="button"
            className="csv-download"
            disabled={results.length === 0}
            onClick={() =>
              downloadPlayersCsv(results, playersCsvFilename(s.league.season, simulation))
            }
          >
            Download as CSV
          </button>
          <p id="players-rank-help">
            Elite = QB/RB/WR/TE with a positive position rank within this snapshot’s cutoff, not
            Yahoo ECR. Unranked / missing stats sort last; ineligible costs sort last.
          </p>
        </div>
        {results.length === 0 ? (
          <div className="empty-state">
            No players match these filters.
            <p>Try another name or clear the filters to see the whole league.</p>
            <button className="text-button" onClick={clear}>
              Show all players
            </button>
          </div>
        ) : (
          <div
            className="players-table-scroll"
            role="region"
            aria-label="Player results"
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- Named overflow region must support keyboard scrolling.
            tabIndex={0}
          >
            <table className="players-table" aria-describedby="players-rank-help">
              <caption className="sr-only">
                League-wide players in the current cycle and data mode
              </caption>
              <thead>
                <tr>
                  {[
                    "Player",
                    "Pos.",
                    "Current team",
                    "Fantasy points",
                    "Position rank",
                    "Elite",
                    "Prior price",
                    "Keeper cost",
                    "Contract",
                    "Eligibility",
                    "Keep",
                  ].map((label) => (
                    <th scope="col" key={label}>
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {paged.items.map((row) => {
                  const p = row.player;
                  const selected = selectedId === p.playerId;
                  return (
                    <tr key={p.playerId} className={selected ? "player-selected" : ""}>
                      <th scope="row" className="browser-player-name">
                        <button
                          className="text-button"
                          aria-label={`View ${p.playerName} details`}
                          aria-haspopup="dialog"
                          aria-expanded={selected && detailsOpen}
                          onClick={() => {
                            setSelectedId(p.playerId);
                            setDetailsOpen(true);
                          }}
                        >
                          {p.playerName}
                        </button>
                        {selected && <span className="selection-label">Selected</span>}
                        {simulation && row.kept !== p.isKeeper && (
                          <span className="selection-label scenario-change">Scenario change</span>
                        )}
                      </th>
                      <td data-label="Position">
                        <span className={`position-badge pos-${p.position}`}>
                          {p.position || "—"}
                        </span>
                      </td>
                      <td data-label="Current team" className="browser-team">
                        {row.team.teamName}
                      </td>
                      <td data-label="Fantasy points" className="numeric">
                        {points(p.fantasyPoints)}
                      </td>
                      <td data-label="Position rank" className="numeric">
                        {rankLabel(row)}
                      </td>
                      <td data-label="Elite">
                        {row.elite ? <span className="elite-badge">Elite</span> : "—"}
                      </td>
                      <td data-label="Prior price" className="numeric">
                        {dollars(p.auctionValue)}
                      </td>
                      <td data-label="Keeper cost" className="numeric">
                        {dollars(p.keeperCost)}
                      </td>
                      <td data-label="Contract" className="browser-contract">
                        <span>{p.contractLabel || "No contract label"}</span>
                        {p.underContract && <small>Locked price</small>}
                        {p.overrideEnabled && <small>Manual cost</small>}
                      </td>
                      <td data-label="Eligibility">
                        <span className={!p.keeperEligible ? "ineligible" : ""}>
                          {p.keeperEligible ? "Eligible" : "Ineligible"}
                        </span>
                      </td>
                      <td data-label="Keeper selection" className="browser-keep">
                        <span>{row.kept ? "Kept" : "Not kept"}</span>
                        <KeeperToggle
                          row={row}
                          simulation={simulation}
                          toggleKeeper={toggleKeeper}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <nav className="players-pagination" aria-label="Player result pages">
          <label>
            Players per page
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value) as 25 | 50);
                setPage(1);
              }}
            >
              <option value={25}>25</option>
              <option value={50}>50</option>
            </select>
          </label>
          <div>
            <button disabled={paged.page === 1} onClick={() => setPage(paged.page - 1)}>
              Previous players
            </button>
            <span>
              Page {paged.page} of {paged.totalPages}
            </span>
            <button
              disabled={paged.page === paged.totalPages}
              onClick={() => setPage(paged.page + 1)}
            >
              Next players
            </button>
          </div>
        </nav>
      </section>
      {detailsOpen && selected && (
        <PlayerDetails
          row={selected}
          snapshot={s}
          simulation={simulation}
          toggleKeeper={toggleKeeper}
          close={() => setDetailsOpen(false)}
          viewRoster={viewRoster}
          focusFallback={searchInput}
        />
      )}
    </>
  );
}
function KeeperToggle({
  row,
  simulation,
  toggleKeeper,
}: {
  row: PlayerRow;
  simulation: boolean;
  toggleKeeper: (id: string) => void;
}) {
  const p = row.player;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={row.kept}
      aria-label={`${row.kept ? "Remove" : "Keep"} ${p.playerName}`}
      className={`keeper-switch ${row.kept ? "on" : ""}`}
      disabled={!simulation || !p.keeperEligible || p.yahooRostered === false}
      title={
        !simulation
          ? "Published decisions are read-only. Switch to What-if to experiment."
          : !p.keeperEligible
            ? p.eligibilityNote || "Not eligible to keep"
            : "Changes only your local keeper scenario"
      }
      onClick={() => toggleKeeper(p.playerId)}
    >
      <span />
    </button>
  );
}
function PlayerDetails({
  row,
  snapshot: s,
  simulation,
  toggleKeeper,
  close,
  viewRoster,
  focusFallback,
}: {
  row: PlayerRow;
  snapshot: Snapshot;
  simulation: boolean;
  toggleKeeper: (id: string) => void;
  close: () => void;
  viewRoster: (id: string) => void;
  focusFallback: RefObject<HTMLInputElement>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // Native modal supplies the inert background and Escape cancellation.
  // Explicit Tab wrapping also skips the scrollable dialog itself and browser chrome.
  // This effect only manages dialog focus; data is already loaded by the parent query.
  useEffect(() => {
    const opener = document.activeElement;
    const fallback = focusFallback.current;
    const element = dialog.current!;
    element.showModal();
    closeButton.current?.focus();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus();
      } else {
        fallback?.focus();
      }
    };
  }, [focusFallback]);
  const p = row.player;
  const publishedTeam = s.teams.find((t) => t.teamId === p.teamId) ?? { teamName: "Free Agent" };
  return (
    <dialog
      ref={dialog}
      className="player-dialog"
      aria-labelledby="player-details-title"
      onKeyDown={(e) => {
        if (e.key !== "Tab") {
          return;
        }
        // All interactive controls in this read-only details view are buttons.
        const controls =
          e.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)");
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (
          e.shiftKey &&
          (document.activeElement === first || document.activeElement === e.currentTarget)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last || document.activeElement === e.currentTarget)
        ) {
          e.preventDefault();
          first?.focus();
        }
      }}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="player-dialog-heading">
        <div>
          <span className="eyebrow">SELECTED PLAYER · {simulation ? "WHAT-IF" : "PUBLISHED"}</span>
          <h2 id="player-details-title">{p.playerName}</h2>
          <p>
            {p.position || "Unspecified position"} · {row.team.teamName}
          </p>
        </div>
        <button ref={closeButton} onClick={close} aria-label="Close player details">
          Close
        </button>
      </div>
      <div className="callout">
        Contract and price values below are the actual published values, not editable here. Real
        contract / value edits remain in Workshop. What-if only changes keeper decisions and
        ownership.
      </div>
      <dl className="player-facts">
        <div>
          <dt>Current {simulation ? "simulated" : "published"} team</dt>
          <dd>{row.team.teamName}</dd>
        </div>
        {row.team.teamId !== p.teamId && (
          <div>
            <dt>Published team</dt>
            <dd>{publishedTeam.teamName}</dd>
          </div>
        )}
        <div>
          <dt>Fantasy points ({s.league.season - 1})</dt>
          <dd>{points(p.fantasyPoints)}</dd>
        </div>
        <div>
          <dt>Position rank ({p.position || "unspecified"})</dt>
          <dd>{rankLabel(row)}</dd>
        </div>
        <div>
          <dt>Ranking-based elite</dt>
          <dd>{row.elite ? "Elite" : "Not elite / unranked"}</dd>
        </div>
        <div>
          <dt>Prior auction price</dt>
          <dd>{dollars(p.auctionValue)}</dd>
        </div>
        <div>
          <dt>Published keeper cost</dt>
          <dd>{dollars(p.keeperCost)}</dd>
        </div>
        <div>
          <dt>Contract</dt>
          <dd className="contract-verbatim">{p.contractLabel || "No contract label"}</dd>
        </div>
        <div>
          <dt>Contract price lock</dt>
          <dd>{p.underContract ? "Locked price" : "Not price-locked"}</dd>
        </div>
        <div>
          <dt>Manual cost override</dt>
          <dd>{p.overrideEnabled ? dollars(p.overrideValue) : "Not enabled"}</dd>
        </div>
        <div>
          <dt>Keeper eligibility</dt>
          <dd>{p.yahooRostered === false ? "Unrostered — cannot be selected as a keeper" : p.keeperEligible ? "Eligible to keep" : "Ineligible to keep"}</dd>
        </div>
        <div>
          <dt>Published eligibility note</dt>
          <dd>{p.eligibilityNote || "No eligibility note"}</dd>
        </div>
        <div>
          <dt>Published keeper selection</dt>
          <dd>{p.isKeeper ? "Kept" : "Not kept"}</dd>
        </div>
        <div>
          <dt>Player ID</dt>
          <dd>{p.playerId}</dd>
        </div>
      </dl>
      <div className="player-dialog-decision">
        <div>
          <strong>{simulation ? "What-if keeper selection" : "Published keeper selection"}</strong>
          <p>
            {row.kept ? "Kept" : "Not kept"}
            {simulation && row.kept !== p.isKeeper ? " · Changed in this scenario" : ""}
          </p>
        </div>
        <KeeperToggle row={row} simulation={simulation} toggleKeeper={toggleKeeper} />
      </div>
      <p className="player-dialog-help">
        {!p.keeperEligible
          ? p.eligibilityNote || "This player is not eligible to keep."
          : simulation
            ? "This decision uses the same local plan as Roster, League budgets and Trade lab. Prices and contracts do not change."
            : "Switch to What-if simulator to model an eligible keeper decision."}
      </p>
      <button className="primary-button" disabled={!row.team.teamId} onClick={() => viewRoster(row.team.teamId)}>
        View current team roster →
      </button>
    </dialog>
  );
}
