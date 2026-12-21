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

const DB_NAME = 'cnt66-proton-wire-cache';
const DB_VERSION = 1;
const STORE_NAME = 'sessions';

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser context.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Failed to open IndexedDB cache.'));
  });
}

function runRequest<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, mode);
    const store = tx.objectStore(STORE_NAME);
    const req = operation(store);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB request failed.'));
  });
}

function withDb<T>(action: (db: IDBDatabase) => Promise<T>): Promise<T> {
  return openCacheDb().then(async (db) => {
    try {
      return await action(db);
    } finally {
      db.close();
    }
  });
}

export function createIndexedDbCache(
  maxSessions: number = MAX_SAVED_SESSIONS,
): DatasetCachePort {
  const listSummaries = async (
    db: IDBDatabase,
  ): Promise<SavedSessionSummary[]> => {
    const all = await runRequest<SavedSessionRecord[]>(db, 'readonly', (s) =>
      s.getAll(),
    );
    return sortSummariesNewestFirst(all.map(toSessionSummary));
  };

  return {
    async listSessions(): Promise<readonly SavedSessionSummary[]> {
      return withDb(listSummaries);
    },

    async getSession(id: string): Promise<SavedSessionRecord | null> {
      return withDb(async (db) => {
        const record = await runRequest<SavedSessionRecord | undefined>(
          db,
          'readonly',
          (s) => s.get(id),
        );
        return record ?? null;
      });
    },

    async saveSession(record: SavedSessionRecord): Promise<void> {
      await withDb(async (db) => {
        await runRequest(db, 'readwrite', (s) => s.put(record));
        const summaries = await listSummaries(db);
        const staleIds = selectIdsToPrune(summaries, maxSessions);
        for (const staleId of staleIds) {
          await runRequest(db, 'readwrite', (s) => s.delete(staleId));
        }
      });
    },

    async deleteSession(id: string): Promise<void> {
      await withDb(async (db) => {
        await runRequest(db, 'readwrite', (s) => s.delete(id));
      });
    },

    async clearAll(): Promise<void> {
      await withDb(async (db) => {
        await runRequest(db, 'readwrite', (s) => s.clear());
      });
    },
  };
}
