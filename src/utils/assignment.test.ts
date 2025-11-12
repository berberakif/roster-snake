import { describe, expect, it } from 'vitest';
import type { Player, ScheduleMatrix, Settings } from '../types';
import { generateConstrainedRandomSchedule, generateSnakeSchedule } from './assignment';

const makePlayers = (count: number): Player[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    name: `Player ${index + 1}`,
    color: '#f87171',
  }));

const buildSettings = (playerCount: number): Settings => ({
  playerCount,
  periodCount: 8,
  activePerPeriod: 5,
  breakAfter: 4,
  minTotal: Math.round((40 / playerCount) - 1),
  maxTotal: Math.min(8, Math.round(40 / playerCount + 1)),
  maxConsecutive: 3,
  injuredPlayerIds: [],
  minimizeRuns: false,
});

const extractPeriodAssignments = (schedule: ScheduleMatrix): number[][] => {
  const grid: number[][] = [];
  const periodCount = schedule[0]?.length ?? 0;
  for (let period = 0; period < periodCount; period += 1) {
    const assigned: number[] = [];
    schedule.forEach((row, playerIndex) => {
      if (row[period]) {
        assigned.push(playerIndex);
      }
    });
    grid.push(assigned);
  }
  return grid;
};

describe('generateSnakeSchedule', () => {
  it('walks the roster in a continuous wave', () => {
    const players = makePlayers(8);
    const settings = buildSettings(players.length);
    const schedule = generateSnakeSchedule({ players, settings });
    const periods = extractPeriodAssignments(schedule);

    expect(periods[0]).toEqual([0, 1, 2, 3, 4]);
    expect([...periods[1]].sort()).toEqual([0, 1, 5, 6, 7]);
    expect([...periods[2]].sort()).toEqual([2, 3, 4, 5, 6]);
  });
});

describe('generateConstrainedRandomSchedule', () => {
  it('respects injured spacing and total limits', () => {
    const players = makePlayers(10);
    const settings: Settings = {
      ...buildSettings(players.length),
      minTotal: 3,
      maxTotal: 5,
      maxConsecutive: 3,
      injuredPlayerIds: [players[0].id, players[1].id],
      minimizeRuns: true,
    };

    const schedule = generateConstrainedRandomSchedule({ players, settings });
    const periodCount = settings.periodCount;
    const counts = schedule.map((row) => row.filter(Boolean).length);

    counts.forEach((total) => {
      expect(total).toBeGreaterThanOrEqual(settings.minTotal);
      expect(total).toBeLessThanOrEqual(settings.maxTotal);
    });

    for (let period = 0; period < periodCount; period += 1) {
      const activePlayers = schedule.reduce((list, row, index) => {
        if (row[period]) {
          list.push(index);
        }
        return list;
      }, [] as number[]);
      expect(activePlayers).toHaveLength(settings.activePerPeriod);
      expect(new Set(activePlayers).size).toBe(settings.activePerPeriod);
    }

    settings.injuredPlayerIds.forEach((injuredId) => {
      const rowIndex = players.findIndex((player) => player.id === injuredId);
      const row = schedule[rowIndex];
      for (let period = 1; period < row.length; period += 1) {
        if (period === settings.breakAfter) {
          continue;
        }
        expect(!(row[period] && row[period - 1])).toBe(true);
      }
    });
  });
});
