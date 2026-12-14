import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import TeamVisibilitySwitch from '@/features/team/TeamVisibilitySwitch.vue';
const mountSwitch = (props: { disabled?: boolean; label: string; modelValue: boolean }) => {
  return mount(TeamVisibilitySwitch, { props });
};
describe('TeamVisibilitySwitch', () => {
  it('exposes switch semantics and emits the next value', async () => {
    const wrapper = mountSwitch({ label: 'Show team tasks', modelValue: false });
    const button = wrapper.get('button');
    expect(button.attributes('role')).toBe('switch');
    expect(button.attributes('aria-label')).toBe('Show team tasks');
    expect(button.attributes('aria-checked')).toBe('false');
    expect(button.attributes('data-state')).toBe('unchecked');
    expect(wrapper.get('[aria-hidden=true]').classes()).toContain('bg-switch-off');
    expect(button.attributes('class')).toContain('min-h-11');
    await button.trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([[true]]);
    wrapper.unmount();
  });
  it('renders the checked state and thumb position', () => {
    const wrapper = mountSwitch({ label: 'Show team tasks', modelValue: true });
    const button = wrapper.get('button');
    expect(button.attributes('aria-checked')).toBe('true');
    expect(button.attributes('data-state')).toBe('checked');
    expect(wrapper.get('[aria-hidden=true]').classes()).toContain('bg-switch-on');
    expect(wrapper.find('[aria-hidden="true"]').attributes('data-state')).toBe('checked');
    expect(wrapper.find('[aria-hidden="true"] span').attributes('class')).toContain(
      'translate-x-4.5'
    );
    wrapper.unmount();
  });
  it.each([true, false])('keeps a disabled %s switch neutral and inert', async (modelValue) => {
    const wrapper = mountSwitch({ disabled: true, label: 'Show team tasks', modelValue });
    expect(wrapper.get('[aria-hidden=true]').classes()).toContain('bg-switch-disabled');
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    wrapper.unmount();
  });
});
