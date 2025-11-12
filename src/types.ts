export type Player = {
  id: string;
  name: string;
  color: string;
};

export type Settings = {
  playerCount: number;
  periodCount: number;
  activePerPeriod: number;
  breakAfter: number;
  minTotal: number;
  maxTotal: number;
  maxConsecutive: number | null;
  injuredPlayerIds: string[];
  minimizeRuns: boolean;
};

export type ScheduleMatrix = boolean[][];

export type ExportPayload = {
  players: Player[];
  settings: Settings;
  schedule: ScheduleMatrix;
};

export type ChangeLogEntry = {
  id: string;
  timestamp: number;
  message: string;
  tone: 'warning' | 'resolve';
};

export type SnapshotBundle = ExportPayload & {
  changelog?: ChangeLogEntry[];
};
