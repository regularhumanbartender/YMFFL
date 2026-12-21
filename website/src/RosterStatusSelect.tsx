import { useRef } from "react";
import type { RosterStatus } from "./players";

export default function RosterStatusSelect({ value, onChange, rosteredCount, freeAgentCount }: {
  value: RosterStatus[];
  onChange: (value: RosterStatus[]) => void;
  rosteredCount: number;
  freeAgentCount: number;
}) {
  const summary = useRef<HTMLElement>(null);
  const selectedLabel = value.length === 2 ? "All players" : value.length === 0 ? "No groups selected" : value[0] === "rostered" ? "Rostered" : "Free Agents";
  const options: Array<{ value: RosterStatus; label: string; count: number }> = [
    { value: "rostered", label: "Rostered", count: rosteredCount },
    { value: "free-agent", label: "Free Agents", count: freeAgentCount },
  ];
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Native details uses bubbling Escape only to close and restore summary focus.
    <details className="roster-status-select" onKeyDown={(event) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.currentTarget.open = false;
        summary.current?.focus();
      }
    }}>
      <summary ref={summary}>
        <span className="roster-status-label">Roster status</span>
        <span className="roster-status-value">{selectedLabel}<span aria-hidden="true"> ▾</span></span>
      </summary>
      <div className="roster-status-options">
        <fieldset>
          <legend className="sr-only">Roster status</legend>
          {options.map((option) => (
            <label key={option.value}>
              <input type="checkbox" aria-label={option.label} checked={value.includes(option.value)} onChange={(event) => {
                onChange(event.target.checked ? [...value, option.value] : value.filter((v) => v !== option.value));
              }} />
              <span>{option.label}</span><span className="roster-status-count">{option.count}</span>
            </label>
          ))}
        </fieldset>
        <small>Select both to show all players.</small>
      </div>
    </details>
  );
}
