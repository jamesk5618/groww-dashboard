import type { DailyPrediction, MarketSnapshot } from './groww';

// ── Server-side singleton store ──────────────────────────────
// In production, swap this for Redis / a database.

declare global {
  // eslint-disable-next-line no-var
  var __growwStore: GrowwStore | undefined;
}

interface GrowwStore {
  predictions: Record<string, DailyPrediction>;   // date → prediction
  snapshots:   Record<string, MarketSnapshot[]>;   // date → snapshots[]
}

function getStore(): GrowwStore {
  if (!global.__growwStore) {
    global.__growwStore = { predictions: {}, snapshots: {} };
  }
  return global.__growwStore;
}

export function savePrediction(date: string, pred: DailyPrediction) {
  getStore().predictions[date] = pred;
}

export function getPrediction(date: string): DailyPrediction | null {
  return getStore().predictions[date] ?? null;
}

export function saveSnapshot(date: string, snap: MarketSnapshot) {
  const store = getStore();
  if (!store.snapshots[date]) store.snapshots[date] = [];
  store.snapshots[date].push(snap);
  // Keep last 24 snapshots per day
  if (store.snapshots[date].length > 24) store.snapshots[date].shift();
}

export function getSnapshots(date: string): MarketSnapshot[] {
  return getStore().snapshots[date] ?? [];
}

export function getHistoryDates(): string[] {
  return Object.keys(getStore().predictions).sort().reverse();
}
