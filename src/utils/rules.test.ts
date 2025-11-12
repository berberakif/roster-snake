import { describe, expect, it } from 'vitest';
import type { Player, ScheduleMatrix, Settings } from '../types';
import { computeAppearanceCounts, evaluateViolations } from './rules';

const players: Player[] = [
  { id: 'p1', name: 'Alice', color: '#f87171' },
  { id: 'p2', name: 'Ben', color: '#60a5fa' },
  { id: 'p3', name: 'Cara', color: '#34d399' },
];

const createSettings = (overrides: Partial<Settings> = {}): Settings => ({
  playerCount: players.length,
  periodCount: 4,
  activePerPeriod: 2,
  breakAfter: 2,
  minTotal: 1,
  maxTotal: 3,
  maxConsecutive: null,
  injuredPlayerIds: [],
  minimizeRuns: false,
  ...overrides,
});

describe('computeAppearanceCounts', () => {
  it('counts appearances per player row', () => {
    const schedule: ScheduleMatrix = [
      [true, false, false, true],
      [false, true, false, false],
      [false, false, true, true],
    ];

    const counts = computeAppearanceCounts(schedule, players);
    expect(counts).toEqual({
      p1: 2,
      p2: 1,
      p3: 2,
    });
  });
});

describe('evaluateViolations', () => {
  it('returns no violations for a balanced plan', () => {
    const schedule: ScheduleMatrix = [
      [true, false, false, true],
      [false, true, false, false],
      [false, false, true, false],
    ];

    const violations = evaluateViolations(schedule, players, createSettings());
    expect(violations).toHaveLength(0);
  });

  it('flags capacity overflow', () => {
    const schedule: ScheduleMatrix = [
      [true, false, false, false],
      [true, false, false, false],
      [true, false, false, false],
    ];

    const violations = evaluateViolations(schedule, players, createSettings());
    expect(violations).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'period-capacity-0' })]),
    );
  });

  it('applies min and max totals', () => {
    const schedule: ScheduleMatrix = [
      [true, false, false, false],
      [true, true, true, true],
      [false, false, false, false],
    ];

    const settings = createSettings({ minTotal: 2, maxTotal: 3 });
    const violations = evaluateViolations(schedule, players, settings);
    expect(violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'min-total-p3' }),
        expect.objectContaining({ id: 'max-total-p2' }),
      ]),
    );
  });

  it('honours global consecutive limits with a halftime reset', () => {
    const schedule: ScheduleMatrix = [
      [true, true, true, false],
      [false, false, false, false],
      [false, false, false, false],
    ];

    const settings = createSettings({ maxConsecutive: 1 });
    const violations = evaluateViolations(schedule, players, settings);
    expect(violations).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'max-consecutive-p1' })]),
    );
  });

  it('prevents injured players from playing back-to-back outside halftime', () => {
    const schedule: ScheduleMatrix = [
      [true, true, false, false],
      [false, false, false, false],
      [false, false, false, false],
    ];

    const settings = createSettings({ injuredPlayerIds: ['p1'] });
    const violations = evaluateViolations(schedule, players, settings);
    expect(violations).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: 'injured-spacing-p1-1' })]),
    );
  });
});
