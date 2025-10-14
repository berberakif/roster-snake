import type { Player } from '../types';
import type { Violation } from '../utils/rules';

type Props = {
  players: Player[];
  appearanceCounts: Record<string, number>;
  violations: Violation[];
};

export const AnalyticsPanel = ({ players, appearanceCounts, violations }: Props) => {
  return (
    <section className="panel analytics-panel">
      <h2 className="panel-title">Live Analytics</h2>
      <div className="analytics-section">
        <h3 className="panel-subtitle">Appearances</h3>
        <ul className="stats-list">
          {players.map((player) => (
            <li key={`count-${player.id}`}>
              <span className="stats-name">{player.name}</span>
              <span className="stats-value">{appearanceCounts[player.id] ?? 0}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="analytics-section" aria-live="polite">
        <h3 className="panel-subtitle">Rule Checks</h3>
        {violations.length === 0 ? (
          <p className="empty-state">No violations detected.</p>
        ) : (
          <ul className="violation-list">
            {violations.map((violation) => (
              <li key={violation.id}>{violation.message}</li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
