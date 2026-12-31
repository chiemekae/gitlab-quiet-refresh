import type { Timing } from '../timing';
import type { Activity } from './activity';
import type { Edits } from './edits';
import { EDITABLE, fieldValue, isTextField } from './fields';
import { isVisible } from './visible';

// Why a refresh has to wait.
export type Hold =
  | 'editing' // the cursor is in a field with text, or somewhere we cannot see into
  | 'draft' // text or a choice that is not saved yet
  | 'saving' // GitLab is saving, or just took your text
  | 'selection'
  | 'dialog'
  | 'active';

const OVERLAYS = [
  'dialog[open]',
  '.modal.show',
  '[role="dialog"]',
  '[role="menu"]',
  '[role="listbox"]',
  '.gl-new-dropdown-panel',
  '.gl-drawer',
  '.popover',
].join(', ');

// GitLab empties the comment box while the request is out, and puts the text
// back if it fails. This is the comment it shows meanwhile.
const SAVING = '.being-posted';

// Focus inside a frame or a component's shadow root stops at its host: what is
// being typed there cannot be read.
const isOpaque = (element: Element) =>
  element.tagName === 'IFRAME' || element.tagName.includes('-');

const hasVisibleDraft = (doc: Document) =>
  [...doc.querySelectorAll(`textarea, ${EDITABLE}`)].some(
    (field) => fieldValue(field).trim() !== '' && isVisible(field),
  );

export interface HoldContext {
  activity: Activity;
  edits: Edits;
  now: number;
  arrivedAt: number | null; // set until the first check after you come back
}

export function holdReason(
  doc: Document,
  { activity, edits, now, arrivedAt }: HoldContext,
  timing: Timing,
): Hold | null {
  const focused = doc.activeElement;
  if (focused) {
    if (isOpaque(focused)) return 'editing';
    // An empty box has nothing to lose, and keeps the cursor after you submit
    // from the keyboard. Only the shortcut on arrival stays off: you may be
    // back to write.
    if (
      isTextField(focused) &&
      (arrivedAt !== null || fieldValue(focused).trim() !== '')
    )
      return 'editing';
  }
  if (edits.pending() || hasVisibleDraft(doc)) return 'draft';
  if (
    now - edits.settledAt < timing.submitSettleMs ||
    doc.querySelector(SAVING)
  )
    return 'saving';
  if (doc.getSelection()?.toString().trim()) return 'selection';
  if ([...doc.querySelectorAll(OVERLAYS)].some(isVisible)) return 'dialog';
  const isActive =
    arrivedAt === null
      ? now - activity.lastAt < timing.idleMs
      : activity.lastDeliberateAt >= arrivedAt;
  return isActive ? 'active' : null;
}
