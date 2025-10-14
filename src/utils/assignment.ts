import type { Player, ScheduleMatrix, Settings } from '../types';

type AssignmentContext = {
  players: Player[];
  settings: Settings;
};

const createEmptyAssignments = (periodCount: number) =>
  Array.from({ length: periodCount }, () => [] as number[]);

const computeStrengths = (players: Player[]): number[] =>
  players.map((player, index) => {
    const base = Number.isFinite(player.rating) ? player.rating : 0;
    // Fall back to ordering weight to preserve relative power when ratings are equal.
    return base + (players.length - index) * 0.01;
  });

const computeDistribution = (playerCount: number, totalSlots: number): number[] => {
  const base = Math.floor(totalSlots / playerCount);
  const remainder = totalSlots % playerCount;
  const distribution = Array(playerCount).fill(base);
  for (let i = 0; i < remainder; i += 1) {
    distribution[i] += 1;
  }
  return distribution;
};

const assignmentsToSchedule = (
  assignments: number[][],
  playerCount: number,
  periodCount: number,
): ScheduleMatrix => {
  const schedule = Array.from({ length: playerCount }, () => Array(periodCount).fill(false));
  assignments.forEach((periodAssignments, periodIndex) => {
    periodAssignments.forEach((playerIndex) => {
      schedule[playerIndex][periodIndex] = true;
    });
  });
  return schedule;
};

const findEligiblePeriods = (
  assignments: number[][],
  playerIndex: number,
  activePerPeriod: number,
): number[] => {
  const eligible: number[] = [];
  assignments.forEach((period, periodIndex) => {
    if (period.length < activePerPeriod && !period.includes(playerIndex)) {
      eligible.push(periodIndex);
    }
  });
  return eligible;
};

const fillAssignments = (
  assignments: number[][],
  occurrences: number[],
  strengths: number[],
  activePerPeriod: number,
  strategy: (playerIndex: number, eligiblePeriods: number[], totals: number[]) => number | null,
): void => {
  const totals = assignments.map((period) =>
    period.reduce((sum, playerIndex) => sum + strengths[playerIndex], 0),
  );

  occurrences.forEach((playerIndex) => {
    const eligible = findEligiblePeriods(assignments, playerIndex, activePerPeriod);
    if (eligible.length === 0) {
      return;
    }
    const selected = strategy(playerIndex, eligible, totals);
    const periodIndex = selected ?? eligible[0];
    if (assignments[periodIndex].includes(playerIndex)) {
      return;
    }
    assignments[periodIndex].push(playerIndex);
    totals[periodIndex] += strengths[playerIndex];
  });
};

const buildOccurrences = (distribution: number[], order: number[]): number[] => {
  const occurrences: number[] = [];
  order.forEach((playerIndex) => {
    const count = distribution[playerIndex];
    for (let i = 0; i < count; i += 1) {
      occurrences.push(playerIndex);
    }
  });
  return occurrences;
};

const shuffleInPlace = (values: number[]): void => {
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
};

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

const topOffAssignments = (assignments: number[][], activePerPeriod: number, candidates: number[]) => {
  assignments.forEach((period) => {
    if (period.length >= activePerPeriod) {
      return;
    }
    const seen = new Set(period);
    for (const playerIndex of candidates) {
      if (period.length >= activePerPeriod) {
        break;
      }
      if (!seen.has(playerIndex)) {
        period.push(playerIndex);
        seen.add(playerIndex);
      }
    }
  });
};

export const generateRandomSchedule = ({ players, settings }: AssignmentContext): ScheduleMatrix => {
  const { periodCount, activePerPeriod } = settings;
  const playerCount = players.length;
  const totalSlots = periodCount * activePerPeriod;
  const distribution = computeDistribution(playerCount, totalSlots);
  const assignments = createEmptyAssignments(periodCount);
  const strengths = computeStrengths(players);
  const indices = players.map((_, index) => index);
  const occurrences = buildOccurrences(distribution, indices);
  shuffleInPlace(occurrences);

  fillAssignments(
    assignments,
    occurrences,
    strengths,
    activePerPeriod,
    (_playerIndex, eligible) => eligible[Math.floor(Math.random() * eligible.length)],
  );

  topOffAssignments(assignments, activePerPeriod, indices);

  return assignmentsToSchedule(assignments, playerCount, periodCount);
};

export const generateBalancedSchedule = ({
  players,
  settings,
}: AssignmentContext): ScheduleMatrix => {
  const { periodCount, activePerPeriod } = settings;
  const playerCount = players.length;
  const totalSlots = periodCount * activePerPeriod;
  const distribution = computeDistribution(playerCount, totalSlots);
  const assignments = createEmptyAssignments(periodCount);
  const strengths = computeStrengths(players);
  const sortedIndices = players
    .map((_, index) => index)
    .sort((a, b) => strengths[b] - strengths[a]);
  const occurrences = buildOccurrences(distribution, sortedIndices);

  fillAssignments(
    assignments,
    occurrences,
    strengths,
    activePerPeriod,
    (_playerIndex, eligible, totals) => {
      let target = eligible[0];
      let bestScore = totals[target];
      eligible.forEach((periodIndex) => {
        const score = totals[periodIndex];
        if (score < bestScore - 0.0001 || (Math.abs(score - bestScore) < 0.0001 && periodIndex < target)) {
          target = periodIndex;
          bestScore = score;
        }
      });
      return target;
    },
  );

  topOffAssignments(assignments, activePerPeriod, sortedIndices);

  return assignmentsToSchedule(assignments, playerCount, periodCount);
};

