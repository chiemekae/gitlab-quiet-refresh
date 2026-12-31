import { describe, expect, it, vi } from 'vitest';
import { CONTENT_SCRIPT_ID, syncContentScripts, type SitesApi } from './sites';

describe('syncContentScripts', () => {
  function api(origins: string[] | undefined, registered: string[]) {
    return {
      permissions: {
        getAll: vi.fn(() => Promise.resolve(origins ? { origins } : {})),
      },
      scripting: {
        getRegisteredContentScripts: vi.fn(() =>
          Promise.resolve(registered.map((id) => ({ id }))),
        ),
        unregisterContentScripts: vi.fn(() => Promise.resolve()),
        registerContentScripts: vi.fn(() => Promise.resolve()),
      },
    } satisfies SitesApi;
  }

  it('runs on the four kinds of page, on every site you turned on', async () => {
    const sites = api(
      ['https://gitlab.example.com/*', 'https://gitlab.com/*'],
      [],
    );

    await expect(syncContentScripts(sites, 'content.js')).resolves.toEqual([
      'https://gitlab.example.com/*',
      'https://gitlab.com/*',
    ]);
    expect(sites.scripting.unregisterContentScripts).not.toHaveBeenCalled();
    expect(sites.scripting.registerContentScripts).toHaveBeenCalledWith([
      {
        id: CONTENT_SCRIPT_ID,
        matches: [
          'https://gitlab.example.com/*/-/merge_requests/*',
          'https://gitlab.example.com/*/-/pipelines*',
          'https://gitlab.example.com/*/-/jobs/*',
          'https://gitlab.com/*/-/merge_requests/*',
          'https://gitlab.com/*/-/pipelines*',
          'https://gitlab.com/*/-/jobs/*',
        ],
        js: ['content.js'],
        runAt: 'document_idle',
        persistAcrossSessions: true,
      },
    ]);
  });

  it('replaces the previous registration', async () => {
    const sites = api(['https://gitlab.com/*'], [CONTENT_SCRIPT_ID]);

    await syncContentScripts(sites, 'content.js');
    expect(sites.scripting.unregisterContentScripts).toHaveBeenCalledWith({
      ids: [CONTENT_SCRIPT_ID],
    });
    expect(sites.scripting.registerContentScripts).toHaveBeenCalled();
  });

  it('runs nowhere once every site is turned off', async () => {
    const sites = api(undefined, [CONTENT_SCRIPT_ID]);

    await expect(syncContentScripts(sites, 'content.js')).resolves.toEqual([]);
    expect(sites.scripting.registerContentScripts).not.toHaveBeenCalled();
  });
});
