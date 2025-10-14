export type Player = {
  id: string;
  name: string;
  color: string;
  rating: number;
  note: string;
};

export type Settings = {
  playerCount: number;
  periodCount: number;
  activePerPeriod: number;
  breakAfter: number; // number of periods before the break boundary (0 means no break)
  maxConsecutive: number | null;
  maxConsecutiveH1: number | null;
  maxConsecutiveH2: number | null;
  allowAcrossBreak: boolean;
  minTotal: number | null;
  maxTotal: number | null;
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
