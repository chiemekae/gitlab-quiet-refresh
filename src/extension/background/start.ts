import type { browser as wxtBrowser } from 'wxt/browser';
import { TIMING, type Timing } from '../../core/timing';
import { FAILED, type ReadRequest } from '../messages';
import { createReader } from './read';
import { routesOf, siteOf, syncContentScripts } from './sites';
import { fingerprintSource } from './source';

export type Browser = typeof wxtBrowser;

export const CONTENT_SCRIPT_FILE = '/content-scripts/content.js';

export function startBackground(browser: Browser, timing: Timing = TIMING) {
  const read = createReader({
    source: fingerprintSource(
      (input, init) => fetch(input, init),
      timing.requestTimeoutMs,
    ),
    isOn: (origin) =>
      browser.permissions.contains({ origins: [siteOf(origin)] }),
    sharedReadMs: timing.sharedReadMs,
  });
  // One sync at a time: two in a row would register the same script twice.
  let syncing: Promise<string[]> = Promise.resolve([]);
  const sync = () => {
    const run = () => syncContentScripts(browser, CONTENT_SCRIPT_FILE);
    syncing = syncing.then(run, run);
    return syncing;
  };
  // The registered script waits for the next page load: pages already open get
  // it here, with no reload.
  const startInOpenTabs = async (sites: string[]) => {
    if (sites.length === 0) return;
    const open = await browser.tabs.query({ url: routesOf(sites) });
    const ids = open.map((tab) => tab.id).filter((id) => id !== undefined);
    // A tab that refuses the script (discarded, an error page) keeps the rest.
    await Promise.allSettled(
      ids.map((tabId) =>
        browser.scripting.executeScript({
          target: { tabId },
          files: [CONTENT_SCRIPT_FILE],
        }),
      ),
    );
  };

  browser.runtime.onMessage.addListener(
    (
      message: unknown,
      sender: { url?: string },
      sendResponse: (reply: unknown) => void,
    ) => {
      if (!sender.url) return false;
      read(sender.url, message as ReadRequest).then(sendResponse, () => {
        sendResponse(FAILED);
      });
      return true;
    },
  );
  browser.runtime.onInstalled.addListener(() => {
    void sync().then(startInOpenTabs);
  });
  browser.runtime.onStartup.addListener(() => {
    void sync();
  });
  browser.permissions.onAdded.addListener(({ origins = [] }) => {
    void sync().then(() => startInOpenTabs(origins));
  });
  browser.permissions.onRemoved.addListener(() => {
    void sync();
  });
}
