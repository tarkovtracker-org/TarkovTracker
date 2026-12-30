// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { useStorylineRouteFocus } from '@/features/storyline/useStorylineRouteFocus';
const router = await vi.hoisted(async () => {
  const { reactive } = await import('vue');
  return {
    route: reactive({ path: '/storyline', hash: '', query: {} as Record<string, string> }),
    replace: vi.fn(),
  };
});
mockNuxtImport('useRoute', () => () => router.route);
mockNuxtImport('useRouter', () => () => ({ replace: router.replace }));
const addObjective = (chapter: string, objective: string) => {
  const row = document.createElement('label');
  const input = document.createElement('input');
  input.id = `storyline-objective-${chapter}-${objective}`;
  row.append(input);
  row.scrollIntoView = vi.fn();
  document.body.append(row);
  onTestFinished(() => row.remove());
  return row;
};
const mountFocus = () =>
  mount(
    defineComponent({
      setup: () => {
        useStorylineRouteFocus(ref(1));
        return () => null;
      },
    })
  );
describe('useStorylineRouteFocus', () => {
  beforeEach(() => {
    router.replace.mockClear();
  });
  it('only focuses the latest deep link when the route changes before the next tick', async () => {
    const first = addObjective('tour', 'talk');
    const second = addObjective('tour', 'visit');
    router.route.query = { chapter: 'tour', objective: 'talk' };
    const wrapper = mountFocus();
    onTestFinished(() => wrapper.unmount());
    router.route.query = { chapter: 'tour', objective: 'visit', tab: 'main' };
    await nextTick();
    expect(first.scrollIntoView).not.toHaveBeenCalled();
    expect(first.classList.contains('ring-2')).toBe(false);
    expect(second.scrollIntoView).toHaveBeenCalledTimes(1);
    expect(second.classList.contains('ring-2')).toBe(true);
    expect(router.replace).toHaveBeenCalledExactlyOnceWith({
      hash: '',
      path: '/storyline',
      query: { tab: 'main' },
    });
  });
  it('never focuses the superseded chapter', async () => {
    const stale = addObjective('other', 'unused');
    stale.id = 'storyline-chapter-other';
    const latest = addObjective('tour', 'visit');
    router.route.query = { chapter: 'other' };
    const wrapper = mountFocus();
    onTestFinished(() => wrapper.unmount());
    router.route.query = { chapter: 'tour', objective: 'visit' };
    await nextTick();
    await nextTick();
    expect(stale.scrollIntoView).not.toHaveBeenCalled();
    expect(latest.scrollIntoView).toHaveBeenCalledTimes(1);
  });
  it('cancels pending focus on unmount even if the target remains in the document', async () => {
    const row = addObjective('tour', 'talk');
    router.route.query = { chapter: 'tour', objective: 'talk' };
    const wrapper = mountFocus();
    const addListener = vi.spyOn(window, 'addEventListener');
    onTestFinished(() => {
      addListener.mockRestore();
    });
    wrapper.unmount();
    await nextTick();
    expect(row.scrollIntoView).not.toHaveBeenCalled();
    expect(row.classList.contains('ring-2')).toBe(false);
    expect(addListener).not.toHaveBeenCalledWith('pointerdown', expect.any(Function), true);
    expect(addListener).not.toHaveBeenCalledWith('keydown', expect.any(Function), true);
    expect(router.replace).not.toHaveBeenCalled();
  });
  it('clears the highlight and dismissal listeners when chapter data resets', async () => {
    router.route.query = { chapter: 'tour', objective: 'talk' };
    const chapterCount = ref(1);
    const originalScrollIntoView = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = vi.fn();
    const removeListener = vi.spyOn(window, 'removeEventListener');
    onTestFinished(() => {
      Element.prototype.scrollIntoView = originalScrollIntoView;
      removeListener.mockRestore();
      wrapper.unmount();
    });
    const wrapper = mount(
      defineComponent({
        setup: () => {
          useStorylineRouteFocus(chapterCount);
          return () =>
            h('label', { 'data-testid': 'row' }, [
              h('input', { id: 'storyline-objective-tour-talk' }),
            ]);
        },
      }),
      { attachTo: document.body }
    );
    await vi.waitFor(() => expect(router.replace).toHaveBeenCalled());
    const row = wrapper.get('[data-testid="row"]');
    expect(row.classes()).toContain('ring-2');
    removeListener.mockClear();
    chapterCount.value = 0;
    await nextTick();
    expect(row.classes()).not.toContain('ring-2');
    expect(removeListener.mock.calls.map(([event]) => event)).toEqual(['pointerdown', 'keydown']);
  });
});
