import type { ChangeEventHandler } from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnalyticsPanel } from './components/AnalyticsPanel';
import { RosterBoard } from './components/RosterBoard';
import { SettingsPanel, type RulePresetOption } from './components/SettingsPanel';
import {
  generateBalancedSchedule,
  generateKeyPeriodSchedule,
  generateRandomSchedule,
  generateSnakeSchedule,
} from './utils/assignment';
import type { Player, ScheduleMatrix, Settings, SnapshotBundle } from './types';
import { buildColorPalette } from './utils/colors';
import { computeAppearanceCounts, evaluateViolations } from './utils/rules';
import { loadRosterSnapshot, saveRosterSnapshot } from './utils/storage';
import './App.css';

const DEFAULT_SETTINGS: Settings = {
  playerCount: 10,
  periodCount: 8,
  activePerPeriod: 5,
  breakAfter: 4,
  maxConsecutive: null,
  maxConsecutiveH1: null,
  maxConsecutiveH2: null,
  allowAcrossBreak: false,
  minTotal: null,
  maxTotal: null,
};

const ACTIVE_PER_PERIOD = 5;

const makeRandomId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
};

const makePlayerId = () => makeRandomId('player');

type RulePreset = RulePresetOption & {
  generate: (context: { players: Player[]; settings: Settings }) => ScheduleMatrix;
};

const RULE_PRESETS: RulePreset[] = [
  {
    id: 'random-assign',
    label: 'Random assignment',
    description: 'Shuffle all eligible shifts while keeping per-period limits intact.',
    generate: generateRandomSchedule,
  },
  {
    id: 'balanced-power',
    label: 'Power-balanced rotation',
    description: 'Distribute stronger players evenly across periods to balance total rating.',
    generate: generateBalancedSchedule,
  },
  {
    id: 'anchor-key-periods',
    label: 'Anchor key periods',
    description: 'Prioritise elite players in opening, post-break, and closing periods.',
    generate: generateKeyPeriodSchedule,
  },
  {
    id: 'snake-order',
    label: 'Deterministic snake order',
    description: 'Apply a classic snake-draft pattern for even, predictable rotations.',
    generate: generateSnakeSchedule,
  },
];

const PRESET_OPTIONS: RulePresetOption[] = RULE_PRESETS.map(({ id, label, description }) => ({
  id,
  label,
  description,
}));

const createInitialPlayers = (count: number): Player[] => {
  const palette = buildColorPalette(count);
  return Array.from({ length: count }, (_, index) => ({
    id: makePlayerId(),
    name: `Player ${index + 1}`,
    color: palette[index],
    rating: 3,
    note: '',
  }));
};

const createEmptySchedule = (playerCount: number, periodCount: number): ScheduleMatrix =>
  Array.from({ length: playerCount }, () => Array(periodCount).fill(false));

const ensureScheduleShape = (
  schedule: ScheduleMatrix,
  playerCount: number,
  periodCount: number,
): ScheduleMatrix => {
  const next = schedule.slice(0, playerCount).map((row) => row.slice(0, periodCount));

  while (next.length < playerCount) {
    next.push(Array(periodCount).fill(false));
  }

  return next.map((row) => {
    const shaped = row.slice(0, periodCount);
    while (shaped.length < periodCount) {
      shaped.push(false);
    }
    return shaped;
  });
};

const sanitizeNullable = (value: unknown): number | null => {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return null;
  }
  return value;
};

