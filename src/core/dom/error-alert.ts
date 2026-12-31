import { isVisible } from './visible';

const ERROR_TEXT = /something went wrong/i;
const ALERTS = '.gl-alert, .flash-alert, [role="alert"]';

export const showsErrorAlert = (doc: Document) =>
  [...doc.querySelectorAll(ALERTS)].some(
    (alert) => ERROR_TEXT.test(alert.textContent) && isVisible(alert),
  );
