import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import MapControlPanel from '@/features/maps/MapControlPanel.vue';
import { storyLayerKey, type StoryMode } from '@/features/maps/storyLayer';
vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
it('explains planning, locates the shared objective and hides it when off', async () => {
  const mode = ref<StoryMode>('available');
  const marks = computed(() =>
    mode.value === 'planning'
      ? [
          {
            id: 'story:a:b',
            story: { chapter: 'Tour', description: 'Pickup', status: 'uncertain' },
          },
        ]
      : []
  );
  const wrapper = mount(MapControlPanel, {
    props: {
      id: 'panel',
      groups: [],
      categoryColors: [],
      colorMode: 'category',
      tab: 'layers',
      alwaysShowNames: false,
      tooltipDensity: 'default',
      zoneOpacity: 0.5,
      zoomSpeed: 1,
      panSpeed: 1,
    },
    global: {
      provide: { [storyLayerKey]: { mode, marks, total: computed(() => 1) } },
      stubs: {
        UTabs: { template: '<slot name="layers" />' },
        MapLayerList: true,
        UButton: true,
        UIcon: true,
      },
    },
  });
  const select = wrapper.get('[data-testid="story-map-mode"]');
  expect(wrapper.text()).toContain('maps.story.hint');
  await select.setValue('planning');
  expect(wrapper.text()).toContain('maps.story.plan_hint');
  const button = '[data-testid="story-map-locate"]';
  await wrapper.get(button).trigger('click');
  expect(wrapper.emitted('locate-story')).toEqual([['story:a:b']]);
  await select.setValue('off');
  expect(wrapper.find(button).exists()).toBe(false);
  expect(wrapper.text()).not.toContain('maps.story.plan_hint');
  wrapper.unmount();
});
