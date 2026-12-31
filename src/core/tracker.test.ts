import { describe, expect, it } from 'vitest';
import type { Fingerprint } from './fingerprint';
import { observe, type TrackerState } from './tracker';

function after(...reads: Fingerprint[]): TrackerState {
  let state: TrackerState | null = null;
  reads.forEach((read, index) => {
    state = observe(state, read, (index + 1) * 100);
  });
  return state!;
}

describe('observe', () => {
  it('takes the first read as what the page shows', () => {
    expect(after({ status: 'running' })).toMatchObject({
      changed: [],
      lastMoveAt: 0,
    });
  });

  it('reports what differs from the page and when it last moved', () => {
    const state = after(
      { status: 'running' },
      { status: 'success' },
      { status: 'success' },
    );

    expect(state).toMatchObject({ changed: ['status'], lastMoveAt: 200 });
  });

  it('has nothing to report once GitLab is back to what the page shows', () => {
    expect(
      after({ status: 'a' }, { status: 'b' }, { status: 'a' }).changed,
    ).toEqual([]);
  });

  it('does not read a value that was unknown at load as a change', () => {
    expect(after({ approvals: undefined }, { approvals: '1' })).toMatchObject({
      changed: [],
      lastMoveAt: 0,
    });
  });

  it('does not read a value coming back after a failed read as a move', () => {
    const state = after(
      { approvals: '1' },
      { approvals: undefined },
      { approvals: '1' },
    );

    expect(state).toMatchObject({ changed: [], lastMoveAt: 0 });
  });
});
