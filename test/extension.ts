import { vi } from 'vitest';
import type { Browser } from '../src/extension/background/start';

type Listener = (...args: never[]) => unknown;

function event() {
  const listeners: Listener[] = [];
  return {
    listeners,
    addListener: (listener: Listener) => {
      listeners.push(listener);
    },
    fire: (...args: unknown[]) =>
      listeners.map((listener) =>
        (listener as (...a: unknown[]) => unknown)(...args),
      ),
  };
}

export function fakeExtensionBrowser(granted: string[] = []) {
  const fake = {
    tabs: {
      query: vi.fn(() => Promise.resolve([] as { id?: number }[])),
    },
    runtime: {
      onMessage: event(),
      onInstalled: event(),
      onStartup: event(),
    },
    permissions: {
      getAll: vi.fn(() => Promise.resolve({ origins: granted })),
      contains: vi.fn(({ origins }: { origins: string[] }) =>
        Promise.resolve(origins.every((origin) => granted.includes(origin))),
      ),
      onAdded: event(),
      onRemoved: event(),
    },
    scripting: {
      getRegisteredContentScripts: vi.fn(() =>
        Promise.resolve([] as { id: string }[]),
      ),
      registerContentScripts: vi.fn(() => Promise.resolve()),
      unregisterContentScripts: vi.fn(() => Promise.resolve()),
      executeScript: vi.fn(() => Promise.resolve([])),
    },
  };
  return { fake, browser: fake as unknown as Browser };
}
