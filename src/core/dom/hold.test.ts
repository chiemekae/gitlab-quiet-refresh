import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { onScreen, render } from '../../../test/dom';
import { TIMING } from '../timing';
import { trackActivity, type Activity } from './activity';
import { trackEdits, type Edits } from './edits';
import { showsErrorAlert } from './error-alert';
import { holdReason } from './hold';

const START = 1_000_000;
let stop: AbortController;
let activity: Activity;
let edits: Edits;

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  stop = new AbortController();
  activity = trackActivity(window, stop.signal);
  edits = trackEdits(document, stop.signal);
  vi.setSystemTime(START + 60_000); // idle for a minute
});

afterEach(() => {
  stop.abort();
  document.body.innerHTML = '';
  window.getSelection()?.removeAllRanges();
  vi.useRealTimers();
});

const hold = (arrivedAt: number | null = null) =>
  holdReason(document, { activity, edits, now: Date.now(), arrivedAt }, TIMING);
const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);
const $ = (selector: string) => document.querySelector<HTMLElement>(selector)!;
const field = (selector: string) => $(selector) as HTMLInputElement;
const fire = (element: EventTarget, type: string) =>
  element.dispatchEvent(new Event(type, { bubbles: true, composed: true }));

function type(input: HTMLInputElement, text: string) {
  input.focus();
  input.value = text;
  fire(input, 'input');
}

function choose(box: HTMLInputElement, checked: boolean) {
  fire(box, 'pointerdown');
  box.checked = checked;
  fire(box, 'change');
}

