import type { CSSProperties, DragEvent, KeyboardEvent } from 'react';
import type { Player, ScheduleMatrix, Settings } from '../types';

type Props = {
  players: Player[];
  settings: Settings;
  schedule: ScheduleMatrix;
  periodLoads: number[];
  periodPower: number[];
  playerViolationCounts: Record<string, number>;
  periodViolations: Set<number>;
  onToggleCell: (playerId: string, periodIndex: number) => void;
  onAssignPlayer: (playerId: string, periodIndex: number) => void;
};

const DRAG_MIME = 'text/plain';

const isBreakDivider = (breakAfter: number, periodIndex: number) =>
  breakAfter > 0 && periodIndex === breakAfter - 1;

export const RosterBoard = ({
  players,
  settings,
  schedule,
  periodLoads,
  periodPower,
  playerViolationCounts,
  periodViolations,
  onToggleCell,
  onAssignPlayer,
}: Props) => {
  const columnTemplate = `160px repeat(${settings.periodCount}, minmax(0, 1fr))`;

  const badgeInitials = (name: string) =>
    name
      .split(' ')
      .map((part) => part.charAt(0).toUpperCase())
      .slice(0, 2)
      .join('');

  const hasPlayerViolations = (playerId: string) => (playerViolationCounts[playerId] ?? 0) > 0;

  const playerWarningLabel = (playerId: string) => {
    const count = playerViolationCounts[playerId] ?? 0;
    if (count === 0) {
      return null;
    }
    return `${count} warning${count === 1 ? '' : 's'} for this player`;
  };

  const headerClass = (column: number) => {
    const classes = ['board-header-cell'];
    if (isBreakDivider(settings.breakAfter, column)) {
      classes.push('is-break');
    }
    if (periodViolations.has(column)) {
      classes.push('has-violation');
    }
    return classes.join(' ');
  };

  const cellClass = (playerId: string, column: number, isActive: boolean) => {
    const classes = ['board-cell'];
    if (isActive) {
      classes.push('is-active');
    }
    if (isBreakDivider(settings.breakAfter, column)) {
      classes.push('is-break');
    }
    if (hasPlayerViolations(playerId) || periodViolations.has(column)) {
      classes.push('has-warning');
    }
    return classes.join(' ');
  };

  const handleBadgeDragStart = (playerId: string) => (event: DragEvent<HTMLButtonElement>) => {
    event.dataTransfer.setData(DRAG_MIME, playerId);
    event.dataTransfer.effectAllowed = 'copyMove';
  };

  const handleCellDragOver = (playerId: string) => (event: DragEvent<HTMLButtonElement>) => {
    const draggedId = event.dataTransfer.getData(DRAG_MIME);
    if (draggedId === playerId) {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
    }
  };

  const handleCellDrop =
    (playerId: string, periodIndex: number) => (event: DragEvent<HTMLButtonElement>) => {
      const draggedId = event.dataTransfer.getData(DRAG_MIME);
      if (draggedId === playerId) {
        event.preventDefault();
        onAssignPlayer(playerId, periodIndex);
      }
    };

  const focusCell = (rowIndex: number, columnIndex: number) => {
    const selector = `[data-player-index="${rowIndex}"][data-period-index="${columnIndex}"]`;
    const target = document.querySelector<HTMLButtonElement>(selector);
    if (target) {
      target.focus();
    }
  };

  const handleCellKeyDown =
    (playerId: string, periodIndex: number, rowIndex: number) =>
    (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onToggleCell(playerId, periodIndex);
        return;
      }

      if (event.key === 'Backspace' || event.key === 'Delete') {
        event.preventDefault();
        onToggleCell(playerId, periodIndex);
        return;
      }

      if (event.key === 'ArrowRight') {
        event.preventDefault();
        const next = (periodIndex + 1) % settings.periodCount;
        focusCell(rowIndex, next);
        return;
      }

      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        const next = (periodIndex - 1 + settings.periodCount) % settings.periodCount;
        focusCell(rowIndex, next);
        return;
      }

      if (event.key === 'ArrowUp') {
        event.preventDefault();
        const prevRow = (rowIndex - 1 + players.length) % players.length;
        focusCell(prevRow, periodIndex);
        return;
      }

      if (event.key === 'ArrowDown') {
        event.preventDefault();
        const nextRow = (rowIndex + 1) % players.length;
        focusCell(nextRow, periodIndex);
      }
    };

  return (
    <section className="panel board-panel">
      <h2 className="panel-title">Board</h2>
      <div className="board-wrapper">
        <div className="board-grid">
          <div className="board-header board-header--sticky" style={{ gridTemplateColumns: columnTemplate }}>
            <div className="board-header-cell board-header-cell--label">
              <span>Player</span>
            </div>
            {periodLoads.map((count, column) => (
              <div
                key={`header-${column}`}
                className={headerClass(column)}
              >
                <div className="period-number">P{column + 1}</div>
                <div className="period-load">
                  {count}/{settings.activePerPeriod}
                </div>
                <div className="period-power" aria-label={`Period ${column + 1} power ${periodPower[column]}`}>
                  Power {periodPower[column]}
                </div>
                {periodViolations.has(column) && (
                  <span className="header-warning" aria-label={`Warnings in period ${column + 1}`}>
                    !
                  </span>
                )}
              </div>
            ))}
          </div>

          {players.map((player, rowIndex) => {
            const row = schedule[rowIndex] ?? [];
            const rowStyle = {
              gridTemplateColumns: columnTemplate,
              '--player-color': player.color,
            } as CSSProperties;
            return (
              <div
                className={`board-row ${hasPlayerViolations(player.id) ? 'has-warning' : ''}`}
                key={player.id}
                style={rowStyle}
              >
                <div className="board-row-label">
                  <div className="player-chip" style={{ backgroundColor: player.color }} aria-hidden />
                  <div
                    className="player-name"
                    title={player.note ? `${player.name} — ${player.note}` : player.name}
                  >
                    {player.name}
                  </div>
                  {hasPlayerViolations(player.id) && (
                    <span className="player-warning" aria-label={playerWarningLabel(player.id) ?? undefined}>
                      {playerViolationCounts[player.id]}
                    </span>
                  )}
                  <button
                    type="button"
                    className="player-badge"
                    draggable
                    onDragStart={handleBadgeDragStart(player.id)}
                    title={`Drag ${player.name}`}
                  >
                    {badgeInitials(player.name)}
                  </button>
                </div>
                {row.map((isActive, column) => (
                  <button
                    type="button"
                    key={`${player.id}-${column}`}
                    className={cellClass(player.id, column, isActive)}
                    onClick={() => onToggleCell(player.id, column)}
                    onKeyDown={handleCellKeyDown(player.id, column, rowIndex)}
                    onDragOver={handleCellDragOver(player.id)}
                    onDrop={handleCellDrop(player.id, column)}
                    data-player-index={rowIndex}
                    data-period-index={column}
                    aria-pressed={isActive}
                    aria-label={`${player.name} period ${column + 1}`}
                  >
                    {isActive ? (
                      <span className="cell-initials">
                        {badgeInitials(player.name)}
                      </span>
                    ) : (
                      <span className="cell-placeholder" aria-hidden>
                        •
                      </span>
                    )}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>
      <p className="board-hint">
        Drag a player badge onto their row to mark an appearance. Click a filled cell to clear.
      </p>
    </section>
  );
};
