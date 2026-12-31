import { afterEach, describe, expect, it, vi } from 'vitest';
import { startPopup, type PopupApi } from './popup';

afterEach(() => {
  document.body.innerHTML = '';
});

function setup(tab: { url?: string } | undefined, on = false) {
  const api = {
    tabs: {
      query: vi.fn(() => Promise.resolve(tab ? [tab] : [])),
    },
    permissions: {
      contains: vi.fn(() => Promise.resolve(on)),
      request: vi.fn(() => Promise.resolve(true)),
      remove: vi.fn(() => Promise.resolve(true)),
    },
  } satisfies PopupApi;
  const close = vi.fn();
  return { api, close, start: () => startPopup(document, api, close) };
}

const status = () => document.querySelector('p')?.textContent;
const button = () => document.querySelector('button');
const origins = ['https://gitlab.example.com/*'];
const gitlabTab = { url: 'https://gitlab.example.com/g/p/-/pipelines' };

describe('startPopup', () => {
  it.each([
    ['no tab', undefined],
    ['a page that is not https', { url: 'http://intranet/' }],
    ['a tab without a URL', {}],
  ])('points to a GitLab page from %s', async (_, tab) => {
    const { start } = setup(tab);

    await start();
    expect(status()).toBe(
      'Open a GitLab page, then click here to turn quiet refresh on for its site.',
    );
    expect(button()).toBeNull();
  });

  it('turns quiet refresh on for the site', async () => {
    const { api, close, start } = setup(gitlabTab);
    await start();
    expect(status()).toBe('Quiet refresh is off for gitlab.example.com.');
    expect(button()?.textContent).toBe('Turn on for gitlab.example.com');

    button()!.click();
    expect(api.permissions.request).toHaveBeenCalledWith({ origins });
    await vi.waitFor(() => {
      expect(close).toHaveBeenCalled();
    });
  });

  it('turns it off for the site, leaving the page as it is', async () => {
    const { api, close, start } = setup(gitlabTab, true);
    await start();
    expect(status()).toBe('Quiet refresh is on for gitlab.example.com.');

    button()!.click();
    expect(api.permissions.remove).toHaveBeenCalledWith({ origins });
    await vi.waitFor(() => {
      expect(close).toHaveBeenCalled();
    });
  });

  it('stays on when the site cannot be turned off', async () => {
    const { api, close, start } = setup(gitlabTab, true);
    api.permissions.remove.mockResolvedValueOnce(false);
    await start();

    button()!.click();
    await vi.waitFor(() => {
      expect(api.permissions.remove).toHaveBeenCalled();
    });
    await Promise.resolve();
    expect(close).not.toHaveBeenCalled();
  });

  it('stays open when you decline the permission', async () => {
    const { api, close, start } = setup(gitlabTab);
    api.permissions.request.mockResolvedValueOnce(false);
    await start();

    button()!.click();
    await vi.waitFor(() => {
      expect(api.permissions.request).toHaveBeenCalled();
    });
    await Promise.resolve();
    expect(close).not.toHaveBeenCalled();
  });
});
