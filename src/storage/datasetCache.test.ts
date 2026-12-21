import { describe, expect, it } from 'vitest';
import {
  appStateReducer,
  createInitialAppState,
} from '../state/appStateMachine';
import {
  makeDataset,
  makeValidation,
  v4SoftBlockIssue,
  v5WarningIssue,
} from '../state/testFixtures';
import { createInMemoryCache } from './memoryCache';
import { buildSavedSessionRecord, selectIdsToPrune } from './sessionBuilder';

describe('dataset cache & RESTORE_SESSION', () => {
  it('builds deterministic session records preserving partial and warning flags', () => {
    const validation = makeValidation({
      passed: true,
      hasSoftBlock: true,
      hasWarnings: true,
      overriddenPartial: true,
      issues: [v4SoftBlockIssue, v5WarningIssue],
    });
    const ds = makeDataset({ fileName: 'W16_F0.log', fileSizeBytes: 12345, validation });

    const r1 = buildSavedSessionRecord([ds], validation, 'full_system', 'manual', true, 100);
    const r2 = buildSavedSessionRecord([ds], validation, 'full_system', 'field_sweep', true, 200);

    expect(r1.id).toBe(r2.id);
    expect(r1.hasPartialOverride).toBe(true);
    expect(r1.hasWarnings).toBe(true);
    expect(r1.frameCount).toBe(1);
    expect(r1.sortMode).toBe('manual');
  });

  it('prunes oldest sessions beyond LRU cap', async () => {
    const cache = createInMemoryCache(2);
    const v = makeValidation();
    const d1 = makeDataset({ fileName: 'a.xyz', fileSizeBytes: 1 });
    const d2 = makeDataset({ fileName: 'b.xyz', fileSizeBytes: 2 });
    const d3 = makeDataset({ fileName: 'c.xyz', fileSizeBytes: 3 });

    await cache.saveSession(buildSavedSessionRecord([d1], v, 'water_only', 'natural_filename', false, 10));
    await cache.saveSession(buildSavedSessionRecord([d2], v, 'water_only', 'natural_filename', false, 20));
    await cache.saveSession(buildSavedSessionRecord([d3], v, 'water_only', 'natural_filename', false, 30));

    const list = await cache.listSessions();
    expect(list.map((s) => s.title)).toEqual(['c.xyz', 'b.xyz']);
    expect(await cache.getSession(buildSavedSessionRecord([d1], v, 'water_only', 'natural_filename', false, 10).id)).toBeNull();

    const pruneIds = selectIdsToPrune(list, 1);
    expect(pruneIds).toHaveLength(1);
    expect(pruneIds[0]).toContain('b.xyz');
  });

  it('supports delete and clearAll operations', async () => {
    const cache = createInMemoryCache();
    const v = makeValidation();
    const record = buildSavedSessionRecord([makeDataset()], v, 'water_only', 'natural_filename', false, 1);

    await cache.saveSession(record);
    expect((await cache.listSessions())).toHaveLength(1);
    await cache.deleteSession(record.id);
    expect((await cache.listSessions())).toHaveLength(0);

    await cache.saveSession(record);
    await cache.clearAll();
    expect((await cache.listSessions())).toHaveLength(0);
  });

  it('restores saved session idle -> ready with flags preserved and clears cleanly on RESET', () => {
    const validation = makeValidation({
      passed: true,
      hasSoftBlock: true,
      hasWarnings: true,
      overriddenPartial: true,
      issues: [v4SoftBlockIssue, v5WarningIssue],
    });
    const ds = makeDataset({ displayMode: 'full_system', validation });
    const restored = appStateReducer(createInitialAppState(), {
      type: 'RESTORE_SESSION',
      datasets: [ds],
      validation,
      displayMode: 'full_system',
      sortMode: 'manual',
      overriddenPartial: true,
    });

    expect(restored.appState).toBe('ready');
    expect(restored.displayMode).toBe('full_system');
    expect(restored.sortMode).toBe('manual');
    expect(restored.overriddenPartial).toBe(true);
    expect(restored.warningFlags).toEqual({
      v5FieldMismatch: true,
      v6ProtonChain: false,
      partialUnconverged: true,
    });

    // Ignored outside idle.
    expect(
      appStateReducer(restored, {
        type: 'RESTORE_SESSION',
        datasets: [ds],
        validation,
        displayMode: 'water_only',
        sortMode: 'field_sweep',
        overriddenPartial: false,
      }),
    ).toBe(restored);

    const reset = appStateReducer(restored, { type: 'RESET' });
    expect(reset.appState).toBe('idle');
    expect(reset.overriddenPartial).toBe(false);
    expect(reset.sortMode).toBeNull();
  });
});
