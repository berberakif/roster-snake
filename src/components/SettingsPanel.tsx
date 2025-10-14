import type { ChangeEvent } from 'react';
import type { Player, Settings } from '../types';

export type RulePresetOption = {
  id: string;
  label: string;
  description: string;
};

type Props = {
  settings: Settings;
  players: Player[];
  onPlayerCountChange: (count: number) => void;
  onPeriodCountChange: (count: number) => void;
  onBreakAfterChange: (value: number) => void;
  onRuleChange: (changes: Partial<Settings>) => void;
  onPlayerNameChange: (playerId: string, name: string) => void;
  onPlayerRatingChange: (playerId: string, rating: number) => void;
  onPlayerNoteChange: (playerId: string, note: string) => void;
  presets: RulePresetOption[];
  currentPresetId: string;
  onPresetSelect: (presetId: string) => void;
};

const parseOptionalNumber = (event: ChangeEvent<HTMLInputElement>) => {
  const { value } = event.target;
  if (value === '') {
    return null;
  }
  const parsed = Number.parseInt(value, 10);
  return Number.isNaN(parsed) ? null : parsed;
};

export const SettingsPanel = ({
  settings,
  players,
  onPlayerCountChange,
  onPeriodCountChange,
  onBreakAfterChange,
  onRuleChange,
  onPlayerNameChange,
  onPlayerRatingChange,
  onPlayerNoteChange,
  presets,
  currentPresetId,
  onPresetSelect,
}: Props) => {
  const handleOptionalChange =
    (key: keyof Settings) => (event: ChangeEvent<HTMLInputElement>) => {
      const value = parseOptionalNumber(event);
      onRuleChange({ [key]: value } as Partial<Settings>);
    };

  const activePreset = presets.find((preset) => preset.id === currentPresetId);

  return (
    <section className="panel settings-panel">
      <h2 className="panel-title">Setup</h2>
      <div className="field-group">
        <label className="field">
          <span>Rule preset</span>
          <select
            value={currentPresetId}
            onChange={(event) => onPresetSelect(event.target.value)}
          >
            <option value="custom">Custom</option>
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
        {activePreset && (
          <p className="preset-description">{activePreset.description}</p>
        )}
      </div>
      <div className="field-group">
        <label className="field">
          <span>Players</span>
          <input
            type="number"
            min={5}
            max={16}
            value={settings.playerCount}
            onChange={(event) => {
              const next = Number.parseInt(event.target.value, 10) || 1;
              onPlayerCountChange(Math.max(5, Math.min(next, 16)));
            }}
          />
        </label>
        <label className="field">
          <span>Periods</span>
          <input
            type="number"
            min={1}
            max={20}
            value={settings.periodCount}
            onChange={(event) => {
              const next = Number.parseInt(event.target.value, 10) || 1;
              onPeriodCountChange(Math.max(1, Math.min(next, 20)));
            }}
          />
        </label>
        <label className="field">
          <span>Break After Period</span>
          <input
            type="number"
            min={0}
            max={Math.max(settings.periodCount - 1, 0)}
            value={settings.breakAfter}
            onChange={(event) => {
              const next = Number.parseInt(event.target.value, 10);
              const safeValue = Number.isNaN(next)
                ? 0
                : Math.max(0, Math.min(next, Math.max(settings.periodCount - 1, 0)));
              onBreakAfterChange(safeValue);
            }}
          />
        </label>
      </div>

      <div className="field-group">
        <div className="field">
          <span>Players on court</span>
          <div className="readonly-chip">5 (basketball)</div>
        </div>
      </div>

      <div className="field-group">
        <label className="field">
          <span>Max Consecutive (All)</span>
          <input
            type="number"
            min={1}
            placeholder="No limit"
            value={settings.maxConsecutive ?? ''}
            onChange={handleOptionalChange('maxConsecutive')}
          />
        </label>
        <label className="field">
          <span>Max consecutive H1</span>
          <input
            type="number"
            min={1}
            placeholder="No limit"
            value={settings.maxConsecutiveH1 ?? ''}
            onChange={handleOptionalChange('maxConsecutiveH1')}
          />
        </label>
        <label className="field">
          <span>Max consecutive H2</span>
          <input
            type="number"
            min={1}
            placeholder="No limit"
            value={settings.maxConsecutiveH2 ?? ''}
            onChange={handleOptionalChange('maxConsecutiveH2')}
          />
        </label>
        <label className="field checkbox-field">
          <input
            type="checkbox"
            checked={settings.allowAcrossBreak}
            onChange={(event) => onRuleChange({ allowAcrossBreak: event.target.checked })}
          />
          <span>Allow across break</span>
        </label>
      </div>

      <div className="field-group">
        <label className="field">
          <span>Min total per player</span>
          <input
            type="number"
            min={0}
            placeholder="No minimum"
            value={settings.minTotal ?? ''}
            onChange={handleOptionalChange('minTotal')}
          />
        </label>
        <label className="field">
          <span>Max total per player</span>
          <input
            type="number"
            min={1}
            placeholder="No maximum"
            value={settings.maxTotal ?? ''}
            onChange={handleOptionalChange('maxTotal')}
          />
        </label>
      </div>

      <h3 className="panel-subtitle">Players</h3>
      <div className="players-editor">
        {players.map((player, index) => (
          <div className="player-field" key={player.id}>
            <div className="player-field-header">
              <span className="player-index">{index + 1}.</span>
              <input
                type="text"
                aria-label={`Player ${index + 1} name`}
                value={player.name}
                onChange={(event) => onPlayerNameChange(player.id, event.target.value)}
              />
              <span className="swatch" style={{ backgroundColor: player.color }} aria-hidden />
            </div>
            <div className="player-field-grid">
              <label className="field">
                <span>Rating</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  step={1}
                  value={player.rating}
                  onChange={(event) => {
                    const next = Number.parseInt(event.target.value, 10) || 1;
                    onPlayerRatingChange(player.id, Math.max(1, Math.min(next, 5)));
                  }}
                />
              </label>
              <label className="field player-note">
                <span>Note</span>
                <input
                  type="text"
                  value={player.note}
                  placeholder="Optional"
                  onChange={(event) => onPlayerNoteChange(player.id, event.target.value)}
                />
              </label>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
