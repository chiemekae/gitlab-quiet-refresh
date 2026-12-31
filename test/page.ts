import { vi, type Mock } from 'vitest';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  get length() {
    return this.values.size;
  }
  clear() {
    this.values.clear();
  }
  getItem(key: string) {
    return this.values.get(key) ?? null;
  }
  key(index: number) {
    return [...this.values.keys()][index] ?? null;
  }
  removeItem(key: string) {
    this.values.delete(key);
  }
  setItem(key: string, value: string) {
    this.values.set(key, value);
  }
}

export interface FakeWindow {
  win: Window;
  doc: Document;
  events: EventTarget;
  location: URL & { reload: Mock };
  session: Storage;
  setHidden(hidden: boolean): void;
  dispatch(type: string): void;
}

// A window of its own per test: its own document, location, storage and event
// target, so pages from different tests never hear each other.
export function fakeWindow(url: string): FakeWindow {
  const doc = document.implementation.createHTMLDocument('GitLab');
  let hidden = false;
  Object.defineProperty(doc, 'hidden', { get: () => hidden });
  const events = new EventTarget();
  const location = Object.assign(new URL(url), { reload: vi.fn() });
  const session = new MemoryStorage();
  const win = {
    document: doc,
    location,
    sessionStorage: session,
    addEventListener: events.addEventListener.bind(events),
  } as unknown as Window;
  return {
    win,
    doc,
    events,
    location,
    session,
    setHidden(next) {
      hidden = next;
    },
    dispatch(type) {
      events.dispatchEvent(new Event(type));
    },
  };
}
