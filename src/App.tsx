import type { ChangeEventHandler } from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RosterBoard } from './components/RosterBoard';
import { SettingsPanel } from './components/SettingsPanel';
import { generateConstrainedRandomSchedule, generateSnakeSchedule } from './utils/assignment';
import type { Player, ScheduleMatrix, Settings, SnapshotBundle } from './types';
import { buildColorPalette } from './utils/colors';
import { evaluateViolations } from './utils/rules';
import { loadRosterSnapshot, saveRosterSnapshot } from './utils/storage';
import './App.css';

const ACTIVE_PER_PERIOD = 5;
const TOTAL_PERIODS = 8;
type RotationMode = 'snake' | 'random';
type RefreshOptions = {
  players?: Player[];
  settings?: Settings;
  addHistory?: boolean;
  message?: string | null;
  silent?: boolean;
};

const deriveAutoLimits = (playerCount: number, periodCount: number, activePerPeriod: number) => {
  if (playerCount <= 0) {
    return { minTotal: 0, maxTotal: 0, maxConsecutive: null };
  }
  if (playerCount <= activePerPeriod) {
    return { minTotal: periodCount, maxTotal: periodCount, maxConsecutive: null };
  }
  const totalSlots = periodCount * activePerPeriod;
  const average = totalSlots / playerCount;
  const minTotal = Math.max(1, Math.round(Math.max(average - 1, 0)));
  const maxTotal = Math.min(periodCount, Math.round(average + 1));
  const maxConsecutive = Math.max(2, Math.ceil(maxTotal / 2));
  return { minTotal, maxTotal, maxConsecutive };
};

const applyAutoLimits = (settings: Settings): Settings => {
  const limits = deriveAutoLimits(settings.playerCount, settings.periodCount, settings.activePerPeriod);
  return {
    ...settings,
    minTotal: limits.minTotal,
    maxTotal: limits.maxTotal,
    maxConsecutive: settings.minimizeRuns ? limits.maxConsecutive : null,
  };
};

const DEFAULT_SETTINGS: Settings = applyAutoLimits({
  playerCount: 10,
  periodCount: TOTAL_PERIODS,
  activePerPeriod: ACTIVE_PER_PERIOD,
  breakAfter: 4,
  minTotal: 0,
  maxTotal: 0,
  maxConsecutive: null,
  injuredPlayerIds: [],
  minimizeRuns: false,
});

const makeRandomId = (prefix: string) => {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
};

const makePlayerId = () => makeRandomId('player');

const createInitialPlayers = (count: number): Player[] => {
  const palette = buildColorPalette(count);
  return Array.from({ length: count }, (_, index) => ({
    id: makePlayerId(),
    name: `Player ${index + 1}`,
    color: palette[index],
  }));
};

const resizePlayers = (current: Player[], nextCount: number): Player[] => {
  const palette = buildColorPalette(nextCount);
  const trimmed = current.slice(0, nextCount).map((player, index) => ({
    ...player,
    color: palette[index],
  }));

  if (nextCount <= current.length) {
    return trimmed;
  }

  const additions = Array.from({ length: nextCount - current.length }, (_, offset) => {
    const index = current.length + offset;
    return {
      id: makePlayerId(),
      name: `Player ${index + 1}`,
      color: palette[index],
    };
  });
  return [...trimmed, ...additions];
};

const createEmptySchedule = (playerCount: number, periodCount: number): ScheduleMatrix =>
  Array.from({ length: playerCount }, () => Array(periodCount).fill(false));

const cloneSchedule = (matrix: ScheduleMatrix): ScheduleMatrix => matrix.map((row) => row.slice());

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

