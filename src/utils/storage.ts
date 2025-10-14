import type { SnapshotBundle } from '../types';

const STORAGE_KEY = 'snake-roster-v1';

export const loadRosterSnapshot = (): SnapshotBundle | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as SnapshotBundle;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
};

export const saveRosterSnapshot = (payload: SnapshotBundle) => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore quota/security errors; persistence is best-effort.
  }
};

export const clearRosterSnapshot = () => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore errors triggered by storage restrictions.
  }
};
