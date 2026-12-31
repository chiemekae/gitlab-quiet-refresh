import { describe, expect, it } from 'vitest';
import { absorbUnknowns, changedKeys, isUrgent } from './changes';

describe('changedKeys', () => {
  it('names the keys whose value moved', () => {
    expect(
      changedKeys({ a: 1, b: 'x', c: null }, { a: 2, b: 'x', c: 'y' }),
    ).toEqual(['a', 'c']);
  });

  it('never counts an unknown value as a change', () => {
    expect(changedKeys({ a: 1 }, { a: undefined })).toEqual([]);
  });
});

describe('absorbUnknowns', () => {
  it('adopts the first known value of a key the reference missed', () => {
    expect(absorbUnknowns({ a: undefined, b: 1 }, { a: 'x', b: 2 })).toEqual({
      a: 'x',
      b: 1,
    });
  });

  it('keeps a key unknown while it stays unknown', () => {
    expect(absorbUnknowns({ a: undefined }, { a: undefined })).toEqual({
      a: undefined,
    });
  });
});

describe('isUrgent', () => {
  it('reads an edit alone as not urgent', () => {
    expect(isUrgent(['updatedAt'])).toBe(false);
  });

  it('reads anything beyond an edit as urgent', () => {
    expect(isUrgent(['updatedAt', 'comments'])).toBe(true);
  });
});
