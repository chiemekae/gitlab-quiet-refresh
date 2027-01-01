import { EDITABLE, fieldValue, isTextField, isUnsavedChoice } from './fields';
import { isVisible } from './visible';

export interface Edits {
  // Something you changed is still unsaved: on screen, collapsed, or in an
  // editor GitLab took down and can put back.
  pending(): boolean;
  // When the last of them left its field: submitted, discarded, or taken back.
  readonly settledAt: number;
}

interface Edit {
  value: string; // the last one seen: a rich text editor empties as it goes
  noteForm: Element | null;
  home: string | null;
  isStranded: boolean; // its editor is gone, and you did not close it
}

const NOTE_FORM = '.common-note-form';
const DIALOG = '[role="dialog"], .modal, dialog';
const TEXT_AREAS = `textarea, ${EDITABLE}`;

// GitLab locks an editor while it saves what is in it.
const isLocked = (field: Element) =>
  field.matches(':disabled, [contenteditable="false"]');

// What a comment belongs to: its file, or its thread outside a diff. A draft can
// move to other lines, but never leaves its file.
const homeOf = (field: Element) =>
  field.closest('diff-file[id], .diff-file[id]')?.id ??
  field.closest('[data-discussion-id]')?.getAttribute('data-discussion-id') ??
  null;

const textFieldsIn = (root: ParentNode) =>
  [...root.querySelectorAll(TEXT_AREAS)].filter(
    (field) => fieldValue(field).trim() !== '',
  );

// GitLab fills hidden fields with text of its own, so a value in a hidden field
// says nothing. What you changed yourself does: this follows those fields, and
// the comments you have open.
export function trackEdits(doc: Document, signal: AbortSignal): Edits {
  const before = new WeakMap<Element, string>();
  const edits = new Map<Element, Edit>();
  let settledAt = Number.NEGATIVE_INFINITY;
  // The form or dialog you last clicked or typed in, if any.
  let lastTouched: Element | null = null;

  const fieldOf = (event: Event): Element | null => {
    // Inside an open shadow root the event names the host; its path does not.
    const target = event.composedPath()[0];
    if (!(target instanceof Element)) return null;
    const field = target.closest(EDITABLE) ?? target;
    return isTextField(field) || isUnsavedChoice(field) ? field : null;
  };

  const follow = (field: Element) => {
    edits.set(field, {
      value: fieldValue(field),
      noteForm: field.closest(NOTE_FORM),
      home: homeOf(field),
      isStranded: false,
    });
  };
  const settle = (field: Element) => {
    edits.delete(field);
    settledAt = Date.now();
  };

  // A comment form that goes away with text in it was closed by you (from the
  // form, or the dialog that asks whether to discard it), or saved. Otherwise,
  // as when you switch files, GitLab keeps the text in memory only.
  const isStranding = (field: Element, { noteForm }: Edit) =>
    noteForm !== null &&
    !isLocked(field) &&
    (noteForm.isConnected ||
      (lastTouched !== noteForm && !lastTouched?.matches(DIALOG)));

  // Where a stranded text shows up again: in the same form when you switch
  // between rich and plain text, or in the same file or thread when GitLab
  // restores it. The same text anywhere else is another comment.
  const findAgain = ({ noteForm, home, value }: Edit) => {
    const [other] = noteForm?.isConnected ? textFieldsIn(noteForm) : [];
    return (
      other ??
      textFieldsIn(doc).find(
        (field) =>
          fieldValue(field) === value &&
          homeOf(field) === home &&
          isVisible(field),
      )
    );
  };

  const update = () => {
    for (const [field, edit] of [...edits]) {
      if (field.isConnected) {
        const value = fieldValue(field);
        if (value.trim() === '' || value === before.get(field)) settle(field);
        else edit.value = value;
        continue;
      }
      edit.isStranded ||= isStranding(field, edit);
      if (!edit.isStranded) {
        settle(field);
        continue;
      }
      const again = findAgain(edit);
      if (!again) continue;
      edits.delete(field);
      follow(again);
    }
  };

  const remember = (event: Event) => {
    const field = fieldOf(event);
    if (field && !edits.has(field)) before.set(field, fieldValue(field));
  };
  const edit = (event: Event) => {
    const field = fieldOf(event);
    if (field) follow(field);
  };
  const touch = (event: Event) => {
    update();
    // A pasted image or a restored draft is text you have not typed here. What
    // you do next may take its editor down.
    for (const field of textFieldsIn(doc)) {
      const isNew =
        !edits.has(field) && fieldValue(field) !== before.get(field);
      if (isNew && field.closest(NOTE_FORM) && isVisible(field)) follow(field);
    }
    const target = event.composedPath()[0];
    lastTouched =
      target instanceof Element
        ? target.closest(`${NOTE_FORM}, ${DIALOG}`)
        : null;
  };

  const options = { capture: true, passive: true, signal };
  doc.addEventListener('pointerdown', touch, options);
  doc.addEventListener('keydown', touch, options);
  doc.addEventListener('focusin', remember, options);
  // A click changes a choice before any event reports it.
  doc.addEventListener('pointerdown', remember, options);
  doc.addEventListener('input', edit, options);
  doc.addEventListener('change', edit, options);

  // Right when an editor goes, the last thing you touched tells why.
  const observer = new MutationObserver(() => {
    if (edits.size > 0) update();
  });
  observer.observe(doc, { childList: true, subtree: true });
  signal.addEventListener('abort', () => {
    observer.disconnect();
  });

  return {
    pending() {
      update();
      return edits.size > 0;
    },
    get settledAt() {
      return settledAt;
    },
  };
}
