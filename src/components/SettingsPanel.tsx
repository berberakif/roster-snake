import type { Player, Settings } from '../types';

type Props = {
  settings: Settings;
  players: Player[];
  onPlayerCountChange: (count: number) => void;
  onPlayerNameChange: (playerId: string, name: string) => void;
  onToggleInjury: (playerId: string) => void;
  onToggleMinimizeRuns: (value: boolean) => void;
  onGenerateSnake: () => void;
  onGenerateRandom: () => void;
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export const SettingsPanel = ({
  settings,
  players,
  onPlayerCountChange,
  onPlayerNameChange,
  onToggleInjury,
  onToggleMinimizeRuns,
  onGenerateSnake,
  onGenerateRandom,
}: Props) => {
  const maxPlayers = 16;
  const minPlayers = 5;
  const injuryLimit = 2;
  const injuryLimitReached = settings.injuredPlayerIds.length >= injuryLimit;

  return (
    <section className="panel settings-panel">
      <h2 className="panel-title">Setup</h2>
      <div className="field-group">
        <div className="field">
          <span>Players on roster</span>
          <div className="step-input" role="group" aria-label="Adjust player count">
            <button
              type="button"
              onClick={() => onPlayerCountChange(clamp(settings.playerCount - 1, minPlayers, maxPlayers))}
              aria-label="Decrease players"
              disabled={settings.playerCount <= minPlayers}
            >
              −
            </button>
            <div className="step-value">{settings.playerCount}</div>
            <button
              type="button"
              onClick={() => onPlayerCountChange(clamp(settings.playerCount + 1, minPlayers, maxPlayers))}
              aria-label="Increase players"
              disabled={settings.playerCount >= maxPlayers}
            >
              +
            </button>
          </div>
          <p className="step-helper">Basketball uses five players per period across eight periods.</p>
        </div>
        <div className="field">
          <span>Rotation summary</span>
          <p className="summary-copy">
            Everyone should appear between <strong>{settings.minTotal}</strong> and{' '}
            <strong>{settings.maxTotal}</strong> periods.
          </p>
          {settings.minimizeRuns ? (
            <p className="summary-copy">Consecutive runs capped at {settings.maxConsecutive ?? '—'}.</p>
          ) : (
            <p className="summary-copy">Enable streak control to spread minutes across halves.</p>
          )}
        </div>
      </div>

      <div className="mode-actions">
        <button type="button" onClick={onGenerateSnake}>
          Quick snake order
        </button>
        <button type="button" onClick={onGenerateRandom}>
          Random rotation
        </button>
      </div>

      <div className="field-group">
        <label className="toggle-field">
          <input
            type="checkbox"
            checked={settings.minimizeRuns}
            onChange={(event) => onToggleMinimizeRuns(event.target.checked)}
          />
          <span>Keep streaks as short as possible</span>
        </label>
      </div>

      <div className="field-group">
        <div className="field">
          <span>Injured players (max {injuryLimit})</span>
          <div className="injury-grid" role="group" aria-label="Injured players">
            {players.map((player) => {
              const isInjured = settings.injuredPlayerIds.includes(player.id);
              const disabled = !isInjured && injuryLimitReached;
              return (
                <button
                  type="button"
                  key={player.id}
                  className={`injury-pill ${isInjured ? 'is-active' : ''}`}
                  onClick={() => onToggleInjury(player.id)}
                  disabled={disabled}
                  aria-pressed={isInjured}
                  aria-label={
                    isInjured ? `Remove ${player.name} from injured` : `Mark ${player.name} as injured`
                  }
                >
                  {player.name}
                </button>
              );
            })}
          </div>
          <p className="step-helper">Injured players skip back-to-back quarters except halftime.</p>
        </div>
      </div>

      <h3 className="panel-subtitle">Players</h3>
      <div className="players-editor">
        {players.map((player, index) => (
          <label className="player-row" key={player.id}>
            <span className="player-index">{index + 1}.</span>
            <input
              type="text"
              value={player.name}
              onChange={(event) => onPlayerNameChange(player.id, event.target.value)}
              placeholder="Player name"
            />
          </label>
        ))}
      </div>
    </section>
  );
};
