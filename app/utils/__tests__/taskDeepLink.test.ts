import { describe, expect, it } from 'vitest';
import { classifyTaskLinkTraits, keepsTaskView } from '@/utils/taskDeepLink';
import type { Task } from '@/types/tarkov';
const task = (overrides: Partial<Task> = {}): Task => ({ id: 'task', name: 'Task', ...overrides });
describe('taskDeepLink helpers', () => {
  it('classifies a plain task as non-special', () => {
    expect(classifyTaskLinkTraits(task(), undefined, true)).toEqual({
      isKappaRequired: false,
      isLightkeeperTask: false,
      isNonSpecial: true,
      canEvaluateRequiredKeys: true,
      hasRequiredKeys: false,
    });
  });
  it('treats Kappa and Lightkeeper requirements as special', () => {
    const traits = classifyTaskLinkTraits(
      task({ kappaRequired: true, lightkeeperRequired: true }),
      undefined,
      false
    );
    expect(traits).toMatchObject({
      isKappaRequired: true,
      isLightkeeperTask: true,
      isNonSpecial: false,
    });
  });
  it('matches the Lightkeeper trader by id when known, else by name', () => {
    const byName = task({ trader: { id: 'trader-lk', name: 'LightKeeper' } } as Partial<Task>);
    expect(classifyTaskLinkTraits(byName, undefined, false).isLightkeeperTask).toBe(true);
    expect(classifyTaskLinkTraits(byName, 'other-id', false).isLightkeeperTask).toBe(false);
    expect(classifyTaskLinkTraits(byName, 'trader-lk', false).isLightkeeperTask).toBe(true);
  });
  it('only reports required keys once objectives hydrate', () => {
    const keyed = task({ requiredKeys: [{}] } as unknown as Partial<Task>);
    expect(classifyTaskLinkTraits(keyed, undefined, false)).toMatchObject({
      canEvaluateRequiredKeys: false,
      hasRequiredKeys: false,
    });
    expect(classifyTaskLinkTraits(keyed, undefined, true)).toMatchObject({
      canEvaluateRequiredKeys: true,
      hasRequiredKeys: true,
    });
  });
  it('keeps the task view for map-focus and objective links', () => {
    expect(keepsTaskView(false, undefined)).toBe(false);
    expect(keepsTaskView(false, '')).toBe(false);
    expect(keepsTaskView(true, undefined)).toBe(true);
    expect(keepsTaskView(false, 'objective-1')).toBe(true);
  });
});