const normalizeImportedPayload = (payload: SnapshotBundle): {
  players: Player[];
  settings: Settings;
  schedule: ScheduleMatrix;
} => {
  if (!payload || !Array.isArray(payload.players) || !payload.settings || !Array.isArray(payload.schedule)) {
    throw new Error('Invalid roster file.');
  }

  const cappedPlayers = Math.min(Math.max(payload.players.length, 1), 16);
  const cappedPeriods = TOTAL_PERIODS;

  const palette = buildColorPalette(cappedPlayers);
  const players: Player[] = payload.players.slice(0, cappedPlayers).map((player, index) => ({
    id: player.id ?? makePlayerId(),
    name: player.name?.trim() ? player.name : `Player ${index + 1}`,
    color: player.color ?? palette[index],
  }));

  const schedule = ensureScheduleShape(
    payload.schedule.map((row) => row.map(Boolean)),
    cappedPlayers,
    cappedPeriods,
  );

  const breakAfter = Math.min(
    Math.max(payload.settings.breakAfter ?? DEFAULT_SETTINGS.breakAfter, 0),
    Math.max(cappedPeriods - 1, 0),
  );

  const injured = Array.isArray(payload.settings.injuredPlayerIds)
    ? payload.settings.injuredPlayerIds.filter((id) => players.some((player) => player.id === id)).slice(0, 2)
    : [];

  const baseSettings: Settings = {
    playerCount: cappedPlayers,
    periodCount: cappedPeriods,
    activePerPeriod: ACTIVE_PER_PERIOD,
    breakAfter,
    minTotal: 0,
    maxTotal: 0,
    maxConsecutive: null,
    injuredPlayerIds: injured,
    minimizeRuns: Boolean(payload.settings.minimizeRuns),
  };

  return { players, settings: applyAutoLimits(baseSettings), schedule };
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

  const initialState = useMemo(() => {
    const baseSettings = persistedData?.settings ?? DEFAULT_SETTINGS;
    const basePlayers = persistedData?.players ?? createInitialPlayers(baseSettings.playerCount);
    const baseSchedule =
      persistedData?.schedule ?? generateSnakeSchedule({ players: basePlayers, settings: baseSettings });
    return { baseSettings, basePlayers, baseSchedule };
  }, [persistedData]);

  const getDesktopMatch = () =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false;

  const [settings, setSettings] = useState<Settings>(initialState.baseSettings);
  const [players, setPlayers] = useState<Player[]>(initialState.basePlayers);
  const [schedule, setSchedule] = useState<ScheduleMatrix>(initialState.baseSchedule);
  const [rotationMode, setRotationMode] = useState<RotationMode>('snake');
  const [scheduleHistory, setScheduleHistory] = useState<ScheduleMatrix[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [isDesktop, setIsDesktop] = useState<boolean>(getDesktopMatch);
  const [isSettingsOpen, setIsSettingsOpen] = useState<boolean>(() => getDesktopMatch());
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pushHistory = useCallback(() => {
    if (schedule.length === 0) {
      return;
    }
    setScheduleHistory((history) => [cloneSchedule(schedule), ...history].slice(0, 25));
  }, [schedule]);

  const canUndo = scheduleHistory.length > 0;
  const handleUndo = () => {
    setScheduleHistory((history) => {
      if (history.length === 0) {
        return history;
      }
      const [previous, ...rest] = history;
      setSchedule(previous);
      setStatusMessage('Reverted last change.');
      return rest;
    });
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

  const refreshRotation = useCallback(
    (mode: RotationMode, options: RefreshOptions = {}) => {
      const basePlayers = options.players ?? players;
      const baseSettings = options.settings ?? settings;
      if (basePlayers.length === 0) {
        return;
      }
      const generator =
        mode === 'snake' ? generateSnakeSchedule : generateConstrainedRandomSchedule;
      try {
        const nextSchedule = generator({ players: basePlayers, settings: baseSettings });
        if (options.addHistory !== false) {
          pushHistory();
        }
        setSchedule(nextSchedule);
        setRotationMode(mode);
        if (typeof options.message === 'string') {
          setStatusMessage(options.message);
        } else if (!options.silent) {
          setStatusMessage('Rotation refreshed.');
        }
      } catch (error) {
        const fallback = error instanceof Error ? error.message : 'Unable to build rotation.';
        setStatusMessage(fallback);
      }
    },
    [players, settings, pushHistory],
  );

  const triggerAutoRefresh = useCallback(
    (nextSettings: Settings, nextPlayers: Player[], message = 'Rotation refreshed.') => {
      refreshRotation(rotationMode, {
        settings: nextSettings,
        players: nextPlayers,
        message,
      });
    },
    [refreshRotation, rotationMode],
  );

  const toggleSettings = () => {
    if (isDesktop) {
      setIsSettingsOpen(true);
      return;
    }
    setIsSettingsOpen((prev) => !prev);
  };

  const handlePlayerCountChange = (count: number) => {
    const nextCount = Math.max(5, Math.min(count, 16));
    const nextPlayers = resizePlayers(players, nextCount);
    const nextSettings = applyAutoLimits({ ...settings, playerCount: nextCount });
    setPlayers(nextPlayers);
    setSettings(nextSettings);
    triggerAutoRefresh(nextSettings, nextPlayers, 'Rotation refreshed for new roster size.');
  };

  const handlePlayerNameChange = (playerId: string, name: string) => {
    setPlayers((prev) =>
      prev.map((player) => (player.id === playerId ? { ...player, name } : player)),
    );
  };

  const handleToggleInjury = (playerId: string) => {
    const isSelected = settings.injuredPlayerIds.includes(playerId);
    if (isSelected) {
      const nextIds = settings.injuredPlayerIds.filter((id) => id !== playerId);
      const nextSettings = { ...settings, injuredPlayerIds: nextIds };
      setSettings(nextSettings);
      triggerAutoRefresh(nextSettings, players, 'Rotation refreshed for injury update.');
      return;
    }
    if (settings.injuredPlayerIds.length >= 2) {
      return;
    }
    const nextIds = [...settings.injuredPlayerIds, playerId];
    const nextSettings = { ...settings, injuredPlayerIds: nextIds };
    setSettings(nextSettings);
    triggerAutoRefresh(nextSettings, players, 'Rotation refreshed for injury update.');
  };

  const handleToggleMinimizeRuns = (value: boolean) => {
    if (value === settings.minimizeRuns) {
      return;
    }
    const nextSettings = applyAutoLimits({ ...settings, minimizeRuns: value });
    setSettings(nextSettings);
    triggerAutoRefresh(nextSettings, players);
  };

  const handleGenerateSnake = () => {
    refreshRotation('snake', { message: 'Applied default snake order.' });
  };

  const handleGenerateRandom = () => {
    refreshRotation('random', { message: 'Created a fresh random rotation.' });
  };

  const handleToggleCell = (playerId: string, periodIndex: number) => {
    const rowIndex = playerIndexById.get(playerId);
    if (typeof rowIndex === 'undefined') {
      return;
    }
    pushHistory();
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
    const rowIndex = playerIndexById.get(playerId);
    if (typeof rowIndex === 'undefined') {
      return;
    }
    pushHistory();
    setSchedule((prev) => {
      if (!prev[rowIndex]) {
        return prev;
      }
      const next = prev.map((row) => row.slice());
      next[rowIndex][periodIndex] = true;
      return next;
    });
  };

  const handleClearSchedule = () => {
    pushHistory();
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
      setScheduleHistory([]);
      setRotationMode('snake');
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
          onPlayerNameChange={handlePlayerNameChange}
          onToggleInjury={handleToggleInjury}
          onToggleMinimizeRuns={handleToggleMinimizeRuns}
          onGenerateSnake={handleGenerateSnake}
          onGenerateRandom={handleGenerateRandom}
        />
      </aside>

      <div className="app-content">
        <main className="main-column">
          <RosterBoard
            players={players}
            settings={settings}
            schedule={schedule}
            periodLoads={periodLoads}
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
            <button type="button" onClick={handleUndo} disabled={!canUndo}>
              Undo
            </button>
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
            {violations.length > 0 && (
              <ul className="inline-violations" role="alert">
                {violations.map((violation) => (
                  <li key={violation.id}>{violation.message}</li>
                ))}
              </ul>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}

export default App;
