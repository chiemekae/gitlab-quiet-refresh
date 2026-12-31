import type { ScrollPosition } from './dom/scroll';

// What a page leaves for the one that replaces it, in the tab's sessionStorage.
// It is read once, so a reload of your own always starts clean.
export interface RefreshNote {
  key: string; // the page key: resource only, no URL
  at: number;
  scroll: ScrollPosition;
  errorRefreshes: number; // refreshes in a row on "Something went wrong"
}

const NOTE = 'gitlab-quiet-refresh:note';

// Storage throws when site data is blocked: the refresh still happens, without
// its scroll position.
export function leaveNote(win: Window, note: RefreshNote): void {
  try {
    win.sessionStorage.setItem(NOTE, JSON.stringify(note));
  } catch {
    // best effort
  }
}

export function takeNote(
  win: Window,
  key: string | undefined,
  maxAgeMs: number,
): RefreshNote | null {
  try {
    const note = JSON.parse(
      win.sessionStorage.getItem(NOTE) ?? 'null',
    ) as RefreshNote | null;
    win.sessionStorage.removeItem(NOTE);
    if (note === null || note.key !== key) return null;
    return Date.now() - note.at < maxAgeMs ? note : null;
  } catch {
    return null;
  }
}
