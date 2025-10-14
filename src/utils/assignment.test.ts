import { describe, expect, it } from 'vitest';
import type { Player, Settings } from '../types';
import {
  generateBalancedSchedule,
  generateKeyPeriodSchedule,
  generateRandomSchedule,
  generateSnakeSchedule,
} from './assignment';

const samplePlayers: Player[] = [
  { id: 'p1', name: 'A', color: '#f87171', rating: 5, note: '' },
  { id: 'p2', name: 'B', color: '#60a5fa', rating: 4, note: '' },
  { id: 'p3', name: 'C', color: '#34d399', rating: 3, note: '' },
  { id: 'p4', name: 'D', color: '#fbbf24', rating: 2, note: '' },
  { id: 'p5', name: 'E', color: '#a855f7', rating: 1, note: '' },
  { id: 'p6', name: 'F', color: '#f472b6', rating: 1, note: '' },
  { id: 'p7', name: 'G', color: '#22d3ee', rating: 1, note: '' },
  { id: 'p8', name: 'H', color: '#94a3b8', rating: 1, note: '' },
  { id: 'p9', name: 'I', color: '#4ade80', rating: 1, note: '' },
  { id: 'p10', name: 'J', color: '#f97316', rating: 1, note: '' },
];

const sampleSettings: Settings = {
  playerCount: samplePlayers.length,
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

const getPeriodAssignments = (schedule: boolean[][]) => {
  const periods: number[][] = [];
  const periodCount = schedule[0]?.length ?? 0;
  for (let period = 0; period < periodCount; period += 1) {
    const assigned: number[] = [];
    schedule.forEach((row, playerIndex) => {
      if (row[period]) {
        assigned.push(playerIndex);
      }
    });
    periods.push(assigned);
  }
  return periods;
};

const validateStructure = (schedule: boolean[][], settings: Settings) => {
  const periods = getPeriodAssignments(schedule);
  periods.forEach((assigned) => {
    expect(assigned.length).toBe(settings.activePerPeriod);
    const unique = new Set(assigned);
    expect(unique.size).toBe(assigned.length);
  });

  const appearanceCounts = schedule.map((row) => row.filter(Boolean).length);
  const min = Math.min(...appearanceCounts);
  const max = Math.max(...appearanceCounts);
  expect(max - min).toBeLessThanOrEqual(2);
};

describe('assignment strategies', () => {
  it('random assignment honours structure', () => {
    const schedule = generateRandomSchedule({ players: samplePlayers, settings: sampleSettings });
    validateStructure(schedule, sampleSettings);
  });

  it('balanced assignment keeps period power close', () => {
    const schedule = generateBalancedSchedule({ players: samplePlayers, settings: sampleSettings });
    validateStructure(schedule, sampleSettings);
    const periods = getPeriodAssignments(schedule);
    const totals = periods.map((assigned) =>
      assigned.reduce((sum, index) => sum + (samplePlayers[index]?.rating ?? 0), 0),
    );
    const min = Math.min(...totals);
    const max = Math.max(...totals);
    expect(max - min).toBeLessThanOrEqual(samplePlayers[0].rating);
  });

  it('anchor assignment prioritises elite players in key periods', () => {
    const schedule = generateKeyPeriodSchedule({ players: samplePlayers, settings: sampleSettings });
    validateStructure(schedule, sampleSettings);
    const periods = getPeriodAssignments(schedule);
    const targetIndices = new Set<number>([0, sampleSettings.periodCount - 1, sampleSettings.breakAfter]);
    const anchorPoolSize = Math.min(samplePlayers.length, Math.max(sampleSettings.activePerPeriod + 2, 7));
    const anchorPool = new Set(Array.from({ length: anchorPoolSize }, (_, index) => index));

    targetIndices.forEach((periodIndex) => {
      if (periodIndex < 0 || periodIndex >= periods.length) {
        return;
      }
      const assigned = periods[periodIndex];
      assigned.forEach((playerIndex) => {
        expect(anchorPool.has(playerIndex)).toBe(true);
      });
    });
  });

  it('snake assignment follows deterministic wave', () => {
    const schedule = generateSnakeSchedule({ players: samplePlayers, settings: sampleSettings });
    validateStructure(schedule, sampleSettings);
    const periods = getPeriodAssignments(schedule);
    const firstPeriod = periods[0];
    expect(firstPeriod).toEqual([0, 1, 2, 3, 4]);
    const secondPeriod = periods[1];
    expect(secondPeriod).toEqual([5, 6, 7, 8, 9]);
  });
});
