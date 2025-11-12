import type { Player, ScheduleMatrix, Settings } from '../types';

type AssignmentContext = {
  players: Player[];
  settings: Settings;
};

const buildEmptySchedule = (playerCount: number, periodCount: number): ScheduleMatrix =>
  Array.from({ length: playerCount }, () => Array(periodCount).fill(false));

const assignPeriod = (
  schedule: ScheduleMatrix,
  periodIndex: number,
  playerIndices: number[],
): void => {
  playerIndices.forEach((playerIndex) => {
    schedule[playerIndex][periodIndex] = true;
  });
};

export const generateSnakeSchedule = ({ players, settings }: AssignmentContext): ScheduleMatrix => {
  const { periodCount, activePerPeriod } = settings;
  const playerCount = players.length;
  if (playerCount === 0 || periodCount === 0) {
    return [];
  }

  const schedule = buildEmptySchedule(playerCount, periodCount);
  let cursor = 0;

  for (let period = 0; period < periodCount; period += 1) {
    const picks: number[] = [];
    for (let slot = 0; slot < activePerPeriod; slot += 1) {
      const playerIndex = (cursor + slot) % playerCount;
      if (!picks.includes(playerIndex)) {
        picks.push(playerIndex);
      }
    }
    assignPeriod(schedule, period, picks);
    cursor = (cursor + activePerPeriod) % playerCount;
  }

  return schedule;
};

const shuffleInPlace = (values: number[]): void => {
  for (let i = values.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
};

const isAcrossBreak = (periodIndex: number, previousPeriod: number, breakAfter: number): boolean =>
  breakAfter > 0 && periodIndex === breakAfter && previousPeriod === breakAfter - 1;

const nextRunLength = (
  currentPeriod: number,
  previousPeriod: number,
  currentRun: number,
  breakAfter: number,
): number => {
  if (previousPeriod === currentPeriod - 1 && !isAcrossBreak(currentPeriod, previousPeriod, breakAfter)) {
    return currentRun + 1;
  }
  return 1;
};

type BuildAttemptParams = {
  players: Player[];
  settings: Settings;
  injuredIds: Set<string>;
};

const MAX_ATTEMPTS = 60;

const tryBuildRandomSchedule = ({
  players,
  settings,
  injuredIds,
}: BuildAttemptParams): ScheduleMatrix | null => {
  const { periodCount, activePerPeriod, minTotal, maxTotal, breakAfter, maxConsecutive, minimizeRuns } =
    settings;
  const playerCount = players.length;
  const schedule = buildEmptySchedule(playerCount, periodCount);

  const counts = Array(playerCount).fill(0);
  const runLengths = Array(playerCount).fill(0);
  const lastPlayed = Array(playerCount).fill(-Infinity);

  for (let period = 0; period < periodCount; period += 1) {
    const assigned = new Set<number>();
    for (let slot = 0; slot < activePerPeriod; slot += 1) {
      const candidates: number[] = [];
      for (let playerIndex = 0; playerIndex < playerCount; playerIndex += 1) {
        if (assigned.has(playerIndex)) {
          continue;
        }
        if (counts[playerIndex] >= maxTotal) {
          continue;
        }
        const lastPeriod = lastPlayed[playerIndex];
        const acrossBreak = isAcrossBreak(period, lastPeriod, breakAfter);
        const consecutive = lastPeriod === period - 1 && !acrossBreak;
        if (injuredIds.has(players[playerIndex]?.id ?? '') && consecutive) {
          continue;
        }
        const projectedRun = nextRunLength(period, lastPeriod, runLengths[playerIndex], breakAfter);
        if (minimizeRuns && maxConsecutive != null && projectedRun > maxConsecutive) {
          continue;
        }
        candidates.push(playerIndex);
      }

      if (candidates.length === 0) {
        return null;
      }

      shuffleInPlace(candidates);
      candidates.sort((a, b) => {
        const deficitA = Math.max(0, minTotal - counts[a]);
        const deficitB = Math.max(0, minTotal - counts[b]);
        if (deficitA === deficitB) {
          return 0;
        }
        return deficitB - deficitA;
      });

      const pick = candidates[0];
      assigned.add(pick);
      schedule[pick][period] = true;
      counts[pick] += 1;

      const lastPeriod = lastPlayed[pick];
      if (isAcrossBreak(period, lastPeriod, breakAfter)) {
        runLengths[pick] = 1;
      } else if (lastPeriod === period - 1) {
        runLengths[pick] += 1;
      } else {
        runLengths[pick] = 1;
      }
      lastPlayed[pick] = period;
    }
  }

  if (counts.some((value) => value < minTotal)) {
    return null;
  }

  return schedule;
};

export const generateConstrainedRandomSchedule = ({
  players,
  settings,
}: AssignmentContext): ScheduleMatrix => {
  const injuredIds = new Set(settings.injuredPlayerIds);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const candidate = tryBuildRandomSchedule({ players, settings, injuredIds });
    if (candidate) {
      return candidate;
    }
  }
  throw new Error('Unable to build a random rotation with the current constraints.');
};
