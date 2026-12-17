import { describe, expect, it, vi } from 'vitest';
import { assertTeamMutationSucceeded, teamMutationErrorMessage } from '@/stores/team/membership';
describe('team mutation outcomes', () => {
  it('accepts a successful mutation without reading the fallback message', () => {
    const fallback = vi.fn(() => 'fallback');
    expect(() =>
      assertTeamMutationSucceeded({ message: 'ignored', success: true }, fallback)
    ).not.toThrow();
    expect(fallback).not.toHaveBeenCalled();
  });
  it('throws the message the Edge Function sent with a rejection', () => {
    const fallback = vi.fn(() => 'fallback');
    expect(() =>
      assertTeamMutationSucceeded({ message: 'Team is full', success: false }, fallback)
    ).toThrow(new Error('Team is full'));
    expect(fallback).not.toHaveBeenCalled();
  });
  it.each([
    ['a rejection without a message', { success: false }],
    ['a rejection with an empty message', { message: '', success: false }],
    ['a missing response', undefined],
    ['a null response', null],
  ])('throws the fallback message for %s', (_label, result) => {
    expect(() => assertTeamMutationSucceeded(result, () => 'Failed to join team')).toThrow(
      new Error('Failed to join team')
    );
  });
  it.each([
    ['an error message', new Error('Invite expired'), 'Invite expired'],
    [
      'a response body message behind an empty error message',
      Object.assign(new Error(''), { data: { message: 'Code mismatch' } }),
      'Code mismatch',
    ],
    ['a plain object message', { message: 'Not the team owner' }, 'Not the team owner'],
    ['a plain response body message', { data: { message: 'Cooldown active' } }, 'Cooldown active'],
    ['the raw value without a null response body', { data: null }, '[object Object]'],
    ['the error name of an empty error', new Error(''), 'Error'],
    ['a thrown string', 'offline', 'offline'],
    ['an empty thrown string', '', ''],
    ['a thrown number', 0, '0'],
    ['undefined', undefined, 'undefined'],
    ['null', null, 'null'],
  ])('maps %s to the reported message', (_label, failure, message) => {
    expect(teamMutationErrorMessage(failure)).toBe(message);
  });
});
