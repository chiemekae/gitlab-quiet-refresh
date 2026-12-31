const TEXT_INPUT_TYPES = new Set([
  'text',
  'search',
  'email',
  'url',
  'tel',
  'password',
  'number',
  'date',
  'datetime-local',
  'month',
  'time',
  'week',
]);

export const EDITABLE =
  '[contenteditable="true"], [contenteditable=""], [contenteditable="plaintext-only"]';

export function isTextField(element: Element): boolean {
  if (element.tagName === 'TEXTAREA' || element.matches(EDITABLE)) return true;
  return (
    element instanceof HTMLInputElement && TEXT_INPUT_TYPES.has(element.type)
  );
}

// GitLab saves some choices the moment you make them ("Viewed" on a file, a
// task list item): holding a refresh for those would hold it for good. The
// ones in a form or the merge box wait for a button.
const CHOICES = 'input[type="checkbox"], input[type="radio"], select';
const UNSAVED_CHOICE_HOMES = 'form, .mr-state-widget';

export const isUnsavedChoice = (element: Element) =>
  element.matches(CHOICES) && element.closest(UNSAVED_CHOICE_HOMES) !== null;

const MEDIA = 'img:not(.ProseMirror-separator), video, audio, table, hr';

// Empty, or only spaces, means there is nothing to lose in it.
export function fieldValue(field: Element): string {
  if (field instanceof HTMLInputElement) {
    return ['checkbox', 'radio'].includes(field.type)
      ? String(field.checked)
      : field.value;
  }
  if (
    field instanceof HTMLTextAreaElement ||
    field instanceof HTMLSelectElement
  ) {
    return field.value;
  }
  // A pasted screenshot is a draft too, and has no text. The editor's own
  // separator images are not.
  const media = field.querySelectorAll(MEDIA).length;
  return field.textContent.trim() + '\uFFFC'.repeat(media);
}
