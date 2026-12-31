import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, scrollable } from '../../../test/dom';
import { captureScroll, PANEL_SCROLLER, restoreScroll } from './scroll';

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
  document.documentElement.scrollTop = 0;
});

function panel(): HTMLElement {
  render('<div class="js-static-panel-inner"></div>');
  return document.querySelector(PANEL_SCROLLER)!;
}

describe('captureScroll', () => {
  it('reads the GitLab panel when it scrolls', () => {
    const element = panel();
    scrollable(element, { scrollHeight: 4_000, clientHeight: 800 });
    element.scrollTop = 1_500;

    expect(captureScroll(document)).toEqual({
      selector: PANEL_SCROLLER,
      top: 1_500,
    });
  });

  it('reads the document when the panel is short or absent', () => {
    scrollable(panel(), { scrollHeight: 500, clientHeight: 800 });
    expect(captureScroll(document).selector).toBeNull();

    document.body.innerHTML = '';
    expect(captureScroll(document)).toEqual({
      selector: null,
      top: 0,
    });
  });
});

describe('restoreScroll', () => {
  const calm = { cancelled: () => false, timeoutMs: 10_000 };
  const position = { selector: PANEL_SCROLLER, top: 1_500 };

  it('leaves a page that was at the top alone', () => {
    const element = panel();
    element.scrollTop = 5;
    restoreScroll(document, { selector: PANEL_SCROLLER, top: 0 }, calm);
    expect(element.scrollTop).toBe(5);
  });

  it('waits for the page to grow back, then scrolls', () => {
    const element = panel();
    scrollable(element, { scrollHeight: 900, clientHeight: 800 });
    restoreScroll(document, position, calm);
    expect(element.scrollTop).toBe(0);

    scrollable(element, { scrollHeight: 4_000, clientHeight: 800 });
    vi.advanceTimersByTime(100);
    expect(element.scrollTop).toBe(1_500);
  });

  it('scrolls the document as far as it can once time is up', () => {
    const root = document.documentElement;
    scrollable(root, { scrollHeight: 900, clientHeight: 800 });
    restoreScroll(document, { selector: null, top: 1_500 }, calm);
    expect(root.scrollTop).toBe(0);

    vi.advanceTimersByTime(10_000);
    expect(root.scrollTop).toBe(1_500);
  });

  it('gives up when the scroller never shows up', () => {
    restoreScroll(document, position, calm);

    vi.advanceTimersByTime(20_000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('leaves the page alone once you use it first', () => {
    let used = false;
    const element = panel();
    scrollable(element, { scrollHeight: 900, clientHeight: 800 });
    restoreScroll(document, position, { ...calm, cancelled: () => used });

    used = true;
    scrollable(element, { scrollHeight: 4_000, clientHeight: 800 });
    vi.advanceTimersByTime(20_000);
    expect(element.scrollTop).toBe(0);
  });
});
