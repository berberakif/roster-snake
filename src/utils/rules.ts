import type { Player, ScheduleMatrix, Settings } from '../types';

export type Violation = {
  id: string;
  message: string;
  playerId?: string;
  periodIndices?: number[];
  scope: 'player' | 'period';
};

export const computeAppearanceCounts = (
  schedule: ScheduleMatrix,
  players: Player[],
): Record<string, number> => {
  const counts: Record<string, number> = {};
  players.forEach((player, rowIndex) => {
    const row = schedule[rowIndex] ?? [];
    counts[player.id] = row.reduce((total, cell) => (cell ? total + 1 : total), 0);
  });

  return counts;
};

const longestRunWithBreak = (flags: boolean[], breakAfter: number): number => {
  let best = 0;
  let current = 0;
  flags.forEach((flag, index) => {
    if (breakAfter > 0 && index === breakAfter) {
      current = 0;
    }
    if (flag) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  });
  return best;
};

export const evaluateViolations = (
  schedule: ScheduleMatrix,
  players: Player[],
  settings: Settings,
): Violation[] => {
  const violations: Violation[] = [];
  const periodCount = settings.periodCount;
  const injuredIds = new Set(settings.injuredPlayerIds);
  const breakAfter = Math.min(Math.max(settings.breakAfter, 0), periodCount);

  for (let col = 0; col < periodCount; col += 1) {
    let activeCount = 0;
    for (let row = 0; row < players.length; row += 1) {
      if (schedule[row]?.[col]) {
        activeCount += 1;
      }
    }
    if (activeCount > settings.activePerPeriod) {
      violations.push({
        id: `period-capacity-${col}`,
        message: `Period ${col + 1} has ${activeCount} players (limit ${settings.activePerPeriod}).`,
        scope: 'period',
        periodIndices: [col],
      });
    }
  }

  players.forEach((player, rowIndex) => {
    const row = schedule[rowIndex] ?? [];
    const total = row.reduce((sum, flag) => (flag ? sum + 1 : sum), 0);

    if (total < settings.minTotal) {
      violations.push({
        id: `min-total-${player.id}`,
        message: `${player.name} plays ${total} (min ${settings.minTotal}).`,
        scope: 'player',
        playerId: player.id,
      });
    }

    if (total > settings.maxTotal) {
      violations.push({
        id: `max-total-${player.id}`,
        message: `${player.name} plays ${total} (max ${settings.maxTotal}).`,
        scope: 'player',
        playerId: player.id,
      });
    }

    if (settings.maxConsecutive != null) {
      const run = longestRunWithBreak(row, breakAfter);
      if (run > settings.maxConsecutive) {
        violations.push({
          id: `max-consecutive-${player.id}`,
          message: `${player.name} plays ${run} in a row (limit ${settings.maxConsecutive}).`,
          scope: 'player',
          playerId: player.id,
        });
      }
    }

    if (injuredIds.has(player.id)) {
      for (let col = 1; col < row.length; col += 1) {
        if (col === breakAfter) {
          continue;
        }
        if (row[col] && row[col - 1]) {
          violations.push({
            id: `injured-spacing-${player.id}-${col}`,
            message: `${player.name} cannot play consecutive quarters while marked injured.`,
            scope: 'player',
            playerId: player.id,
            periodIndices: [col - 1, col],
          });
          break;
        }
      }
    }
  });

  return violations;
};