const normalizeImportedPayload = (payload: SnapshotBundle): {
  players: Player[];
  settings: Settings;
  schedule: ScheduleMatrix;
} => {
  if (!payload || !Array.isArray(payload.players) || !payload.settings || !Array.isArray(payload.schedule)) {
    throw new Error('Invalid roster file.');
  }

  const cappedPlayers = Math.min(Math.max(payload.players.length, 1), 16);
  const fallbackPeriodCount = payload.schedule[0]?.length ?? DEFAULT_SETTINGS.periodCount;
  const rawPeriodCount = payload.settings.periodCount ?? fallbackPeriodCount;
  const cappedPeriods = Math.min(Math.max(rawPeriodCount, 1), 20);

  const palette = buildColorPalette(cappedPlayers);
  const players: Player[] = payload.players.slice(0, cappedPlayers).map((player, index) => ({
    id: player.id ?? makePlayerId(),
    name: player.name?.trim() ? player.name : `Player ${index + 1}`,
    color: player.color ?? palette[index],
    rating:
      typeof (player as Player).rating === 'number'
        ? Math.max(1, Math.min((player as Player).rating, 5))
        : 3,
    note: typeof (player as Player).note === 'string' ? (player as Player).note : '',
  }));

  const schedule = ensureScheduleShape(
    payload.schedule.map((row) => row.map(Boolean)),
    cappedPlayers,
    cappedPeriods,
  );

  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    ...payload.settings,
    playerCount: cappedPlayers,
    periodCount: cappedPeriods,
    activePerPeriod: ACTIVE_PER_PERIOD,
    breakAfter: Math.min(
      Math.max(payload.settings.breakAfter ?? DEFAULT_SETTINGS.breakAfter, 0),
      Math.max(cappedPeriods - 1, 0),
    ),
    allowAcrossBreak: payload.settings.allowAcrossBreak ?? DEFAULT_SETTINGS.allowAcrossBreak,
    maxConsecutive: sanitizeNullable(payload.settings.maxConsecutive),
    maxConsecutiveH1: sanitizeNullable(payload.settings.maxConsecutiveH1),
    maxConsecutiveH2: sanitizeNullable(payload.settings.maxConsecutiveH2),
    minTotal: sanitizeNullable(payload.settings.minTotal),
    maxTotal: sanitizeNullable(payload.settings.maxTotal),
  };

  if (settings.minTotal != null) {
    settings.minTotal = Math.max(0, settings.minTotal);
  }

  if (settings.maxTotal != null) {
    settings.maxTotal = Math.max(1, settings.maxTotal);
  }

  if (settings.minTotal != null && settings.maxTotal != null && settings.minTotal > settings.maxTotal) {
    settings.maxTotal = settings.minTotal;
  }

  return { players, settings, schedule };
};

const computePeriodLoads = (schedule: ScheduleMatrix, periodCount: number): number[] => {
  const loads = Array(periodCount)
    .fill(0)
    .map(() => 0);
  for (let column = 0; column < periodCount; column += 1) {
    let sum = 0;
    for (let row = 0; row < schedule.length; row += 1) {
      if (schedule[row]?.[column]) {
        sum += 1;
      }
    }
    loads[column] = sum;
  }
  return loads;
};

const computePeriodPower = (
  schedule: ScheduleMatrix,
  players: Player[],
  periodCount: number,
): number[] => {
  const totals = Array(periodCount)
    .fill(0)
    .map(() => 0);

  for (let column = 0; column < periodCount; column += 1) {
    let sum = 0;
    for (let row = 0; row < players.length; row += 1) {
      if (schedule[row]?.[column]) {
        sum += players[row]?.rating ?? 0;
      }
    }
    totals[column] = sum;
  }

  return totals;
};