export const generateKeyPeriodSchedule = ({
  players,
  settings,
}: AssignmentContext): ScheduleMatrix => {
  const { periodCount, activePerPeriod, breakAfter } = settings;
  const playerCount = players.length;
  const totalSlots = periodCount * activePerPeriod;
  const distribution = computeDistribution(playerCount, totalSlots);
  const assignments = createEmptyAssignments(periodCount);
  const strengths = computeStrengths(players);

  const sortedIndices = players
    .map((_, index) => index)
    .sort((a, b) => strengths[b] - strengths[a]);
  const totals = Array(periodCount).fill(0);

  const targetPeriods = new Set<number>();
  targetPeriods.add(0);
  if (periodCount > 1) {
    targetPeriods.add(periodCount - 1);
  }
  if (breakAfter > 0 && breakAfter < periodCount) {
    targetPeriods.add(breakAfter);
  }

  const anchorPoolSize = Math.min(players.length, Math.max(activePerPeriod + 2, 7));
  const anchorPlayers = sortedIndices.slice(0, anchorPoolSize);

  const tryAssign = (periodIndex: number, playerIndex: number) => {
    if (
      distribution[playerIndex] <= 0 ||
      assignments[periodIndex].length >= activePerPeriod ||
      assignments[periodIndex].includes(playerIndex)
    ) {
      return false;
    }
    assignments[periodIndex].push(playerIndex);
    distribution[playerIndex] -= 1;
    totals[periodIndex] += strengths[playerIndex];
    return true;
  };

  targetPeriods.forEach((periodIndex) => {
    const anchors = [...anchorPlayers];
    let cursor = 0;
    while (assignments[periodIndex].length < activePerPeriod && cursor < anchors.length) {
      const playerIndex = anchors[cursor];
      tryAssign(periodIndex, playerIndex);
      cursor += 1;
    }
  });

  const remainingDistribution = distribution.map((count) => clamp(count, 0, Number.POSITIVE_INFINITY));
  const remainingOrder = sortedIndices;
  const occurrences = buildOccurrences(remainingDistribution, remainingOrder);

  fillAssignments(
    assignments,
    occurrences,
    strengths,
    activePerPeriod,
    (_playerIndex, eligible, currentTotals) => {
      let target = eligible[0];
      let bestScore = currentTotals[target];
      eligible.forEach((periodIndex) => {
        const score = currentTotals[periodIndex];
        if (score < bestScore - 0.0001 || (Math.abs(score - bestScore) < 0.0001 && periodIndex < target)) {
          target = periodIndex;
          bestScore = score;
        }
      });
      return target;
    },
  );

  topOffAssignments(assignments, activePerPeriod, sortedIndices);

  return assignmentsToSchedule(assignments, playerCount, periodCount);
};

export const generateSnakeSchedule = ({ players, settings }: AssignmentContext): ScheduleMatrix => {
  const { periodCount, activePerPeriod } = settings;
  const playerCount = players.length;
  const assignments = createEmptyAssignments(periodCount);

  const indices = players.map((_, index) => index);
  const sequence: number[] = [];
  let forward = true;
  let order = [...indices];

  const totalSlots = periodCount * activePerPeriod;
  while (sequence.length < totalSlots + playerCount) {
    sequence.push(...order);
    forward = !forward;
    order = forward ? [...indices] : [...indices].reverse();
  }

  let pointer = 0;
  for (let period = 0; period < periodCount; period += 1) {
    const seen = new Set<number>();
    while (assignments[period].length < activePerPeriod && pointer < sequence.length) {
      const playerIndex = sequence[pointer];
      pointer += 1;
      if (seen.has(playerIndex)) {
        continue;
      }
      assignments[period].push(playerIndex);
      seen.add(playerIndex);
    }

    // Fallback: if we somehow failed to fill the period (due to limited unique players),
    // fill remaining slots with best available players not yet used.
    if (assignments[period].length < activePerPeriod) {
      indices.forEach((playerIndex) => {
        if (assignments[period].length < activePerPeriod && !assignments[period].includes(playerIndex)) {
          assignments[period].push(playerIndex);
        }
      });
    }
  }

  return assignmentsToSchedule(assignments, playerCount, periodCount);
};

export const AssignmentStrategies = {
  random: generateRandomSchedule,
  balanced: generateBalancedSchedule,
  anchor: generateKeyPeriodSchedule,
  snake: generateSnakeSchedule,
};
