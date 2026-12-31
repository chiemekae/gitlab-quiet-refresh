import { EDITABLE, fieldValue, isTextField, isUnsavedChoice } from './fields';

export interface Edits {
  // Something you changed on the page is still there, on screen or collapsed.
  pending(): boolean;
  // When the last of them left its field: submitted, discarded, or taken back.
  readonly settledAt: number;
}

// GitLab fills hidden fields with text of its own, so a value in a hidden field
// says nothing. What you changed yourself does: this follows those fields only.
export function trackEdits(doc: Document, signal: AbortSignal): Edits {
  const before = new WeakMap<Element, string>();
  const edited = new Set<Element>();
  let settledAt = Number.NEGATIVE_INFINITY;

  const fieldOf = (event: Event): Element | null => {
    // Inside an open shadow root the event names the host; its path does not.
    const target = event.composedPath()[0];
    if (!(target instanceof Element)) return null;
    const field = target.closest(EDITABLE) ?? target;
    return isTextField(field) || isUnsavedChoice(field) ? field : null;
  };

  const remember = (event: Event) => {
    const field = fieldOf(event);
    if (field && !edited.has(field)) before.set(field, fieldValue(field));
  };
  const edit = (event: Event) => {
    const field = fieldOf(event);
    if (field) edited.add(field);
  };
  const options = { capture: true, passive: true, signal };
  doc.addEventListener('focusin', remember, options);
  // A click changes a choice before any event reports it.
  doc.addEventListener('pointerdown', remember, options);
  doc.addEventListener('input', edit, options);
  doc.addEventListener('change', edit, options);

  const isPending = (field: Element) => {
    const value = fieldValue(field);
    return (
      field.isConnected && value.trim() !== '' && value !== before.get(field)
    );
  };

  return {
    pending() {
      for (const field of edited) {
        if (isPending(field)) continue;
        edited.delete(field);
        settledAt = Date.now();
      }
      return edited.size > 0;
    },
    get settledAt() {
      return settledAt;
    },
  };
}
