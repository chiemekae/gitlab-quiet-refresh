import { describe, expect, it, vi } from 'vitest';
import { onScreen, render } from '../../../test/dom';
import { isVisible } from './visible';

describe('isVisible', () => {
  it('needs a size, and no CSS hiding it', () => {
    render('<i></i><b></b><u></u>');
    const [sized, unsized, hidden] = [...document.body.children] as [
      Element,
      Element,
      Element,
    ];
    onScreen(sized);
    vi.spyOn(onScreen(hidden), 'checkVisibility').mockReturnValue(false);

    expect([sized, unsized, hidden].map(isVisible)).toEqual([
      true,
      false,
      false,
    ]);
  });
});
