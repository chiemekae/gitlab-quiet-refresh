// What only a person does. A page scrolls by itself, and the pointer moves as
// you come back to a tab.
const DELIBERATE = [
  'pointerdown',
  'keydown',
  'wheel',
  'touchstart',
  'input',
] as const;
const PRESENCE = ['pointermove', 'scroll'] as const;

export interface Activity {
  lastAt: number; // any sign of you, starting when the page loaded
  readonly lastDeliberateAt: number; // 0 until you do something
}

export function trackActivity(win: Window, signal: AbortSignal): Activity {
  const activity = { lastAt: Date.now(), lastDeliberateAt: 0 };
  const options = { capture: true, passive: true, signal };
  for (const type of [...DELIBERATE, ...PRESENCE]) {
    win.addEventListener(
      type,
      () => {
        activity.lastAt = Date.now();
      },
      options,
    );
  }
  for (const type of DELIBERATE) {
    win.addEventListener(
      type,
      () => {
        activity.lastDeliberateAt = Date.now();
      },
      options,
    );
  }
  return activity;
}
