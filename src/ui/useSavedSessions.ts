import { useCallback, useEffect, useState } from 'react';
import type {
  DisplayMode,
  SimulationDataset,
  SortMode,
  ValidationResult,
} from '../domain/types';
import type {
  DatasetCachePort,
  SavedSessionRecord,
  SavedSessionSummary,
} from '../ports/datasetCachePort';
import { createIndexedDbCache } from '../storage/indexedDbCache';
import { buildSavedSessionRecord } from '../storage/sessionBuilder';

const defaultCache: DatasetCachePort = createIndexedDbCache();

export function useSavedSessions(cache: DatasetCachePort = defaultCache) {
  const [sessions, setSessions] = useState<readonly SavedSessionSummary[]>([]);
  const [cacheError, setCacheError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const list = await cache.listSessions();
      setSessions(list);
      setCacheError(null);
    } catch {
      // Gracefully degrade when IndexedDB is unavailable/blocked.
      setSessions([]);
    }
  }, [cache]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const saveSession = useCallback(
    async (
      datasets: readonly SimulationDataset[],
      validation: ValidationResult,
      displayMode: DisplayMode,
      sortMode: SortMode,
      overriddenPartial: boolean,
    ): Promise<boolean> => {
      try {
        const record = buildSavedSessionRecord(
          datasets,
          validation,
          displayMode,
          sortMode,
          overriddenPartial,
        );
        await cache.saveSession(record);
        await refresh();
        return true;
      } catch (error) {
        setCacheError(
          error instanceof Error ? error.message : 'Unable to save session locally.',
        );
        return false;
      }
    },
    [cache, refresh],
  );

  const openSession = useCallback(
    async (id: string): Promise<SavedSessionRecord | null> => {
      try {
        return await cache.getSession(id);
      } catch {
        setCacheError('Unable to load saved session from local storage.');
        return null;
      }
    },
    [cache],
  );

  const deleteSession = useCallback(
    async (id: string): Promise<void> => {
      try {
        await cache.deleteSession(id);
        await refresh();
      } catch {
        setCacheError('Unable to delete saved session.');
      }
    },
    [cache, refresh],
  );

  const clearAllSessions = useCallback(async (): Promise<void> => {
    try {
      await cache.clearAll();
      await refresh();
    } catch {
      setCacheError('Unable to clear saved sessions.');
    }
  }, [cache, refresh]);

  return {
    sessions,
    cacheError,
    saveSession,
    openSession,
    deleteSession,
    clearAllSessions,
  };
}
