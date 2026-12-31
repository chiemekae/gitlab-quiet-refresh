import { browser } from 'wxt/browser';
import { defineContentScript } from 'wxt/utils/define-content-script';
import { startContentScript } from '../extension/content/content';
import type { ReadReply } from '../extension/messages';

// Registered at runtime, for the sites you turn it on for.
export default defineContentScript({
  registration: 'runtime',
  main(ctx) {
    startContentScript(
      window,
      // After an update or a removal, the script this page still runs has no
      // extension behind it any more. WXT also stops it when a newer one starts.
      async (request) =>
        ctx.isInvalid
          ? { kind: 'off' }
          : browser.runtime.sendMessage<unknown, ReadReply>(request),
      ctx.signal,
    );
  },
});
