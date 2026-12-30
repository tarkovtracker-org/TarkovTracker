import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import MapStoryLayerControls from '@/features/maps/MapStoryLayerControls.vue';
import { storyLayerKey, type StoryMark } from '@/features/maps/storyLayer';
vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
const mark = (id: string, status: string) =>
  ({ id, story: { chapter: 'Tour', description: `Step ${id}`, status } }) as StoryMark;
const setup = (marks: StoryMark[], total = marks.length, selectedId: string | null = null) => {
  const enabled = ref(false);
  const wrapper = mount(MapStoryLayerControls, {
    props: { selectedId },
    global: {
      provide: {
        [storyLayerKey as symbol]: {
          enabled,
          marks: computed(() => marks),
          total: computed(() => total),
        },
      },
    },
  });
  return { enabled, wrapper };
};
const TOGGLE = '[data-testid="story-map-toggle"]';
const STEP = '[data-testid="story-map-locate"]';
describe('storyline steps in the Layers panel', () => {
  it('lists steps only while the layer is on', async () => {
    const { enabled, wrapper } = setup([mark('a', 'available')]);
    expect(wrapper.find(STEP).exists()).toBe(false);
    await wrapper.get(TOGGLE).trigger('click');
    expect(enabled.value).toBe(true);
    expect(wrapper.get(TOGGLE).attributes('aria-checked')).toBe('true');
    await wrapper.get(STEP).trigger('click');
    expect(wrapper.emitted('locate')).toEqual([['a']]);
    await wrapper.get(TOGGLE).trigger('click');
    expect(wrapper.find(STEP).exists()).toBe(false);
  });
  it('explains only the icons in use and keeps an unknown status unknown', async () => {
    const { wrapper } = setup([mark('a', 'uncertain'), mark('b', 'uncertain')]);
    await wrapper.get(TOGGLE).trigger('click');
    const legend = wrapper.get('[aria-label="maps.story.legend_label"]');
    expect(legend.findAll('li').map((item) => item.text())).toEqual([
      '?page.tasks.storyline.uncertain',
    ]);
    expect(wrapper.findAll(STEP)[0]!.text()).toContain('page.tasks.storyline.uncertain');
  });
  it('marks the selected step', async () => {
    const { wrapper } = setup([mark('a', 'available'), mark('b', 'locked')], 2, 'b');
    await wrapper.get(TOGGLE).trigger('click');
    const pressed = wrapper.findAll(STEP).map((step) => step.attributes('aria-pressed'));
    expect(pressed).toEqual(['false', 'true']);
  });
  it('says when the task status filter hides every step, and hides itself with no steps', async () => {
    const filtered = setup([], 3).wrapper;
    await filtered.get(TOGGLE).trigger('click');
    expect(filtered.get('[role="status"]').text()).toBe('maps.story.none_for_status');
    expect(setup([], 0).wrapper.find(TOGGLE).exists()).toBe(false);
  });
});
