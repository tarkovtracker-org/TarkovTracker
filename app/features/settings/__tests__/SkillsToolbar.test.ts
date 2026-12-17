import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import SkillsToolbar from '@/features/settings/SkillsToolbar.vue';
const UInput = {
  template:
    '<div><input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /><slot name="trailing" /></div>',
  props: ['modelValue'],
  emits: ['update:modelValue'],
};
const UButton = {
  template: '<button type="button" @click="$emit(\'click\', $event)"><slot /></button>',
  emits: ['click'],
};
const option = (value: string, active: boolean, disabled = false) => ({
  count: active ? 3 : 0,
  disabled,
  label: `label-${value}`,
  toggle: {
    variant: active ? ('soft' as const) : ('ghost' as const),
    color: active ? ('primary' as const) : ('neutral' as const),
    'aria-pressed': active,
  },
  value,
});
const createWrapper = (props: { canResetAll?: boolean; search?: string } = {}) =>
  mount(SkillsToolbar, {
    props: {
      canResetAll: props.canResetAll ?? true,
      filter: 'all',
      filterOptions: [
        option('all', true),
        option('needed', false),
        option('adjusted', false, true),
      ],
      resetAllButtonId: 'reset-all',
      search: props.search ?? '',
      searchInputId: 'search',
    },
    global: {
      mocks: { $t: (key: string) => key },
      stubs: { UButton, UInput },
    },
  });
describe('SkillsToolbar', () => {
  it('renders each filter option with its toggle state and count', () => {
    const buttons = createWrapper().find('[role="group"]').findAll('button');
    expect(buttons.map((button) => button.text())).toEqual([
      'label-all 3',
      'label-needed 0',
      'label-adjusted 0',
    ]);
    expect(buttons[0]!.attributes()).toMatchObject({
      'aria-pressed': 'true',
      color: 'primary',
      variant: 'soft',
    });
    expect(buttons[1]!.attributes()).toMatchObject({
      'aria-pressed': 'false',
      color: 'neutral',
      variant: 'ghost',
    });
    expect(buttons[1]!.attributes('disabled')).toBeUndefined();
    expect(buttons[2]!.attributes('disabled')).toBeDefined();
  });
  it('updates the search and filter models', async () => {
    const wrapper = createWrapper();
    await wrapper.find('input').setValue('vit');
    await wrapper.find('[role="group"]').findAll('button')[1]!.trigger('click');
    expect(wrapper.emitted('update:search')).toEqual([['vit']]);
    expect(wrapper.emitted('update:filter')).toEqual([['needed']]);
  });
  it('offers clearing only while a search is entered', async () => {
    expect(createWrapper().find('[aria-label="common.clear_search"]').exists()).toBe(false);
    const wrapper = createWrapper({ search: 'vit' });
    await wrapper.find('[aria-label="common.clear_search"]').trigger('click');
    expect(wrapper.emitted('update:search')).toEqual([['']]);
  });
  it('shows the reset-all action only when skills are adjusted', async () => {
    expect(createWrapper({ canResetAll: false }).find('#reset-all').exists()).toBe(false);
    const wrapper = createWrapper();
    await wrapper.find('#reset-all').trigger('click');
    expect(wrapper.emitted('reset-all')).toEqual([[]]);
  });
});