describe('holdReason', () => {
  it('lets an idle page refresh, with or without something focused', () => {
    expect(hold()).toBeNull();

    vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    vi.spyOn(document, 'getSelection').mockReturnValue(null);
    expect(hold()).toBeNull();
  });

  describe('while you write', () => {
    it('holds for as long as the cursor is in a field with text', () => {
      render('<textarea></textarea>');
      type(field('textarea'), 'draft');

      wait(60 * 60_000);
      expect(hold()).toBe('editing');
    });

    it('holds for text in a rich text editor', () => {
      render('<div contenteditable="true" tabindex="0"><p>draft</p></div>');
      onScreen($('div'));

      expect(hold()).toBe('draft');
      $('div').focus();
      expect(hold()).toBe('editing');
    });

    it('holds for a rich text draft that is only a screenshot', () => {
      render('<div contenteditable="true"> <img src="data:,"></div>');
      onScreen($('div'));
      expect(hold()).toBe('draft');
    });

    it('reads an empty rich text editor as empty', () => {
      render(
        '<div contenteditable="true"><p><img class="ProseMirror-separator"><br></p> </div>',
      );
      onScreen($('div'));
      expect(hold()).toBeNull();
    });

    it('holds where it cannot see what you type', () => {
      render('<iframe></iframe>');
      $('iframe').focus();
      expect(hold()).toBe('editing');

      render('<x-editor tabindex="0"></x-editor>');
      $('x-editor').focus();
      expect(hold()).toBe('editing');
    });

    it('lets an empty focused box refresh, but not as you come back', () => {
      render('<textarea></textarea>');
      $('textarea').focus();

      expect(hold()).toBeNull();
      expect(hold(Date.now())).toBe('editing');
    });
  });

  describe('for a draft', () => {
    it('holds for one you left on screen', () => {
      render('<textarea></textarea>');
      type(onScreen(field('textarea')), 'draft');
      $('textarea').blur();
      expect(hold()).toBe('draft');
    });

    it('holds for one GitLab restored', () => {
      render('<textarea>draft</textarea>');
      onScreen($('textarea'));
      expect(hold()).toBe('draft');
    });

    it('holds for one you collapsed', () => {
      render('<textarea></textarea>');
      type(field('textarea'), 'draft'); // no size: off screen
      $('textarea').blur();
      expect(hold()).toBe('draft');
    });

    it('ignores the hidden text GitLab keeps on every page', () => {
      render('<textarea class="js-task-list-field">description</textarea>');
      expect(hold()).toBeNull();
    });

    it('ignores a field you visited and left as it was', () => {
      render('<input value="main">');
      type(field('input'), 'main');
      $('input').blur();
      hold();
      wait(TIMING.submitSettleMs);
      expect(hold()).toBeNull();
    });

    it('holds for a draft inside a component', () => {
      render('<x-form></x-form>');
      const root = $('x-form').attachShadow({ mode: 'open' });
      root.innerHTML = '<input>';
      type(root.querySelector('input')!, 'draft');
      root.querySelector('input')!.blur();
      expect(hold()).toBe('draft');
    });

    it('holds for a choice that still needs a button', () => {
      render('<form><input type="checkbox"></form>');
      choose(field('input'), true);
      expect(hold()).toBe('draft');

      choose(field('input'), false);
      wait(TIMING.submitSettleMs);
      hold();
      wait(TIMING.submitSettleMs);
      expect(hold()).toBeNull();
    });

    it('holds for another option of a list in the merge box', () => {
      render(
        '<div class="mr-state-widget"><select><option>a<option>b</select></div>',
      );
      const list = field('select');
      list.focus();
      list.value = 'b';
      fire(list, 'change');
      list.blur();
      expect(hold()).toBe('draft');
    });

    it('ignores a choice GitLab saves on the spot, and things that are no field', () => {
      render('<input type="checkbox" data-viewed-checkbox><p>text</p>');
      choose(field('input'), true);
      fire($('p'), 'input');
      fire(document, 'input');
      wait(TIMING.idleMs);
      expect(hold()).toBeNull();
    });
  });

  describe('while GitLab saves', () => {
    it('holds for 15 s after your text left its field, even as you come back', () => {
      render('<textarea></textarea>');
      type(field('textarea'), 'comment');
      expect(hold()).toBe('editing');

      field('textarea').value = ''; // submitted from the keyboard
      expect(hold()).toBe('saving');
      $('textarea').blur();
      expect(hold(Date.now())).toBe('saving');

      wait(TIMING.submitSettleMs);
      expect(hold()).toBeNull();
    });

    it('holds the same way when the whole editor closes', () => {
      render('<textarea></textarea>');
      type(field('textarea'), 'reply');
      $('textarea').remove();
      expect(hold()).toBe('saving');
    });

    it('holds for as long as GitLab shows the comment as being posted', () => {
      render('<div class="being-posted"></div>');
      expect(hold()).toBe('saving');
    });
  });

  it('holds while text is selected', () => {
    render('<p>some text</p>');
    const range = document.createRange();
    range.selectNodeContents($('p'));
    window.getSelection()!.addRange(range);
    expect(hold()).toBe('selection');
  });

  it('holds while a dialog or menu is open, not while one is hidden', () => {
    render('<div role="dialog"></div><div role="menu"></div>');
    expect(hold()).toBeNull();

    onScreen($('[role="menu"]'));
    expect(hold()).toBe('dialog');
  });

  describe('for your presence', () => {
    it('waits for 8 s without input, scrolling included', () => {
      fire(document.body, 'scroll');
      wait(TIMING.idleMs - 1);
      expect(hold()).toBe('active');
      wait(1);
      expect(hold()).toBeNull();
    });

    it('skips that as you come back, unless you already did something', () => {
      fire(document.body, 'pointermove');
      expect(hold(Date.now())).toBeNull();

      fire(document.body, 'keydown');
      expect(hold(Date.now())).toBe('active');
    });
  });
});

describe('showsErrorAlert', () => {
  it('finds a visible "Something went wrong"', () => {
    render('<div class="gl-alert">Something went wrong. Try again.</div>');
    expect(showsErrorAlert(document)).toBe(false);

    onScreen($('.gl-alert'));
    expect(showsErrorAlert(document)).toBe(true);
  });

  it('ignores other alerts', () => {
    render('<div class="gl-alert">This project is archived.</div>');
    onScreen($('.gl-alert'));
    expect(showsErrorAlert(document)).toBe(false);
  });
});
