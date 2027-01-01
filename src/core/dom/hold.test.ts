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

  // In file-by-file view GitLab takes the editor down with the file, keeps the
  // text in memory, and puts it back with the file. A refresh would lose it.
  describe('for a comment whose editor GitLab took down', () => {
    const NOTE_FORM =
      '<form class="common-note-form"><textarea></textarea><button></button></form>';
    const settle = async () => {
      await Promise.resolve(); // DOM changes are reported in a microtask
      wait(TIMING.submitSettleMs);
      return hold();
    };
    const show = (html: string) => {
      render(`<main>${html}</main><a>Next</a><div role="dialog"><i></i></div>`);
      onScreen(field('textarea'));
    };
    const swap = (html: string) => {
      $('main').innerHTML = html;
    };

    beforeEach(() => {
      show(NOTE_FORM);
      type(field('textarea'), 'inline comment');
    });

    it('holds after you switch to another file', async () => {
      fire($('a'), 'pointerdown');
      swap('another file');
      expect(await settle()).toBe('draft');

      wait(60 * 60_000);
      expect(hold()).toBe('draft');
    });

    it('holds after you switch with a shortcut', async () => {
      fire(document, 'keydown');
      swap('another file');
      expect(await settle()).toBe('draft');
    });

    it('holds for a rich text comment, which empties as it goes', async () => {
      show(
        '<form class="common-note-form"><textarea></textarea><div contenteditable="true"></div></form>',
      );
      const editor = $('[contenteditable]');
      editor.textContent = 'inline comment';
      fire(editor, 'input');
      fire($('a'), 'pointerdown');
      editor.textContent = '';
      swap('another file');
      expect(await settle()).toBe('draft');
    });

    it('holds for text you did not type: a pasted image, a restored draft', async () => {
      show(
        '<form class="common-note-form"><textarea></textarea><div contenteditable="true"><img></div></form>',
      );
      onScreen($('[contenteditable]'));
      fire($('a'), 'pointerdown');
      swap('another file');
      expect(await settle()).toBe('draft');
    });

    it('follows the draft back into its editor, and lets go once you clear it', async () => {
      fire($('a'), 'pointerdown');
      swap('another file');
      await settle();
      swap(NOTE_FORM);
      field('textarea').value = 'inline comment';
      onScreen(field('textarea'));
      await Promise.resolve();
      expect(hold()).toBe('draft');

      field('textarea').value = '';
      expect(hold()).toBe('saving');
      expect(await settle()).toBeNull();
    });

    describe('in a file or a thread', () => {
      beforeEach(() => {
        type(field('textarea'), ''); // start without the draft above
        hold();
      });

      const file = (id: string) =>
        `<diff-file id="${id}">${NOTE_FORM}</diff-file>`;
      const thread = (id: string) =>
        `<div data-discussion-id="${id}">${NOTE_FORM}</div>`;
      const TEXT = 'inline comment';
      const write = (text: string) => {
        fire(field('textarea'), 'keydown');
        type(field('textarea'), text);
      };
      const leaveFor = async (html: string) => {
        fire($('a'), 'pointerdown');
        swap(html);
        onScreen(field('textarea'));
        await Promise.resolve();
      };
      // GitLab fills a restored editor before it puts it on the page.
      const restored = (html: string) =>
        html.replaceAll('<textarea>', `<textarea>${TEXT}`);

      it.each([
        ['file', file],
        ['thread', thread],
      ])(
        'keeps the draft when you clear one with the same text in another %s',
        async (_, place) => {
          show(place('a'));
          write(TEXT);
          await leaveFor(place('b'));

          write(TEXT); // the same for a moment
          write(`${TEXT}, and more`);
          write('');
          expect(await settle()).toBe('draft');

          await leaveFor(restored(place('a')));
          expect(hold()).toBe('draft');
          write('');
          hold();
          expect(await settle()).toBeNull();
        },
      );

      it('keeps two drafts with the same text in two files', async () => {
        show(file('a'));
        write(TEXT);
        await leaveFor(file('b'));
        write(TEXT);
        await leaveFor(restored(file('a')));
        write('');
        hold();
        expect(await settle()).toBe('draft');

        await leaveFor(restored(file('b')));
        write('');
        hold();
        expect(await settle()).toBeNull();
      });

      it('follows the draft to other lines of its file', async () => {
        const at = (line: string, form: string) =>
          `<diff-file id="a"><div data-discussion-id="${line}">${form}</div></diff-file>`;
        show(at('7', NOTE_FORM));
        type(field('textarea'), 'inline comment');
        fire($('a'), 'pointerdown');
        swap(
          at('9', NOTE_FORM.replace('<textarea>', '<textarea>inline comment')),
        );
        onScreen(field('textarea'));
        expect(hold()).toBe('draft');

        field('textarea').value = '';
        hold();
        expect(await settle()).toBeNull();
      });
    });

    it('follows the draft into the other editor when you switch modes', async () => {
      fire($('button'), 'pointerdown');
      field('textarea').remove();
      await Promise.resolve();
      expect(hold()).toBe('draft'); // the other editor is still loading

      $('form').insertAdjacentHTML(
        'afterbegin',
        '<div contenteditable="true">inline comment, rendered</div>',
      );
      await Promise.resolve();
      fire($('a'), 'pointerdown');
      swap('another file');
      expect(await settle()).toBe('draft');
    });

    it('lets go when you close the editor yourself', async () => {
      fire($('button'), 'pointerdown');
      swap('the comment, posted');
      expect(await settle()).toBeNull();
    });

    it('lets go when you confirm that you discard it', async () => {
      fire($('button'), 'pointerdown');
      fire($('i'), 'pointerdown');
      swap('no editor');
      expect(await settle()).toBeNull();
    });

    it('lets go when GitLab was saving it as you moved on', async () => {
      fire($('button'), 'pointerdown');
      field('textarea').disabled = true;
      fire($('a'), 'pointerdown');
      swap('another file');
      expect(await settle()).toBeNull();
    });

    it('lets go of an edit that changed nothing', async () => {
      field('textarea').value = '';
      fire($('a'), 'pointerdown');
      swap('another file');
      expect(await settle()).toBeNull();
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
