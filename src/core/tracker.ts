import { absorbUnknowns, changedKeys } from './changes';
import type { Fingerprint } from './fingerprint';

export interface TrackerState {
  baseline: Fingerprint; // what GitLab said when the page loaded
  latest: Fingerprint;
  changed: string[]; // keys that differ from the baseline
  lastMoveAt: number; // last time a value differed from the read before it
}

export function observe(
  state: TrackerState | null,
  current: Fingerprint,
  now: number,
): TrackerState {
  if (!state) {
    return { baseline: current, latest: current, changed: [], lastMoveAt: 0 };
  }
  const baseline = absorbUnknowns(state.baseline, current);
  const latest = absorbUnknowns(state.latest, current);
  const moved = changedKeys(latest, current).length > 0;
  return {
    baseline,
    // A value unknown this time keeps its last known one.
    latest: { ...latest, ...known(current) },
    changed: changedKeys(baseline, current),
    lastMoveAt: moved ? now : state.lastMoveAt,
  };
}

const known = (fingerprint: Fingerprint): Fingerprint =>
  Object.fromEntries(
    Object.entries(fingerprint).filter(([, value]) => value !== undefined),
  );
