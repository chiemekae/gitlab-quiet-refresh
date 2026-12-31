import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeWindow } from '../../test/page';
import { leaveNote, takeNote } from './refresh-note';

const note = {
  key: 'mr:g/p:1:',
  at: 1_000,
  scroll: { selector: null, top: 40 },
  errorRefreshes: 1,
};

beforeEach(() => {
  vi.useFakeTimers({ now: 2_000 });
});

afterEach(() => {
  vi.useRealTimers();
});

describe('refresh notes', () => {
  const page = () => fakeWindow('https://gitlab.example.com/g/p').win;

  it('hands the note to the next page, once', () => {
    const win = page();
    leaveNote(win, note);

    expect(takeNote(win, note.key, 60_000)).toEqual(note);
    expect(takeNote(win, note.key, 60_000)).toBeNull();
  });

  it('ignores a note for another page, or from another visit', () => {
    const win = page();
    leaveNote(win, note);
    expect(takeNote(win, 'job:g/p:3:', 60_000)).toBeNull();

    leaveNote(win, note);
    expect(takeNote(win, note.key, 1_000)).toBeNull();
  });

  it('goes without when the browser blocks site data', () => {
    const blocked = {
      get sessionStorage(): Storage {
        throw new Error('blocked');
      },
    } as Window;

    expect(() => {
      leaveNote(blocked, note);
    }).not.toThrow();
    expect(takeNote(blocked, note.key, 60_000)).toBeNull();
  });
});
