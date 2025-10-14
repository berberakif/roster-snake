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

const longestRun = (flags: boolean[]): number => {
  let best = 0;
  let current = 0;
  for (const flag of flags) {
    if (flag) {
      current += 1;
      best = Math.max(best, current);
    } else {
      current = 0;
    }
  }
  return best;
};

export const evaluateViolations = (
  schedule: ScheduleMatrix,
  players: Player[],
  settings: Settings,
): Violation[] => {
  const violations: Violation[] = [];
  const periodCount = settings.periodCount;

  // Period capacity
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

  const breakAfter = Math.min(Math.max(settings.breakAfter, 0), periodCount);
  const breakHasGap = breakAfter > 0 && breakAfter < periodCount;

  players.forEach((player, rowIndex) => {
    const row = schedule[rowIndex] ?? [];
    const total = row.reduce((sum, flag) => (flag ? sum + 1 : sum), 0);

    if (settings.minTotal != null && total < settings.minTotal) {
      violations.push({
        id: `min-total-${player.id}`,
        message: `${player.name} plays ${total} (min ${settings.minTotal}).`,
        scope: 'player',
        playerId: player.id,
      });
    }

    if (settings.maxTotal != null && total > settings.maxTotal) {
      violations.push({
        id: `max-total-${player.id}`,
        message: `${player.name} plays ${total} (max ${settings.maxTotal}).`,
        scope: 'player',
        playerId: player.id,
      });
    }

    if (settings.maxConsecutive != null && settings.maxConsecutive >= 0) {
      const run = longestRun(row);
      if (run > settings.maxConsecutive) {
        violations.push({
          id: `max-consecutive-${player.id}`,
          message: `${player.name} plays ${run} in a row (limit ${settings.maxConsecutive}).`,
          scope: 'player',
          playerId: player.id,
        });
      }
    }

    if (breakAfter > 0) {
      const firstHalf = row.slice(0, breakAfter);
      const firstRun = longestRun(firstHalf);
      if (settings.maxConsecutiveH1 != null && firstRun > settings.maxConsecutiveH1) {
        violations.push({
          id: `max-consecutive-h1-${player.id}`,
          message: `${player.name} plays ${firstRun} in a row before break (limit ${settings.maxConsecutiveH1}).`,
          scope: 'player',
          playerId: player.id,
        });
      }
    }

    if (breakAfter < periodCount) {
      const secondHalf = row.slice(breakAfter);
      const secondRun = longestRun(secondHalf);
      if (settings.maxConsecutiveH2 != null && secondRun > settings.maxConsecutiveH2) {
        violations.push({
          id: `max-consecutive-h2-${player.id}`,
          message: `${player.name} plays ${secondRun} in a row after break (limit ${settings.maxConsecutiveH2}).`,
          scope: 'player',
          playerId: player.id,
        });
      }
    }

    if (!settings.allowAcrossBreak && breakHasGap) {
      const before = row[breakAfter - 1] ?? false;
      const after = row[breakAfter] ?? false;
      if (before && after) {
        violations.push({
          id: `across-break-${player.id}`,
          message: `${player.name} plays across the break (period ${breakAfter} and ${breakAfter + 1}).`,
          scope: 'player',
          playerId: player.id,
          periodIndices: [breakAfter - 1, breakAfter],
        });
      }
    }
  });

  return violations;
};
