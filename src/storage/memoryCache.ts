import type {
  DatasetCachePort,
  SavedSessionRecord,
  SavedSessionSummary,
} from '../ports/datasetCachePort';
import {
  MAX_SAVED_SESSIONS,
  selectIdsToPrune,
  sortSummariesNewestFirst,
  toSessionSummary,
} from './sessionBuilder';

export function createInMemoryCache(
  maxSessions: number = MAX_SAVED_SESSIONS,
): DatasetCachePort {
  const store = new Map<string, SavedSessionRecord>();

  return {
    async listSessions(): Promise<readonly SavedSessionSummary[]> {
      return sortSummariesNewestFirst(Array.from(store.values(), toSessionSummary));
    },

    async getSession(id: string): Promise<SavedSessionRecord | null> {
      return store.get(id) ?? null;
    },

    async saveSession(record: SavedSessionRecord): Promise<void> {
      store.set(record.id, record);
      const staleIds = selectIdsToPrune(
        Array.from(store.values(), toSessionSummary),
        maxSessions,
      );
      for (const staleId of staleIds) {
        store.delete(staleId);
      }
    },

    async deleteSession(id: string): Promise<void> {
      store.delete(id);
    },

    async clearAll(): Promise<void> {
      store.clear();
    },
  };
}
