import { trackActivity } from '../../core/dom/activity';
import { trackEdits } from '../../core/dom/edits';
import { showsErrorAlert } from '../../core/dom/error-alert';
import { holdReason, type Hold } from '../../core/dom/hold';
import { captureScroll, restoreScroll } from '../../core/dom/scroll';
import { detectPage, type PageRef } from '../../core/page';
import { backoff, isRefreshDue } from '../../core/policy';
import { leaveNote, takeNote } from '../../core/refresh-note';
import { TIMING, type Timing } from '../../core/timing';
import { observe, type TrackerState } from '../../core/tracker';
import { FAILED, type Read, type ReadReply } from '../messages';

// What this document knows about the GitLab resource it shows. Navigating in
// place replaces it, so an answer for the resource before has nowhere to land.
interface Watch {
  page: PageRef;
  tracker: TrackerState | null; // null until the first read
  failures: number;
  nextReadAt: number;
  rateLimitedUntil: number;
}

// Everything that decides a refresh lives here, in the page it refreshes, and
// goes away with it. The page only ever refreshes itself, while it is visible,
// right after GitLab answered and with nothing of yours in the way.
export function startContentScript(
  win: Window,
  read: Read,
  signal: AbortSignal,
  timing: Timing = TIMING,
): void {
  const doc = win.document;
  const stopped = new AbortController();
  const running = AbortSignal.any([signal, stopped.signal]);
  const activity = trackActivity(win, running);
  const edits = trackEdits(doc, running);

  const isOver = () => running.aborted;

  let watch = watchPage();
  let arrivedAt: number | null = null;
  let reading = false;
  let lastHold: Hold | null = null;

  const note = takeNote(win, watch?.page.key, timing.refreshNoteMs);
  if (note) {
    restoreScroll(doc, note.scroll, {
      cancelled: () => isOver() || activity.lastDeliberateAt > 0,
      timeoutMs: timing.scrollRestoreMs,
    });
  }
  const lastRefreshAt = note?.at ?? 0;
  const errorRefreshes = note?.errorRefreshes ?? 0;

  // No page content, no URL: these lines are safe to paste in a bug report.
  function log(...parts: string[]): void {
    console.debug('[gitlab-quiet-refresh]', ...parts);
  }

  function watchPage(): Watch | null {
    const page = detectPage(win.location);
    return (
      page && {
        page,
        tracker: null,
        failures: 0,
        nextReadAt: 0,
        rateLimitedUntil: 0,
      }
    );
  }

  function currentWatch(): Watch | null {
    if (detectPage(win.location)?.key !== watch?.page.key) watch = watchPage();
    return watch;
  }

  function findHold(): Hold | null {
    const context = { activity, edits, now: Date.now(), arrivedAt };
    const hold = holdReason(doc, context, timing);
    if (hold && hold !== lastHold) log('waiting:', hold);
    lastHold = hold;
    return hold;
  }

  // An alert that shows up after you did something may be about what you did:
  // that one is yours to read.
  const failedToLoad = () =>
    errorRefreshes < timing.errorRefreshLimit &&
    activity.lastDeliberateAt === 0 &&
    showsErrorAlert(doc);

  function refresh(page: PageRef, reason: string, isError: boolean): void {
    log('refresh:', reason);
    stopped.abort();
    leaveNote(win, {
      key: page.key,
      at: Date.now(),
      scroll: captureScroll(doc),
      errorRefreshes: isError ? errorRefreshes + 1 : 0,
    });
    win.location.reload();
  }

  function take(current: Watch, reply: ReadReply, arriving: boolean): void {
    if (reply.kind === 'off') {
      log('off');
      stopped.abort();
      return;
    }
    const now = Date.now();
    if (reply.kind === 'failed') {
      current.failures += 1;
      current.nextReadAt = now + backoff(current.failures, timing);
      current.rateLimitedUntil = now + reply.retryAfterMs;
      log('read failed');
      return;
    }
    current.failures = 0;
    current.nextReadAt = now + timing.pollMs;
    current.tracker = observe(current.tracker, reply.fingerprint, now);

    const moment = { now, lastRefreshAt, arriving };
    const isStale = isRefreshDue(current.tracker, moment, timing);
    if (!isStale && !failedToLoad()) return;
    if (doc.hidden || findHold()) {
      // Ask again as soon as nothing holds the page.
      current.nextReadAt = 0;
      return;
    }
    const reason = isStale ? current.tracker.changed.join(', ') : 'error alert';
    refresh(current.page, reason, !isStale);
  }

  async function tick(): Promise<void> {
    if (isOver() || reading) return;
    const current = currentWatch();
    if (!current) return;
    // A tab opened in the background still needs its first read: without it,
    // what changes before your first visit goes unseen.
    if (doc.hidden && current.tracker) return;
    const arrival = arrivedAt;
    const now = Date.now();
    if (now < current.rateLimitedUntil) {
      endArrival();
      return;
    }
    if (arrival === null && now < current.nextReadAt) return;
    // The first read says what the page shows, so it does not wait for you.
    if (current.tracker && findHold()) {
      endArrival();
      return;
    }

    const { pathname, search } = win.location;
    const fresh = arrival !== null || current.tracker === null;
    reading = true;
    const reply = await read({ pathname, search, fresh }).catch(() => FAILED);
    reading = false;
    if (isOver()) return;
    // An answer about the resource before has nothing to say about this one.
    if (currentWatch() === current) take(current, reply, arrival !== null);
    if (arrivedAt === arrival) endArrival();
    else void tick();
  }

  // From here on the usual idle wait applies, counted from when you came back.
  function endArrival(): void {
    if (arrivedAt === null) return;
    activity.lastAt = Math.max(activity.lastAt, arrivedAt);
    arrivedAt = null;
  }

  // Coming back fires two or three of these in a row. The last one is the back
  // button bringing this same document back from the browser's cache.
  const arrive = () => {
    if (doc.hidden) return;
    arrivedAt ??= Date.now();
    void tick();
  };
  doc.addEventListener('visibilitychange', arrive, { signal: running });
  win.addEventListener('focus', arrive, { signal: running });
  win.addEventListener(
    'pageshow',
    (event) => {
      if (event.persisted) arrive();
    },
    { signal: running },
  );

  const timer = setInterval(() => void tick(), timing.tickMs);
  running.addEventListener('abort', () => {
    clearInterval(timer);
  });
  void tick();
}
