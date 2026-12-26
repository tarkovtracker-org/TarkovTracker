import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { computed, ref } from 'vue';
import MapControlPanel from '@/features/maps/MapControlPanel.vue';
import { storyLayerKey } from '@/features/maps/storyLayer';
vi.mock('vue-i18n', async (original) => ({
  ...(await original<typeof import('vue-i18n')>()),
  useI18n: () => ({ t: (key: string) => key }),
}));
it('toggles the layer without adding a status picker and locates the shared objective', async () => {
  const enabled = ref(true);
  const marks = computed(() => [
    { id: 'story:a:b', story: { chapter: 'Tour', description: 'Pickup', status: 'uncertain' } },
  ]);
  const wrapper = mount(MapControlPanel, {
    props: {
      id: 'panel',
      groups: [],
      landmarks: null,
      categoryColors: [],
      colorMode: 'category',
      tab: 'layers',
      alwaysShowNames: false,
      tooltipDensity: 'default',
      zoneOpacity: 0.5,
      zoomSpeed: 1,
      panSpeed: 1,
      inputPreferences: {
        wheelZoom: 'shift',
        wheelFloor: 'ctrl',
        doubleClickZoom: true,
        scrollHint: 'once',
      },
    },
    global: {
      provide: { [storyLayerKey]: { enabled, marks, total: computed(() => 1) } },
      stubs: {
        UTabs: { template: '<slot name="layers" />' },
        MapLayerList: true,
        UButton: true,
        UIcon: true,
      },
    },
  });
  expect(wrapper.find('select').exists()).toBe(false);
  const toggle = wrapper.get('[data-testid="story-map-toggle"]');
  expect(wrapper.text()).toContain('maps.story.hint');
  expect(wrapper.text()).toContain('page.tasks.storyline.uncertain');
  const button = '[data-testid="story-map-locate"]';
  await wrapper.get(button).trigger('click');
  expect(wrapper.emitted('locate-story')).toEqual([['story:a:b']]);
  await toggle.setValue(false);
  expect(enabled.value).toBe(false);
  expect(wrapper.text()).toContain('maps.story.title · 1');
  expect(wrapper.find(button).exists()).toBe(false);
  await toggle.setValue(true);
  expect(wrapper.find(button).exists()).toBe(true);
  wrapper.unmount();
});
