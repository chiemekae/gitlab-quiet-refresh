// GitLab scrolls inside a panel, which the browser does not restore on reload.
export const PANEL_SCROLLER = '.js-static-panel-inner';

export interface ScrollPosition {
  selector: string | null; // null: the document itself
  top: number;
}

const RETRY_MS = 100;

export function captureScroll(doc: Document): ScrollPosition {
  const panel = doc.querySelector(PANEL_SCROLLER);
  if (panel && panel.scrollHeight > panel.clientHeight) {
    return { selector: PANEL_SCROLLER, top: panel.scrollTop };
  }
  return { selector: null, top: doc.documentElement.scrollTop };
}

export interface RestoreOptions {
  // You started to use the page: where you are now beats where you were.
  cancelled: () => boolean;
  timeoutMs: number;
}

export function restoreScroll(
  doc: Document,
  { selector, top }: ScrollPosition,
  { cancelled, timeoutMs }: RestoreOptions,
): void {
  if (top === 0) return;
  const deadline = Date.now() + timeoutMs;

  const attempt = () => {
    if (cancelled()) return;
    const element = selector
      ? doc.querySelector(selector)
      : doc.documentElement;
    const timedOut = Date.now() >= deadline;
    const reachable =
      element !== null && element.scrollHeight - element.clientHeight >= top;
    if (element && (reachable || timedOut)) element.scrollTop = top;
    else if (!timedOut) setTimeout(attempt, RETRY_MS);
  };
  attempt();
}
