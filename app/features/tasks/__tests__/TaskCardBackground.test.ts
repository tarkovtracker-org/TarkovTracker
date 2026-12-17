import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import TaskCardBackground from '@/features/tasks/TaskCardBackground.vue';
const mountBackground = (
  state: Partial<Record<'isComplete' | 'isFailed' | 'isLocked' | 'isInvalid', boolean>>
) =>
  mount(TaskCardBackground, {
    props: { isComplete: false, isFailed: false, isLocked: false, isInvalid: false, ...state },
    global: { stubs: { UIcon: { props: ['name'], template: '<i :data-name="name" />' } } },
  });
describe('TaskCardBackground', () => {
  it('renders no state mark for an available task', () => {
    const wrapper = mountBackground({});
    expect(wrapper.find('i').exists()).toBe(false);
    expect(wrapper.find('div').exists()).toBe(false);
  });
  it.each([
    [{ isFailed: true, isComplete: true }, 'i-mdi-close-octagon', ['text-error-400', 'opacity-15']],
    [{ isComplete: true }, 'i-mdi-check', ['text-completed-400', 'opacity-[0.12]']],
    [{ isInvalid: true, isLocked: true }, 'i-mdi-cancel', ['text-surface-400', 'opacity-20']],
    [{ isLocked: true }, 'i-mdi-lock', ['text-locked-500', 'opacity-20']],
  ])('marks %o with its icon and tone', (state, icon, tone) => {
    const wrapper = mountBackground(state);
    const mark = wrapper.get('i');
    expect(mark.attributes('data-name')).toBe(icon);
    const classes = Array.from(mark.element.parentElement?.classList ?? []);
    expect(classes.slice(-2)).toEqual(tone);
  });
  it('tints only a successfully completed card', () => {
    expect(mountBackground({ isComplete: true }).findAll('div')).toHaveLength(2);
    expect(mountBackground({ isComplete: true, isFailed: true }).findAll('div')).toHaveLength(1);
  });
});
