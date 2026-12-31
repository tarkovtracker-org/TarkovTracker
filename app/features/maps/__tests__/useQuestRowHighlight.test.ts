import { describe, expect, it, vi } from 'vitest';
import { effectScope, nextTick, ref } from 'vue';
import { useQuestRowHighlight } from '@/features/maps/composables/useQuestRowHighlight';
const setup = () => {
  const ids = ref(['a', 'b']);
  const report = vi.fn();
  const scope = effectScope();
  const highlight = scope.run(() => useQuestRowHighlight(() => ids.value, report))!;
  return { ids, report, scope, ...highlight };
};
describe('useQuestRowHighlight', () => {
  it('returns to the focused row when the pointer leaves another', () => {
    const { report, setFocus, setPointer } = setup();
    setFocus('a');
    setPointer('b');
    setPointer(null);
    setFocus(null);
    expect(report.mock.calls).toEqual([['a'], ['b'], ['a'], [null]]);
  });
  it('ignores quests that cannot be highlighted', () => {
    const { report, setPointer } = setup();
    setPointer('hidden');
    expect(report).not.toHaveBeenCalled();
  });
  it('forgets a quest that is hidden, so it does not light up when it returns', async () => {
    const { ids, report, setPointer } = setup();
    setPointer('a');
    ids.value = ['b'];
    await nextTick();
    ids.value = ['a', 'b'];
    await nextTick();
    expect(report.mock.calls).toEqual([['a'], [null]]);
  });
  it('releases the highlight when the list closes', () => {
    const { report, scope, setFocus } = setup();
    setFocus('a');
    scope.stop();
    expect(report).toHaveBeenLastCalledWith(null);
  });
});
