import { describe, expect, it } from 'vitest';
import {
  WALKTHROUGH_STEPS,
  hasSeenWalkthrough,
  markWalkthroughSeen,
} from './walkthroughSteps';

describe('walkthroughSteps', () => {
  it('defines 6 ordered steps covering core viewer concepts', () => {
    expect(WALKTHROUGH_STEPS).toHaveLength(6);
    const targets = WALKTHROUGH_STEPS.map((s) => s.target);
    expect(targets).toEqual([
      'scene',
      'readout',
      'timeline',
      'controls',
      'topbar',
      'guide',
    ]);

    for (const step of WALKTHROUGH_STEPS) {
      expect(step.title.trim().length).toBeGreaterThan(0);
      expect(step.body.trim().length).toBeGreaterThan(0);
    }
  });

  it('safely handles absent window/localStorage in Node environments', () => {
    expect(hasSeenWalkthrough()).toBe(false);
    expect(() => markWalkthroughSeen()).not.toThrow();
  });
});
