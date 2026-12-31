export interface Timing {
  tickMs: number; // how often a visible page looks at itself; costs no request
  pollMs: number; // a visible, idle page asks GitLab whether anything changed this often
  maxBackoffMs: number; // ceiling of the backoff while GitLab keeps failing
  idleMs: number; // no input for this long before a refresh
  editSettleMs: number; // an edit-only change waits until the page stops changing for this long
  refreshGapMs: number; // after a refresh, the next one waits at least this long
  submitSettleMs: number; // after a draft leaves its field, time for GitLab to save it or give it back
  sharedReadMs: number; // tabs on the same page share a read this fresh
  requestTimeoutMs: number;
  errorRefreshLimit: number; // refreshes in a row on "Something went wrong"
  scrollRestoreMs: number; // how long a refreshed page gets to grow back to its scroll position
  refreshNoteMs: number; // a note left by an older refresh belongs to another visit
}

export const TIMING: Timing = {
  tickMs: 1_000,
  pollMs: 15_000,
  maxBackoffMs: 5 * 60_000,
  idleMs: 8_000,
  editSettleMs: 30_000,
  refreshGapMs: 45_000,
  submitSettleMs: 15_000,
  sharedReadMs: 10_000,
  requestTimeoutMs: 10_000,
  errorRefreshLimit: 3,
  scrollRestoreMs: 10_000,
  refreshNoteMs: 60_000,
};
