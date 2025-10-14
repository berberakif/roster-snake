import { describe, expect, it } from 'vitest';
import type { Player, ScheduleMatrix, Settings } from '../types';
import { computeAppearanceCounts, evaluateViolations } from './rules';

const players: Player[] = [
  { id: 'p1', name: 'Alice', color: '#f87171', rating: 3, note: '' },
  { id: 'p2', name: 'Ben', color: '#60a5fa', rating: 3, note: '' },
  { id: 'p3', name: 'Cara', color: '#34d399', rating: 4, note: '' },
];

const createSettings = (overrides: Partial<Settings> = {}): Settings => ({
  playerCount: players.length,
  periodCount: 4,
  activePerPeriod: 2,
  breakAfter: 2,
  maxConsecutive: null,
  maxConsecutiveH1: null,
  maxConsecutiveH2: null,
  allowAcrossBreak: true,
  minTotal: null,
  maxTotal: null,
  ...overrides,
});

const duplicateSchedule = (matrix: ScheduleMatrix): ScheduleMatrix =>
  matrix.map((row) => row.slice());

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

  it('treats missing rows as zero appearances', () => {
    const schedule: ScheduleMatrix = [
      [false, false, false, false],
      [true, true, false, false],
    ];

    const counts = computeAppearanceCounts(schedule, players);
    expect(counts.p3).toBe(0);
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

  it('flags period capacity overflow', () => {
    const overloaded: ScheduleMatrix = [
      [true, false, false, false],
      [true, false, false, false],
      [true, false, false, false],
    ];

    const violations = evaluateViolations(overloaded, players, createSettings());
    expect(violations).toContainEqual(
      expect.objectContaining({
        id: 'period-capacity-0',
      }),
    );
  });

  it('honors global max consecutive appearances', () => {
    const consecutive: ScheduleMatrix = [
      [true, true, true, false],
      [false, false, false, false],
      [false, false, false, false],
    ];

    const settings = createSettings({ maxConsecutive: 2 });
    const violations = evaluateViolations(consecutive, players, settings);
    expect(violations).toContainEqual(
      expect.objectContaining({
        id: 'max-consecutive-p1',
      }),
    );
  });

  it('applies half-specific consecutive limits', () => {
    const schedule: ScheduleMatrix = [
      [true, true, false, false],
      [false, false, false, false],
      [false, false, false, false],
    ];

    const settings = createSettings({ maxConsecutiveH1: 1 });
    const violations = evaluateViolations(schedule, players, settings);
    expect(violations).toContainEqual(
      expect.objectContaining({
        id: 'max-consecutive-h1-p1',
      }),
    );
  });

  it('prevents back-to-back across the main break when disabled', () => {
    const schedule: ScheduleMatrix = [
      [false, true, true, false],
      [false, false, false, false],
      [false, false, false, false],
    ];

    const settings = createSettings({ allowAcrossBreak: false });
    const violations = evaluateViolations(schedule, players, settings);
    expect(violations).toContainEqual(
      expect.objectContaining({
        id: 'across-break-p1',
      }),
    );
  });

  it('checks min and max total appearances', () => {
    const schedule: ScheduleMatrix = [
      [true, false, false, false],
      [true, true, true, true],
      [false, false, false, false],
    ];

    const settings = createSettings({ minTotal: 2, maxTotal: 3 });
    const violations = evaluateViolations(schedule, players, settings);

    expect(violations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: 'min-total-p1' }),
        expect.objectContaining({ id: 'max-total-p2' }),
        expect.objectContaining({ id: 'min-total-p3' }),
      ]),
    );
  });

  it('respects updated period counts when validating halves', () => {
    const schedule: ScheduleMatrix = duplicateSchedule([
      [false, false, false, true, true, true],
      [false, false, false, false, false, false],
      [false, false, false, false, false, false],
    ]);

    const settings = createSettings({
      periodCount: 6,
      breakAfter: 3,
      maxConsecutiveH2: 2,
    });

    const violations = evaluateViolations(schedule, players, settings);
    expect(violations).toContainEqual(
      expect.objectContaining({
        id: 'max-consecutive-h2-p1',
      }),
    );
  });
});