function App() {
  const persistedData = useMemo(() => {
    const snapshot = loadRosterSnapshot();
    if (!snapshot) {
      return null;
    }
    try {
      return normalizeImportedPayload(snapshot);
    } catch {
      return null;
    }
  }, []);

  const getDesktopMatch = () =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false;

  const [settings, setSettings] = useState<Settings>(() => {
    if (persistedData?.settings) {
      return persistedData.settings;
    }
    return { ...DEFAULT_SETTINGS };
  });

  const [players, setPlayers] = useState<Player[]>(() => {
    if (persistedData?.players) {
      return persistedData.players;
    }
    return createInitialPlayers(DEFAULT_SETTINGS.playerCount);
  });

  const [schedule, setSchedule] = useState<ScheduleMatrix>(() => {
    if (persistedData?.schedule) {
      return persistedData.schedule;
    }
    return createEmptySchedule(DEFAULT_SETTINGS.playerCount, DEFAULT_SETTINGS.periodCount);
  });
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [currentPresetId, setCurrentPresetId] = useState<string>('custom');
  const [isDesktop, setIsDesktop] = useState<boolean>(getDesktopMatch);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(() => getDesktopMatch());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const markCustomPreset = () => {
    setCurrentPresetId((prev) => (prev === 'custom' ? prev : 'custom'));
  };

  useEffect(() => {
    saveRosterSnapshot({ players, settings, schedule });
  }, [players, settings, schedule]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const media = window.matchMedia('(min-width: 1024px)');
    const handler = (event: MediaQueryListEvent) => {
      setIsDesktop(event.matches);
      if (event.matches) {
        setIsSettingsOpen(true);
      }
    };
    setIsDesktop(media.matches);
    if (media.matches) {
      setIsSettingsOpen(true);
    }
    media.addEventListener('change', handler);
    return () => media.removeEventListener('change', handler);
  }, []);

  const playerIndexById = useMemo(() => {
    const map = new Map<string, number>();
    players.forEach((player, index) => map.set(player.id, index));
    return map;
  }, [players]);

  const periodLoads = useMemo(
    () => computePeriodLoads(schedule, settings.periodCount),
    [schedule, settings.periodCount],
  );

  const periodPower = useMemo(
    () => computePeriodPower(schedule, players, settings.periodCount),
    [schedule, players, settings.periodCount],
  );

  const appearanceCounts = useMemo(
    () => computeAppearanceCounts(schedule, players),
    [schedule, players],
  );

  const unassignedCells = useMemo(() => {
    const totalRequired = settings.periodCount * settings.activePerPeriod;
    const filled = schedule.reduce((sum, row) => sum + row.filter(Boolean).length, 0);
    return Math.max(totalRequired - filled, 0);
  }, [schedule, settings.periodCount, settings.activePerPeriod]);

  const violations = useMemo(
    () => evaluateViolations(schedule, players, settings),
    [schedule, players, settings],
  );

  const playerViolationCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    violations.forEach((violation) => {
      if (violation.playerId) {
        counts[violation.playerId] = (counts[violation.playerId] ?? 0) + 1;
      }
    });
    return counts;
  }, [violations]);

  const periodViolations = useMemo(() => {
    const flagged = new Set<number>();
    violations.forEach((violation) => {
      violation.periodIndices?.forEach((index) => {
        if (index >= 0) {
          flagged.add(index);
        }
      });
    });
    return flagged;
  }, [violations]);

  const toggleSettings = () => {
    if (isDesktop) {
      setIsSettingsOpen(true);
      return;
    }
    setIsSettingsOpen((prev) => !prev);
  };

  const syncPlayers = (nextCount: number, baseSettings: Settings) => {
    setPlayers((prev) => {
      const palette = buildColorPalette(nextCount);
      const sliced = prev.slice(0, nextCount).map((player, index) => ({
        ...player,
        color: palette[index],
      }));
      if (nextCount <= prev.length) {
        return sliced;
      }

      const additions = Array.from({ length: nextCount - prev.length }, (_, offset) => {
        const index = prev.length + offset;
        return {
          id: makePlayerId(),
          name: `Player ${index + 1}`,
          color: palette[index],
          rating: 3,
          note: '',
        };
      });
      return [...sliced, ...additions];
    });

    setSchedule((prev) => ensureScheduleShape(prev, nextCount, baseSettings.periodCount));
  };

  const syncPeriods = (nextPeriodCount: number, baseSettings: Settings) => {
    setSchedule((prev) => ensureScheduleShape(prev, baseSettings.playerCount, nextPeriodCount));
  };

  const handlePlayerCountChange = (count: number) => {
    markCustomPreset();
    setSettings((prev) => {
      const nextSettings = { ...prev, playerCount: count, activePerPeriod: ACTIVE_PER_PERIOD };
      syncPlayers(count, nextSettings);
      return nextSettings;
    });
  };

  const handlePeriodCountChange = (count: number) => {
    markCustomPreset();
    setSettings((prev) => {
      const nextBreak = Math.min(prev.breakAfter, Math.max(count - 1, 0));
      const nextSettings = { ...prev, periodCount: count, breakAfter: nextBreak };
      syncPeriods(count, nextSettings);
      return nextSettings;
    });
  };

  const handleBreakAfterChange = (value: number) => {
    markCustomPreset();
    setSettings((prev) => ({ ...prev, breakAfter: value }));
  };

  const handleRuleChange = (changes: Partial<Settings>) => {
    markCustomPreset();
    setSettings((prev) => ({ ...prev, ...changes, activePerPeriod: ACTIVE_PER_PERIOD }));
  };

  const handlePlayerNameChange = (playerId: string, name: string) => {
    markCustomPreset();
    setPlayers((prev) =>
      prev.map((player) => (player.id === playerId ? { ...player, name } : player)),
    );
  };

  const handlePlayerRatingChange = (playerId: string, rating: number) => {
    markCustomPreset();
    setPlayers((prev) =>
      prev.map((player) => (player.id === playerId ? { ...player, rating } : player)),
    );
  };

  const handlePlayerNoteChange = (playerId: string, note: string) => {
    markCustomPreset();
    setPlayers((prev) =>
      prev.map((player) => (player.id === playerId ? { ...player, note } : player)),
    );
  };

  const handlePresetSelect = (presetId: string) => {
    if (presetId === 'custom') {
      setCurrentPresetId('custom');
      return;
    }

    const preset = RULE_PRESETS.find((item) => item.id === presetId);
    if (!preset) {
      setCurrentPresetId('custom');
      return;
    }

    setCurrentPresetId(preset.id);
    const generatedSchedule = preset.generate({ players, settings });
    setSchedule(generatedSchedule);
    setStatusMessage(`Preset applied: ${preset.label}`);
  };

  const updateScheduleCell = (playerId: string, periodIndex: number, nextValue: boolean | null) => {
    const rowIndex = playerIndexById.get(playerId);
    if (typeof rowIndex === 'undefined') {
      return;
    }
    setSchedule((prev) => {
      if (!prev[rowIndex]) {
        return prev;
      }
      const next = prev.map((row) => row.slice());
      if (next[rowIndex][periodIndex] === nextValue) {
        return prev;
      }
      next[rowIndex][periodIndex] = nextValue ?? false;
      return next;
    });
  };

  const handleToggleCell = (playerId: string, periodIndex: number) => {
    const rowIndex = playerIndexById.get(playerId);
    if (typeof rowIndex === 'undefined') {
      return;
    }
    setSchedule((prev) => {
      if (!prev[rowIndex]) {
        return prev;
      }
      const next = prev.map((row) => row.slice());
      next[rowIndex][periodIndex] = !next[rowIndex][periodIndex];
      return next;
    });
  };

  const handleAssignPlayer = (playerId: string, periodIndex: number) => {
    updateScheduleCell(playerId, periodIndex, true);
  };

  const handleClearSchedule = () => {
    setSchedule((prev) =>
      prev.map((row) =>
        row.map(() => false),
      ),
    );
  };

  const handleExport = () => {
    const payload: SnapshotBundle = {
      players,
      settings,
      schedule,
    };

    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'snake-roster.json';
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Exported schedule to snake-roster.json');
  };

  const buildTextExport = () => {
    const lines: string[] = [];
    lines.push('Snake Roster Builder Export');
    lines.push(`Players: ${players.length}`);
    lines.push(`Periods: ${settings.periodCount}`);
    lines.push('');

    for (let period = 0; period < settings.periodCount; period += 1) {
      const assignedNames = players
        .filter((_, rowIndex) => schedule[rowIndex]?.[period])
        .map((player) => player.name || 'Unnamed');
      const lineLabel = `Period ${period + 1}`;
      lines.push(
        assignedNames.length > 0
          ? `${lineLabel}: ${assignedNames.join(', ')}`
          : `${lineLabel}: Unassigned`,
      );
    }

    lines.push('');
    lines.push('Totals per player:');
    players.forEach((player, index) => {
      const appearances = schedule[index]?.filter(Boolean).length ?? 0;
      lines.push(`- ${player.name || 'Unnamed'}: ${appearances}`);
    });

    if (unassignedCells > 0) {
      lines.push('');
      lines.push(`Unassigned slots remaining: ${unassignedCells}`);
    }

    return lines.join('\n');
  };

  const handleExportText = () => {
    const text = buildTextExport();
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'snake-roster.txt';
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Exported schedule to snake-roster.txt');
  };

  const handleImport: ChangeEventHandler<HTMLInputElement> = async (event) => {
    const file = event.target.files?.[0];
    try {
      if (!file) {
        return;
      }
      const text = await file.text();
      const data = JSON.parse(text) as SnapshotBundle;
      const normalized = normalizeImportedPayload(data);
      setSettings(normalized.settings);
      setPlayers(normalized.players);
      setSchedule(normalized.schedule);
      setCurrentPresetId('custom');
      setStatusMessage('Imported roster from file.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Import failed.';
      setStatusMessage(message);
    } finally {
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="header-row">
          <button
            type="button"
            className="settings-toggle"
            onClick={toggleSettings}
            aria-label="Toggle settings"
            aria-expanded={isSettingsOpen}
          >
            <span />
            <span />
            <span />
          </button>
          <div className="header-text">
            <h1>Snake Roster Builder</h1>
            <p className="app-subtitle">
              Plan youth basketball rotations with live rule feedback and simple drag-and-drop editing.
            </p>
          </div>
        </div>
      </header>

      {!isDesktop && isSettingsOpen && (
        <button
          type="button"
          className="settings-backdrop"
          onClick={() => setIsSettingsOpen(false)}
          aria-label="Close settings"
        />
      )}

      <aside
        className={`settings-drawer ${isSettingsOpen ? 'is-open' : ''}`}
        aria-hidden={isDesktop ? false : !isSettingsOpen}
      >
        <SettingsPanel
          settings={settings}
          players={players}
          onPlayerCountChange={handlePlayerCountChange}
          onPeriodCountChange={handlePeriodCountChange}
          onBreakAfterChange={handleBreakAfterChange}
          onRuleChange={handleRuleChange}
          onPlayerNameChange={handlePlayerNameChange}
          onPlayerRatingChange={handlePlayerRatingChange}
          onPlayerNoteChange={handlePlayerNoteChange}
          presets={PRESET_OPTIONS}
          currentPresetId={currentPresetId}
          onPresetSelect={handlePresetSelect}
        />
      </aside>

      <div className="app-content">
        <main className="main-column">
          <RosterBoard
            players={players}
            settings={settings}
            schedule={schedule}
            periodLoads={periodLoads}
            periodPower={periodPower}
            playerViolationCounts={playerViolationCounts}
            periodViolations={periodViolations}
            onToggleCell={handleToggleCell}
            onAssignPlayer={handleAssignPlayer}
          />
          <div className="board-actions">
            {unassignedCells > 0 ? (
              <div className="board-status warning" role="alert">
                <span className="status-label">Unassigned slots</span>
                <span className="status-value">{unassignedCells}</span>
                <span className="status-helper">Fill all {settings.activePerPeriod} × {settings.periodCount} spots.</span>
              </div>
            ) : (
              <div className="board-status success">
                <span className="status-label">All periods filled</span>
                <span className="status-value">{settings.activePerPeriod * settings.periodCount}</span>
              </div>
            )}
            <button type="button" onClick={handleClearSchedule}>
              Clear board
            </button>
            <button type="button" onClick={handleExport}>
              Export JSON
            </button>
            <button type="button" onClick={handleExportText}>
              Export TXT
            </button>
            <label className="import-button">
              Import JSON
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImport}
              />
            </label>
            {statusMessage && <span className="status-message">{statusMessage}</span>}
          </div>
        </main>

        <AnalyticsPanel
          players={players}
          appearanceCounts={appearanceCounts}
          violations={violations}
        />
      </div>
    </div>
  );
}

export default App;
