import { describe, expect, it } from 'vitest';
import { deepEqual } from '@/stores/tarkov/deepEqual';
class Point {
  constructor(
    public x: number,
    public y: number
  ) {}
}
describe('deepEqual', () => {
  it('uses strict identity for primitives, including -0 and NaN', () => {
    expect(deepEqual(1, 1)).toBe(true);
    expect(deepEqual('a', 'a')).toBe(true);
    expect(deepEqual(0, -0)).toBe(true);
    expect(deepEqual(Number.NaN, Number.NaN)).toBe(false);
    expect(deepEqual(1, '1')).toBe(false);
    expect(deepEqual(undefined, undefined)).toBe(true);
    expect(deepEqual(undefined, null)).toBe(false);
  });
  it('treats null as equal only to null', () => {
    expect(deepEqual(null, null)).toBe(true);
    expect(deepEqual(null, {})).toBe(false);
    expect(deepEqual({}, null)).toBe(false);
    expect(deepEqual(null, [])).toBe(false);
  });
  it('compares arrays by length and index, never against objects', () => {
    expect(deepEqual([1, [2, { a: 3 }]], [1, [2, { a: 3 }]])).toBe(true);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
    expect(deepEqual([1], [1, 2])).toBe(false);
    expect(deepEqual([], {})).toBe(false);
    expect(deepEqual({}, [])).toBe(false);
    expect(deepEqual({ 0: 'a', length: 1 }, ['a'])).toBe(false);
  });
  it('checks every index of sparse arrays', () => {
    const sparse: unknown[] = [];
    sparse[1] = 1;
    expect(0 in sparse).toBe(false);
    expect(deepEqual(sparse, [undefined, 1])).toBe(true);
    expect(deepEqual(sparse, [5, 1])).toBe(false);
    expect(deepEqual([5, 1], sparse)).toBe(false);
  });
  it('compares plain objects by own keys regardless of order', () => {
    expect(deepEqual({ a: 1, b: { c: [1] } }, { b: { c: [1] }, a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false);
    expect(deepEqual({ a: undefined }, { b: undefined })).toBe(false);
    expect(deepEqual({ a: undefined }, {})).toBe(false);
    expect(deepEqual({ a: 1 }, Object.create({ a: 1 }))).toBe(false);
  });
  it('ignores prototypes of objects tagged as plain objects', () => {
    expect(deepEqual(new Point(1, 2), { x: 1, y: 2 })).toBe(true);
    expect(deepEqual(Object.assign(Object.create(null), { a: 1 }), { a: 1 })).toBe(true);
  });
  it('never equates distinct non-plain objects or functions', () => {
    expect(deepEqual(new Date(1), new Date(1))).toBe(false);
    expect(deepEqual(new Map(), new Map())).toBe(false);
    expect(deepEqual(new Set([1]), new Set([1]))).toBe(false);
    expect(deepEqual(/a/, /a/)).toBe(false);
    const fn = () => 1;
    expect(deepEqual(fn, fn)).toBe(true);
    expect(
      deepEqual(
        () => 1,
        () => 1
      )
    ).toBe(false);
  });
  it('requires matching typeof even when string tags match', () => {
    const taggedFunction = Object.assign(() => 1, { [Symbol.toStringTag]: 'Object' });
    expect(deepEqual(taggedFunction, {})).toBe(false);
    expect(deepEqual({}, taggedFunction)).toBe(false);
  });
});
