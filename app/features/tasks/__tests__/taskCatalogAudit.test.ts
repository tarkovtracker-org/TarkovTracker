import { describe, expect, it } from 'vitest';
import { auditTaskCatalog } from '@/features/tasks/taskCatalogAudit';
import { TASK_ID_REGISTRY } from '@/utils/constants';
import type { Task } from '@/types/tarkov';
const req = (id: string, status = ['complete']) => ({ task: { id }, status });
const audit = (tasks: Task[]) =>
  Object.fromEntries(auditTaskCatalog(tasks, 'pvp').map(({ task, reasons }) => [task.id, reasons]));
describe('admin quest catalog audit', () => {
  it('ignores ordinary locks and disabled quests but catches broken references and their descendants', () => {
    expect(
      audit([
        { id: 'root', minPlayerLevel: 50, factionName: 'BEAR' },
        {
          id: 'normal',
          taskRequirements: [req('root', ['failed'])],
          failedRequirements: [req('root')],
        },
        { id: 'disabled', disabled: true },
        { id: 'missing', taskRequirements: [req('not-in-mode')] },
        { id: 'blocked', taskRequirements: [req('missing')] },
        { id: 'disabled-child', taskRequirements: [req('disabled')] },
        {
          id: 'alternate',
          taskRequirements: [req('missing')],
          storyUnlocks: [{ id: 'story', name: 'Story' }],
        },
      ])
    ).toEqual({
      missing: [{ code: 'missing_prerequisite', reference: 'not-in-mode' }],
      blocked: [{ code: 'unreachable_prerequisite', reference: 'missing' }],
      'disabled-child': [{ code: 'disabled_prerequisite', reference: 'disabled' }],
    });
  });
  it('detects cycles and downstream dead ends, but permits a cycle with a story alternative', () => {
    expect(
      audit([
        { id: 'a', taskRequirements: [req('b')] },
        { id: 'b', taskRequirements: [req('a')] },
        { id: 'c', taskRequirements: [req('b')] },
        { id: 'd', taskRequirements: [req('e')], storyUnlocks: [{ id: 'story', name: 'Story' }] },
        { id: 'e', taskRequirements: [req('d')] },
      ])
    ).toEqual({
      a: [{ code: 'unreachable_prerequisite', reference: 'b' }],
      b: [{ code: 'unreachable_prerequisite', reference: 'a' }],
      c: [{ code: 'unreachable_prerequisite', reference: 'b' }],
    });
  });
  it('reports unknown gate shapes without guessing player eligibility', () => {
    expect(
      audit([
        { id: 'malformed', taskRequirements: [req('root', ['unknown'])] },
        {
          id: 'unknown',
          normalizedTraderRequirements: [
            { id: 'unknown', requirementType: 'unknown', reason: 'type' },
          ],
          otherRequirements: [{ type: 'unknown' }],
          requirementDiagnostics: ['prestige_reference'],
        },
        {
          id: 'supported',
          minPlayerLevel: 70,
          otherRequirements: [{ type: 'dialogue', id: 'dialogue', traders: ['trader'] }],
        },
        { id: 'root' },
      ])
    ).toEqual({
      malformed: [{ code: 'malformed_prerequisite' }],
      unknown: [
        { code: 'unknown_prestige' },
        { code: 'unknown_trader' },
        { code: 'unknown_other' },
      ],
    });
  });
  it('flags unresolved prestige references, but not valid prestige progression gates', () => {
    const result = auditTaskCatalog(
      [
        { id: 'unknown', requiredPrestige: { id: 'missing' } },
        { id: 'resolved', requiredPrestige: { id: 'valid' } },
      ],
      'pvp',
      new Map([['resolved', 3]])
    );
    expect(result.map(({ task, reasons }) => [task.id, reasons])).toEqual([
      ['unknown', [{ code: 'unknown_prestige' }]],
    ]);
  });
  it('reports missing failure references but preserves valid failure branches', () => {
    expect(
      audit([
        { id: 'missing', failedRequirements: [req('no-task')] },
        { id: 'root' },
        { id: 'valid', failedRequirements: [req('root', ['failed'])] },
      ])
    ).toEqual({ missing: [{ code: 'missing_failed_requirement', reference: 'no-task' }] });
  });
  it('allows either configured or reward-based trader unlock paths', () => {
    const trader = { id: 'fixture-keeper', name: 'Lightkeeper' };
    const task = { id: 'keeper-task', trader };
    expect(audit([task])).toEqual({
      'keeper-task': [
        { code: 'unreachable_trader_unlock', reference: TASK_ID_REGISTRY.GETTING_ACQUAINTED },
      ],
    });
    expect(audit([task, { id: 'alt', finishRewards: { traderUnlock: trader } }])).toEqual({});
    expect(audit([task, { id: TASK_ID_REGISTRY.GETTING_ACQUAINTED }])).toEqual({});
  });
});
