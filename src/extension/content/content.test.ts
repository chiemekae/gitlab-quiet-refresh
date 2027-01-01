import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onScreen, scrollable } from '../../../test/dom';
import { fakeWindow } from '../../../test/page';
import type { Fingerprint } from '../../core/fingerprint';
import type { Read, ReadReply } from '../messages';
import { startContentScript } from './content';

const ORIGIN = 'https://gitlab.example.com';
const MR = '/g/p/-/merge_requests/1';
const NOTE = 'gitlab-quiet-refresh:note';
const LOADED = { pipeline: '1:running', updatedAt: 'a' };
const CHANGED = { pipeline: '1:success', updatedAt: 'a' };

const answer = (fingerprint: Fingerprint): ReadReply => ({
  kind: 'read',
  fingerprint,
});
const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

let stop: AbortController;

beforeEach(() => {
  vi.useFakeTimers({ now: 10_000_000 });
  vi.spyOn(console, 'debug').mockImplementation(() => undefined);
  stop = new AbortController();
});

afterEach(() => {
  stop.abort();
  vi.useRealTimers();
});

function setup(path = MR) {
  const page = fakeWindow(`${ORIGIN}${path}`);
  const gitlab = { says: answer(LOADED) };
  const read = vi.fn<Read>(() => Promise.resolve(gitlab.says));
  const append = (tag: string, className = '') => {
    const element = page.doc.createElement(tag);
    element.className = className;
    page.doc.body.append(onScreen(element));
    return element;
  };
  return {
    page,
    gitlab,
    read,
    reload: page.location.reload,
    start: async () => {
      startContentScript(page.win, read, stop.signal);
      await advance(0);
    },
    draft(text: string) {
      const field = append('textarea') as HTMLTextAreaElement;
      field.value = text;
      return field;
    },
    alert() {
      append('div', 'gl-alert').textContent = 'Something went wrong';
    },
    leave() {
      page.setHidden(true);
      page.doc.dispatchEvent(new Event('visibilitychange'));
    },
    comeBack() {
      page.setHidden(false);
      page.doc.dispatchEvent(new Event('visibilitychange'));
      page.dispatch('focus');
      return advance(0);
    },
  };
}

// Holds the next read until it is answered by hand.
function holdRead(read: ReturnType<typeof setup>['read']) {
  let reply: (reply: ReadReply) => void = () => undefined;
  read.mockReturnValueOnce(
    new Promise((resolve) => {
      reply = resolve;
    }),
  );
  return async (value: ReadReply) => {
    reply(value);
    await advance(0);
  };
}

