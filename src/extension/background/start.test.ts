import { afterEach, describe, expect, it, vi } from 'vitest';
import { fakeExtensionBrowser } from '../../../test/extension';
import { CONTENT_SCRIPT_FILE, startBackground } from './start';

const ORIGIN = 'https://gitlab.example.com';
const SITE = `${ORIGIN}/*`;
const ROUTES = ['merge_requests/*', 'pipelines*', 'jobs/*'].map(
  (route) => `${ORIGIN}/*/-/${route}`,
);

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const { fake, browser } = fakeExtensionBrowser([SITE]);
  const fetch = vi.fn(() =>
    Promise.resolve(new Response('{"status":"running"}')),
  );
  vi.stubGlobal('fetch', fetch);
  startBackground(browser);
  const message = (sender: unknown) =>
    new Promise((resolve) => {
      const request = { pathname: '/g/p/-/jobs/3', search: '', fresh: true };
      const kept = fake.runtime.onMessage.fire(request, sender, resolve)[0];
      if (kept === false) resolve('not handled');
    });
  return { fake, fetch, message };
}

describe('startBackground', () => {
  it('sets up the sites on install and at browser start', async () => {
    const { fake } = setup();

    for (const event of [fake.runtime.onInstalled, fake.runtime.onStartup]) {
      event.fire();
      await vi.waitFor(() => {
        expect(fake.scripting.registerContentScripts).toHaveBeenCalledWith([
          expect.objectContaining({
            matches: ROUTES,
            js: [CONTENT_SCRIPT_FILE],
          }),
        ]);
      });
      fake.scripting.registerContentScripts.mockClear();
    }
  });

  it('starts again in the open tabs after an update', async () => {
    const { fake } = setup();
    fake.tabs.query.mockResolvedValueOnce([{ id: 4 }]);

    fake.runtime.onInstalled.fire();
    await vi.waitFor(() => {
      expect(fake.scripting.executeScript).toHaveBeenCalledOnce();
    });
  });

  it('follows the sites you turn on and off', async () => {
    const { fake } = setup();

    fake.permissions.onAdded.fire({ origins: [SITE] });
    fake.permissions.onRemoved.fire({ origins: [SITE] });
    await vi.waitFor(() => {
      expect(fake.scripting.registerContentScripts).toHaveBeenCalledTimes(2);
    });
  });

  it('changes the sites one at a time', async () => {
    const { fake } = setup();
    let finishFirst = () => undefined as unknown;
    fake.scripting.registerContentScripts.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
    );

    fake.permissions.onAdded.fire({});
    fake.permissions.onRemoved.fire({});
    await vi.waitFor(() => {
      expect(fake.scripting.registerContentScripts).toHaveBeenCalledOnce();
    });
    expect(fake.scripting.getRegisteredContentScripts).toHaveBeenCalledOnce();

    finishFirst();
    await vi.waitFor(() => {
      expect(fake.scripting.registerContentScripts).toHaveBeenCalledTimes(2);
    });
  });

  it('keeps following the sites after a change fails', async () => {
    const { fake } = setup();
    fake.scripting.registerContentScripts.mockRejectedValueOnce(
      new Error('registration'),
    );

    fake.permissions.onRemoved.fire({});
    fake.permissions.onRemoved.fire({});
    await vi.waitFor(() => {
      expect(fake.scripting.registerContentScripts).toHaveBeenCalledTimes(2);
    });
  });

  it('starts in the open tabs of a site you turn on', async () => {
    const { fake } = setup();
    fake.tabs.query.mockResolvedValueOnce([{ id: 4 }, {}, { id: 5 }]);
    fake.scripting.executeScript.mockRejectedValueOnce(new Error('discarded'));

    fake.permissions.onAdded.fire({ origins: [SITE] });
    await vi.waitFor(() => {
      expect(fake.scripting.executeScript).toHaveBeenCalledTimes(2);
    });
    expect(fake.tabs.query).toHaveBeenCalledWith({ url: ROUTES });
    expect(fake.scripting.executeScript).toHaveBeenLastCalledWith({
      target: { tabId: 5 },
      files: [CONTENT_SCRIPT_FILE],
    });
  });

  it('starts nothing for a grant without a site', async () => {
    const { fake } = setup();

    fake.permissions.onAdded.fire({});
    await vi.waitFor(() => {
      expect(fake.scripting.registerContentScripts).toHaveBeenCalled();
    });
    await Promise.resolve();
    expect(fake.tabs.query).not.toHaveBeenCalled();
  });

  it('answers a page with what GitLab says now', async () => {
    const { message, fetch } = setup();

    await expect(message({ url: `${ORIGIN}/g/p/-/jobs/3` })).resolves.toEqual({
      kind: 'read',
      fingerprint: { status: 'running' },
    });
    expect(fetch).toHaveBeenCalledWith(
      `${ORIGIN}/api/v4/projects/g%2Fp/jobs/3`,
      expect.anything(),
    );
  });

  it('answers a page on another site with off, asking it nothing', async () => {
    const { message, fetch } = setup();

    await expect(
      message({ url: 'https://other.example.com/g/p/-/jobs/3' }),
    ).resolves.toEqual({ kind: 'off' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('answers failed when it cannot tell', async () => {
    const { message, fake } = setup();
    fake.permissions.contains.mockRejectedValueOnce(new Error('gone'));

    await expect(
      message({ url: `${ORIGIN}/g/p/-/jobs/3` }),
    ).resolves.toMatchObject({ kind: 'failed' });
  });

  it('leaves messages without a page alone', async () => {
    const { message } = setup();
    await expect(message({})).resolves.toBe('not handled');
  });
});
