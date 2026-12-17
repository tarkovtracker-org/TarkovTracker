// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { ref } from 'vue';
import ProfileAchievementsTab from '@/features/profile/ProfileAchievementsTab.vue';
mockNuxtImport('useI18n', () => () => ({ locale: ref('en'), t: (key: string) => key }));
vi.mock('@/composables/useWikiLink', () => ({
  useWikiLink: () => ({ toWikiUrl: (url: string) => url }),
}));
const refresh = vi.fn();
const status = ref('success');
const first = {
  id: '6512ea46f7a078264a4376e4',
  name: 'Traveler',
  description: 'Extract everywhere',
  imageLink: 'https://assets.tarkov.dev/achievement-6512ea46f7a078264a4376e4-icon.webp',
  wikiLink: 'https://escapefromtarkov.fandom.com/wiki/Achievements',
  devLink: 'https://tarkov.dev/achievements',
  adjustedPlayersCompletedPercent: 4.32,
};
const second = {
  ...first,
  id: '6512ea46f7a078264a4376e5',
  name: 'Companion',
  description: 'Survive together',
  imageLink: undefined,
  adjustedPlayersCompletedPercent: undefined,
};
const achievements = ref([first, second]);
vi.mock('@/features/profile/useAchievements', () => ({
  useAchievements: () => ({ achievements, status, refresh }),
}));
function render(readOnly = false, inactive = false) {
  return mount(ProfileAchievementsTab, {
    props: {
      mode: 'pvp',
      readOnly,
      inactive,
      progress: { [first.id]: { complete: true, timestamp: 1 } },
    },
    global: {
      stubs: {
        AppTooltip: { props: ['text'], template: '<slot/>' },
        UIcon: true,
        UProgress: true,
        UButton: { template: '<button><slot/></button>' },
        UInput: { template: '<input @input="$emit(\'update:modelValue\',$event.target.value)"/>' },
        UCheckbox: {
          name: 'UCheckbox',
          props: ['modelValue', 'disabled'],
          template:
            '<button :disabled="disabled" @click="$emit(\'update:modelValue\',!modelValue)"/>',
        },
      },
    },
  });
}
it('links the title and alternate icon separately and shows only supplied player rates', () => {
  const wrapper = render();
  const rows = wrapper.findAll('li');
  expect(rows).toHaveLength(2);
  expect(rows[0]!.get('img[width="56"]').attributes('src')).toBe(first.imageLink);
  expect(rows[1]!.find('[name="i-mdi-trophy-outline"]').exists()).toBe(true);
  expect(rows[0]!.get('h3 a').attributes('href')).toBe(first.wikiLink);
  expect(rows[0]!.get('h3 a').text()).toBe(first.name);
  expect(rows[0]!.get('h3 a:last-child').attributes('href')).toBe(first.devLink);
  expect(rows[0]!.get('h3 img').attributes('src')).toContain('tarkovdevlogo');
  expect(rows[0]!.get('[role="img"]').text()).toBe('4.32%');
  expect(rows[1]!.find('[role="img"]').exists()).toBe(false);
  expect(wrapper.get('[aria-live]').text()).toBe('1 / 2');
});
it('combines status and description search without changing the overall total', async () => {
  const wrapper = render();
  const buttons = wrapper.findAll('[aria-pressed]');
  await buttons[1]!.trigger('click');
  expect(wrapper.get('li h3').text()).toBe(second.name);
  await wrapper.get('input').setValue(' EVERYWHERE ');
  expect(wrapper.get('[role="status"]').text()).toContain('achievement_empty');
  await buttons[2]!.trigger('click');
  expect(wrapper.get('li h3').text()).toBe(first.name);
  expect(wrapper.get('[aria-live]').text()).toBe('1 / 2');
  await wrapper.get('li button').trigger('click');
  expect(wrapper.emitted('change')).toEqual([[first.id, false]]);
});
it.each([true, false])(
  'blocks edits and explains only inactive modes (inactive=%s)',
  (inactive) => {
    const wrapper = render(true, inactive);
    expect(wrapper.text().includes('page.profile.achievement_mode')).toBe(inactive);
    const checkbox = wrapper.getComponent({ name: 'UCheckbox' });
    expect(checkbox.props('disabled')).toBe(true);
    checkbox.vm.$emit('update:modelValue', false);
    expect(wrapper.emitted('change')).toBeUndefined();
  }
);
it('distinguishes loading and failure and allows a retry', async () => {
  const saved = achievements.value;
  try {
    status.value = 'pending';
    achievements.value = [];
    const wrapper = render();
    expect(wrapper.get('[role="status"]').text()).toContain('achievement_loading');
    status.value = 'error';
    await wrapper.vm.$nextTick();
    expect(wrapper.get('[role="alert"]').text()).toContain('achievement_error');
    await wrapper.get('button').trigger('click');
    expect(refresh).toHaveBeenCalledOnce();
  } finally {
    status.value = 'success';
    achievements.value = saved;
  }
});