describe('a page you are looking at', () => {
  it('reads GitLab as it loads, then every 15 s', async () => {
    const { start, read } = setup();
    await start();
    expect(read.mock.calls).toEqual([
      [{ pathname: MR, search: '', fresh: true }],
    ]);

    await advance(14_000);
    expect(read).toHaveBeenCalledOnce();
    await advance(1_000);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenLastCalledWith(
      expect.objectContaining({ fresh: false }),
    );
  });

  it('refreshes once when something changed', async () => {
    const { start, gitlab, reload } = setup();
    await start();
    gitlab.says = answer(CHANGED);

    await advance(15_000);
    expect(reload).toHaveBeenCalledOnce();
    await advance(10 * 60_000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('never refreshes while nothing changes', async () => {
    const { start, reload } = setup();
    await start();
    await advance(60 * 60_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it('waits until you have been idle for 8 s, then reads again and refreshes', async () => {
    const { start, gitlab, page, reload, read } = setup();
    await start();
    gitlab.says = answer(CHANGED);
    for (let i = 0; i < 60; i += 1) {
      page.dispatch('scroll');
      await advance(1_000);
    }
    expect(reload).not.toHaveBeenCalled();
    expect(read).toHaveBeenCalledOnce();

    await advance(8_000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('puts nothing on the page while it waits', async () => {
    const { start, gitlab, page, draft } = setup();
    draft('draft');
    await start();
    const before = page.doc.documentElement.outerHTML;
    gitlab.says = answer(CHANGED);

    await advance(5 * 60_000);
    expect(page.doc.documentElement.outerHTML).toBe(before);
  });

  // The original asked its background to reload a tab that went quiet, and a
  // page holding a draft goes quiet: https://github.com/TomyCesaille/gitlab-live-refresh/tree/v0.1.0
  it('never refreshes over a draft, however long it sits there', async () => {
    const { start, gitlab, reload, draft } = setup();
    await start();
    const field = draft('half a comment');
    gitlab.says = answer(CHANGED);

    await advance(60 * 60_000);
    expect(reload).not.toHaveBeenCalled();

    field.value = '';
    await advance(1_000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('checks for a draft again after GitLab answered', async () => {
    const { start, reload, read, draft } = setup();
    await start();
    const reply = holdRead(read);
    await advance(15_000);
    const field = draft('typed meanwhile');

    await reply(answer(CHANGED));
    expect(reload).not.toHaveBeenCalled();

    field.value = '';
    read.mockResolvedValueOnce(answer(CHANGED));
    await advance(1_000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('leaves the page alone when the change was taken back meanwhile', async () => {
    const { start, gitlab, reload, draft } = setup();
    await start();
    const field = draft('draft');
    gitlab.says = answer(CHANGED);
    await advance(60_000);

    gitlab.says = answer(LOADED);
    field.value = '';
    await advance(60_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it('lets a burst of edits settle', async () => {
    const { start, gitlab, reload } = setup();
    await start();
    gitlab.says = answer({ ...LOADED, updatedAt: 'b' });

    await advance(15_000);
    await advance(29_000);
    expect(reload).not.toHaveBeenCalled();
    await advance(1_000);
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('a tab opened in the background', () => {
  it('reads what it shows as it loads, then nothing until you look', async () => {
    const { start, page, read } = setup();
    page.setHidden(true);
    await start();
    await advance(60 * 60_000);
    expect(read).toHaveBeenCalledOnce();
  });

  it('refreshes on your first visit when it went stale before', async () => {
    const { start, page, gitlab, reload, comeBack } = setup();
    page.setHidden(true);
    await start();
    gitlab.says = answer(CHANGED);
    await advance(20_000);
    expect(reload).not.toHaveBeenCalled();

    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it('keeps trying for that first read, backing off', async () => {
    const { start, page, gitlab, read } = setup();
    page.setHidden(true);
    gitlab.says = { kind: 'failed', retryAfterMs: 0 };
    await start();
    await advance(29_000);
    expect(read).toHaveBeenCalledOnce();

    gitlab.says = answer(LOADED);
    await advance(60 * 60_000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('leaves a page that failed to load for when you look', async () => {
    const { start, page, alert, reload, comeBack } = setup();
    alert();
    page.setHidden(true);
    await start();
    await advance(60_000);
    expect(reload).not.toHaveBeenCalled();

    await comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe('a tab in the background', () => {
  it('asks nothing and never refreshes while you are away', async () => {
    const { start, gitlab, read, reload, leave } = setup();
    await start();
    leave();
    gitlab.says = answer(CHANGED);

    await advance(60 * 60_000);
    expect(read).toHaveBeenCalledOnce();
    expect(reload).not.toHaveBeenCalled();
  });

  it('does not refresh when you left while GitLab was answering', async () => {
    const { start, read, reload, leave } = setup();
    await start();
    const reply = holdRead(read);
    await advance(15_000);
    leave();

    await reply(answer(CHANGED));
    expect(reload).not.toHaveBeenCalled();
  });

  it('refreshes the moment you come back to a stale page', async () => {
    const { start, gitlab, page, read, reload, leave, comeBack } = setup();
    await start();
    leave();
    gitlab.says = answer(CHANGED);
    await advance(60_000);

    page.dispatch('pointermove');
    await comeBack();
    expect(read).toHaveBeenLastCalledWith(
      expect.objectContaining({ fresh: true }),
    );
    expect(reload).toHaveBeenCalledOnce();
  });

  it('checks once when you come back to a page that is up to date', async () => {
    const { start, read, reload, leave, comeBack } = setup();
    await start();
    leave();
    await comeBack();

    expect(read).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
  });

  it('goes back to the idle wait when you started using the page', async () => {
    const { start, page, read, reload, leave, comeBack } = setup();
    await start();
    leave();
    await advance(60_000);
    const reply = holdRead(read);
    await comeBack();
    await advance(500);
    page.dispatch('keydown');
    read.mockResolvedValue(answer(CHANGED));
    await reply(answer(CHANGED));
    expect(reload).not.toHaveBeenCalled();

    await advance(7_000);
    expect(reload).not.toHaveBeenCalled();
    await advance(1_500);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('counts the idle wait from when you came back', async () => {
    const { start, gitlab, reload, draft, leave, comeBack } = setup();
    await start();
    const field = draft('draft');
    leave();
    gitlab.says = answer(CHANGED);
    await advance(60_000);
    await comeBack();
    field.value = '';

    await advance(7_000);
    expect(reload).not.toHaveBeenCalled();
    await advance(1_000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('asks again when you come back during a read', async () => {
    const { start, read, reload, comeBack } = setup();
    await start();
    const reply = holdRead(read);
    await advance(15_000);
    read.mockResolvedValue(answer(CHANGED));
    await comeBack();

    await reply(answer(LOADED));
    expect(read).toHaveBeenCalledTimes(3);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('checks a page the back button brought back, not a page that just loaded', async () => {
    const { start, page, read } = setup();
    await start();
    const show = (persisted: boolean) => {
      page.events.dispatchEvent(
        Object.assign(new Event('pageshow'), { persisted }),
      );
      return advance(0);
    };

    await show(false);
    expect(read).toHaveBeenCalledOnce();
    await show(true);
    expect(read).toHaveBeenCalledTimes(2);
  });
});

describe('moving around GitLab in place', () => {
  it('starts over on the new page, dropping the answer for the old one', async () => {
    const { start, page, read, reload, gitlab } = setup();
    await start();
    const reply = holdRead(read);
    await advance(15_000);
    page.location.href = `${ORIGIN}/g/p/-/merge_requests/2`;
    gitlab.says = answer(CHANGED);

    await reply(answer(CHANGED));
    await advance(60_000);
    expect(read).toHaveBeenCalledWith({
      pathname: '/g/p/-/merge_requests/2',
      search: '',
      fresh: true,
    });
    expect(reload).not.toHaveBeenCalled();
  });

  it('keeps watching across the tabs of one merge request', async () => {
    const { start, page, gitlab, reload } = setup();
    await start();
    page.location.href = `${ORIGIN}${MR}/diffs`;
    gitlab.says = answer(CHANGED);

    await advance(15_000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('stays quiet on the other pages', async () => {
    const { start, page, read } = setup('/g/p/-/pipelines/charts');
    await start();
    await advance(60_000);
    expect(read).not.toHaveBeenCalled();

    page.location.href = `${ORIGIN}/g/p/-/pipelines`;
    await advance(1_000);
    expect(read).toHaveBeenCalledOnce();
  });
});

describe('when GitLab does not answer', () => {
  it('leaves the page alone and backs off', async () => {
    const { start, gitlab, read, reload } = setup();
    await start();
    gitlab.says = { kind: 'failed', retryAfterMs: 0 };

    await advance(15_000);
    expect(read).toHaveBeenCalledTimes(2);
    await advance(29_000);
    expect(read).toHaveBeenCalledTimes(2);
    await advance(1_000);
    expect(read).toHaveBeenCalledTimes(3);

    gitlab.says = answer(CHANGED);
    await advance(60_000);
    expect(reload).toHaveBeenCalledOnce();
  });

  it('reads a background that cannot be reached as a failure', async () => {
    const { start, read, reload } = setup();
    await start();
    read.mockRejectedValueOnce(new Error('message channel closed'));
    await advance(15_000);
    await advance(30_000);
    expect(read).toHaveBeenCalledTimes(3);
    expect(reload).not.toHaveBeenCalled();
  });

  it('respects a rate limit, even when you come back', async () => {
    const { start, gitlab, read, leave, comeBack } = setup();
    await start();
    gitlab.says = { kind: 'failed', retryAfterMs: 120_000 };
    await advance(15_000);
    leave();
    await comeBack();
    await advance(119_000);
    expect(read).toHaveBeenCalledTimes(2);

    await advance(1_000);
    expect(read).toHaveBeenCalledTimes(3);
  });
});

describe('when you turn the site off', () => {
  it('stops, leaving the page as it is', async () => {
    const { start, gitlab, read, reload, leave, comeBack } = setup();
    await start();
    gitlab.says = { kind: 'off' };
    await advance(15_000);
    gitlab.says = answer(CHANGED);
    leave();
    await comeBack();
    await advance(60_000);

    expect(read).toHaveBeenCalledTimes(2);
    expect(reload).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('ignores an answer that comes in after it was stopped', async () => {
    const { start, read, reload } = setup();
    await start();
    const reply = holdRead(read);
    await advance(15_000);
    stop.abort();

    await reply(answer(CHANGED));
    expect(reload).not.toHaveBeenCalled();
  });
});

describe('after a refresh', () => {
  const leaveNote = (
    { page }: ReturnType<typeof setup>,
    note: Record<string, unknown> = {},
  ) => {
    page.session.setItem(
      NOTE,
      JSON.stringify({
        key: 'mr:g/p:1:',
        at: Date.now(),
        scroll: { selector: null, top: 900 },
        errorRefreshes: 0,
        ...note,
      }),
    );
  };

  it('leaves the resource, the time and the position, and no URL', async () => {
    const { start, gitlab, page } = setup(`${MR}?private=1`);
    await start();
    gitlab.says = answer(CHANGED);
    await advance(15_000);

    expect(JSON.parse(page.session.getItem(NOTE)!)).toEqual({
      key: 'mr:g/p:1:',
      at: Date.now(),
      scroll: { selector: null, top: 0 },
      errorRefreshes: 0,
    });
  });

  it('puts you back where you were, even as the pointer moves', async () => {
    const test = setup();
    leaveNote(test);
    const root = test.page.doc.documentElement;
    scrollable(root, { scrollHeight: 800, clientHeight: 800 });
    await test.start();
    test.page.dispatch('pointermove');
    scrollable(root, { scrollHeight: 5_000, clientHeight: 800 });

    await advance(100);
    expect(root.scrollTop).toBe(900);
  });

  it('leaves you where you are once you scroll yourself', async () => {
    const test = setup();
    leaveNote(test);
    const root = test.page.doc.documentElement;
    scrollable(root, { scrollHeight: 800, clientHeight: 800 });
    await test.start();
    test.page.dispatch('wheel');
    scrollable(root, { scrollHeight: 5_000, clientHeight: 800 });

    await advance(10_000);
    expect(root.scrollTop).toBe(0);
  });

  it('waits 45 s before the next one', async () => {
    const test = setup();
    leaveNote(test);
    await test.start();
    test.gitlab.says = answer(CHANGED);

    await advance(44_000);
    expect(test.reload).not.toHaveBeenCalled();
    await advance(1_000);
    expect(test.reload).toHaveBeenCalledOnce();
  });

  it('retries a page that failed to load, 3 times in a row', async () => {
    const test = setup();
    test.alert();
    await test.start();
    await advance(8_000);
    expect(test.reload).toHaveBeenCalledOnce();
    expect(JSON.parse(test.page.session.getItem(NOTE)!)).toMatchObject({
      errorRefreshes: 1,
    });

    const third = setup();
    leaveNote(third, { errorRefreshes: 3 });
    third.alert();
    await third.start();
    await advance(5 * 60_000);
    expect(third.reload).not.toHaveBeenCalled();
  });
});

describe('"Something went wrong"', () => {
  it('stays on screen when it may be about what you just did', async () => {
    const { start, page, alert, reload } = setup();
    await start();
    page.dispatch('pointerdown');
    alert();

    await advance(5 * 60_000);
    expect(reload).not.toHaveBeenCalled();
  });

  it('never refreshes over a draft either', async () => {
    const { start, alert, draft, reload } = setup();
    alert();
    draft('draft');
    await start();

    await advance(5 * 60_000);
    expect(reload).not.toHaveBeenCalled();
  });
});

it('logs why it waits, once, with nothing about the page', async () => {
  const { start, gitlab, draft } = setup(`${MR}?secret=1`);
  const field = draft('secret text');
  await start();
  gitlab.says = answer(CHANGED);
  await advance(30_000);
  field.value = '';
  await advance(1_000);

  expect(vi.mocked(console.debug).mock.calls).toEqual([
    ['[gitlab-quiet-refresh]', 'waiting:', 'draft'],
    ['[gitlab-quiet-refresh]', 'refresh:', 'pipeline'],
  ]);
});
