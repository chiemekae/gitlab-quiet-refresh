import { beforeEach, describe, expect, it, vi } from 'vitest';
import { browser } from 'wxt/browser';
import background from '../entrypoints/background';
import content from '../entrypoints/content';
import { startBackground } from './background/start';
import { startContentScript } from './content/content';
import { startPopup } from './popup/popup';

vi.mock('./background/start', () => ({ startBackground: vi.fn() }));
vi.mock('./content/content', () => ({
  startContentScript: vi.fn(),
}));
vi.mock('./popup/popup', () => ({ startPopup: vi.fn() }));

// WXT reads every file in src/entrypoints as an entrypoint, so their tests
// live here.

beforeEach(() => {
  vi.clearAllMocks();
});

describe('the background entrypoint', () => {
  it('starts the background with the browser it runs in', () => {
    background.main();

    expect(startBackground).toHaveBeenCalledWith(browser);
  });
});

describe('the content script entrypoint', () => {
  it('registers at runtime, for the sites you turn on', () => {
    expect(content.registration).toBe('runtime');
  });

  function start(ctx: { isInvalid: boolean }) {
    const { signal } = new AbortController();
    void content.main({ ...ctx, signal } as never);
    const [win, read, stop] = vi.mocked(startContentScript).mock.calls[0]!;
    expect(win).toBe(window);
    expect(stop).toBe(signal);
    return read;
  }
  const request = { pathname: '/g/p/-/jobs/3', search: '', fresh: true };

  it('starts in the page and asks the background', async () => {
    const reply = { kind: 'failed', retryAfterMs: 0 };
    const sendMessage = vi
      .spyOn(browser.runtime, 'sendMessage')
      .mockResolvedValue(reply as never);

    await expect(start({ isInvalid: false })(request)).resolves.toEqual(reply);
    expect(sendMessage).toHaveBeenCalledWith(request);
  });

  it('is off once its extension was updated or removed', async () => {
    const sendMessage = vi.spyOn(browser.runtime, 'sendMessage');

    await expect(start({ isInvalid: true })(request)).resolves.toEqual({
      kind: 'off',
    });
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe('the popup entrypoint', () => {
  it('opens on its page, and closes itself when done', async () => {
    const close = vi.spyOn(window, 'close').mockImplementation(() => undefined);
    await import('../entrypoints/popup/main');

    const [doc, api, done] = vi.mocked(startPopup).mock.calls[0]!;
    expect(doc).toBe(document);
    expect(api).toBe(browser);
    done();
    expect(close).toHaveBeenCalled();
  });
});
