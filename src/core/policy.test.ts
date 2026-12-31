import { describe, expect, it } from 'vitest';
import { backoff, isRefreshDue, type Moment } from './policy';
import { TIMING } from './timing';

const NOW = 1_000_000;
const quiet: Moment = { now: NOW, lastRefreshAt: 0, arriving: false };
const changes = (changed: string[], lastMoveAt = 0) => ({
  baseline: {},
  latest: {},
  changed,
  lastMoveAt,
});

describe('isRefreshDue', () => {
  it('waits for something to change', () => {
    expect(isRefreshDue(changes([]), quiet, TIMING)).toBe(false);
  });

  it('refreshes at once for an urgent change', () => {
    expect(isRefreshDue(changes(['pipeline'], NOW), quiet, TIMING)).toBe(true);
  });

  it('holds an edit until the page sat still for 30 s', () => {
    const edited = (ago: number) => changes(['updatedAt'], NOW - ago);

    expect(isRefreshDue(edited(29_999), quiet, TIMING)).toBe(false);
    expect(isRefreshDue(edited(30_000), quiet, TIMING)).toBe(true);
  });

  it('spaces refreshes 45 s apart', () => {
    const since = (ms: number) => ({ ...quiet, lastRefreshAt: NOW - ms });

    expect(isRefreshDue(changes(['status']), since(44_999), TIMING)).toBe(
      false,
    );
    expect(isRefreshDue(changes(['status']), since(45_000), TIMING)).toBe(true);
  });

  it('refreshes when you come back, past the gap and the settle', () => {
    const arriving = { now: NOW, lastRefreshAt: NOW, arriving: true };

    expect(isRefreshDue(changes(['updatedAt'], NOW), arriving, TIMING)).toBe(
      true,
    );
  });
});

describe('backoff', () => {
  it('doubles while GitLab fails, up to 5 min', () => {
    expect([1, 2, 10].map((failures) => backoff(failures, TIMING))).toEqual([
      30_000, 60_000, 300_000,
    ]);
  });
});
