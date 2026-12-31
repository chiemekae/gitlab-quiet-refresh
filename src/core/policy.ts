import { isUrgent } from './changes';
import type { Timing } from './timing';
import type { TrackerState } from './tracker';

export interface Moment {
  now: number;
  lastRefreshAt: number;
  // The first read after you come back to the tab: refresh before you start
  // reading, without the gap or the edit settle.
  arriving: boolean;
}

export function isRefreshDue(
  { changed, lastMoveAt }: TrackerState,
  { now, lastRefreshAt, arriving }: Moment,
  timing: Timing,
): boolean {
  if (changed.length === 0) return false;
  if (arriving) return true;
  if (now - lastRefreshAt < timing.refreshGapMs) return false;
  return isUrgent(changed) || now - lastMoveAt >= timing.editSettleMs;
}

export const backoff = (failures: number, timing: Timing) =>
  Math.min(timing.pollMs * 2 ** failures, timing.maxBackoffMs);
