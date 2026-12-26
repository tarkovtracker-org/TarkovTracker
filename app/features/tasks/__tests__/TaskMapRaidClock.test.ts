import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import TaskMapRaidClock from '@/features/tasks/TaskMapRaidClock.vue';
import type { TaskMapClockEntry } from '@/features/tasks/taskMapView';
vi.mock('vue-i18n', async (importOriginal) => ({
  ...(await importOriginal<typeof import('vue-i18n')>()),
  useI18n: () => ({
    t: (key: string) => key,
  }),
}));
const entries: TaskMapClockEntry[] = [
  { icon: 'i-dusk', period: 'dusk', label: 'Dusk', value: '19:00:00' },
  { icon: 'i-clock', period: 'unknown', label: 'Time', value: '--:--' },
];
const mountClock = () =>
  mount(TaskMapRaidClock, {
    props: { entries, separatorClass: 'clock-separator' },
    attrs: { class: 'clock-root', 'data-testid': 'clock' },
    global: {
      stubs: {
        AppTooltip: { props: ['text'], template: '<div :data-tooltip="text"><slot /></div>' },
        UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
      },
    },
  });
describe('TaskMapRaidClock', () => {
  it('forwards attributes to the clock badge inside the tooltip', () => {
    const wrapper = mountClock();
    const tooltip = wrapper.get('[data-tooltip]');
    expect(tooltip.attributes('data-tooltip')).toBe('page.tasks.map.raid_time_tooltip');
    expect(tooltip.attributes('class')).toBeUndefined();
    const clock = wrapper.get('[data-testid="clock"]');
    expect(clock.element.parentElement).toBe(tooltip.element);
    expect(clock.classes()).toContain('clock-root');
  });
  it('renders each labelled reading with a separator between readings', () => {
    const wrapper = mountClock();
    expect(wrapper.findAll('.clock-separator')).toHaveLength(1);
    expect(wrapper.text()).toContain('Dusk');
    expect(wrapper.text()).toContain('19:00:00');
    expect(wrapper.findAll('[data-icon]').map((icon) => icon.attributes('data-icon'))).toEqual([
      'i-dusk',
      'i-clock',
    ]);
  });
  it('styles readings by period and falls back to the neutral style', () => {
    const wrapper = mountClock();
    const [dusk, unknown] = wrapper.findAll('[data-icon]');
    expect(dusk!.classes()).toEqual(['h-3.5', 'w-3.5', 'shrink-0', 'text-warning-300/70']);
    expect(dusk!.element.nextElementSibling?.className).toBe(
      'tracking-wide uppercase text-warning-300/60 light:text-warning-900'
    );
    expect(unknown!.classes()).toContain('text-surface-300/80');
    expect(unknown!.element.nextElementSibling?.nextElementSibling?.className).toBe(
      'tabular-nums text-surface-200/85'
    );
  });
  it('omits Cultist markers when entries carry no Cultist flag', () => {
    const wrapper = mountClock();
    expect(wrapper.findAll('[data-testid="cultist-marker"]')).toHaveLength(0);
  });
  it('reserves Cultist marker space on eligible maps and activates only Cultist-window slots', () => {
    const wrapper = mount(TaskMapRaidClock, {
      props: {
        entries: [
          {
            icon: 'i-day',
            period: 'day',
            label: 'Day',
            value: '11:00:00',
            cultist: false,
            cultistScope: 'standard',
          },
          {
            icon: 'i-night',
            period: 'night',
            label: 'Night',
            value: '23:00:00',
            cultist: true,
            cultistScope: 'standard',
          },
        ],
        separatorClass: 'clock-separator',
      },
      global: {
        stubs: {
          AppTooltip: { props: ['text'], template: '<div :data-tooltip="text"><slot /></div>' },
          UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
        },
      },
    });
    expect(wrapper.get('[data-tooltip]').attributes('data-tooltip')).toBe(
      'page.tasks.map.raid_time_cultist_tooltip'
    );
    const markers = wrapper.findAll('[data-testid="cultist-marker"]');
    expect(markers.map((marker) => marker.classes('invisible'))).toEqual([true, false]);
    expect(markers.map((marker) => marker.attributes('title'))).toEqual([
      'page.tasks.map.cultist_window',
      'page.tasks.map.cultist_window',
    ]);
  });
  it('labels combined Ground Zero Cultist markers and tooltips as Level 21+ only', () => {
    const wrapper = mount(TaskMapRaidClock, {
      props: {
        entries: [
          {
            icon: 'i-night',
            period: 'night',
            label: 'Night',
            value: '23:00:00',
            cultist: true,
            cultistScope: 'ground-zero-21',
          },
        ],
        separatorClass: 'clock-separator',
      },
      global: {
        stubs: {
          AppTooltip: { props: ['text'], template: '<div :data-tooltip="text"><slot /></div>' },
          UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
        },
      },
    });
    expect(wrapper.get('[data-tooltip]').attributes('data-tooltip')).toBe(
      'page.tasks.map.raid_time_cultist_ground_zero_tooltip'
    );
    const marker = wrapper.get('[data-testid="cultist-marker"]');
    expect(marker.attributes('title')).toBe('page.tasks.map.cultist_window_ground_zero');
    expect(marker.text()).toContain('page.tasks.map.cultist_window_ground_zero');
  });
  it('states not a guaranteed spawn in English Cultist copy and Level 21+ on Ground Zero', () => {
    const enMessages = JSON.parse(
      readFileSync(resolve(process.cwd(), 'app/locales/en.json'), 'utf8')
    );
    const mapCopy = enMessages.page.tasks.map;
    expect(mapCopy.cultist_window).toMatch(/not a guaranteed spawn/i);
    expect(mapCopy.raid_time_cultist_tooltip).toMatch(/not a guaranteed spawn/i);
    expect(mapCopy.cultist_window_ground_zero).toMatch(/level 21\+ only/i);
    expect(mapCopy.cultist_window_ground_zero).toMatch(/not a guaranteed spawn/i);
    expect(mapCopy.raid_time_cultist_ground_zero_tooltip).toMatch(/level 21\+ only/i);
    expect(mapCopy.raid_time_cultist_ground_zero_tooltip).toMatch(/not a guaranteed spawn/i);
    expect(enMessages.app_bar.raid_clock_tooltip).toMatch(/not a guaranteed spawn/i);
    expect(enMessages.app_bar.raid_clock_tooltip).toMatch(/ground zero level 21\+ only/i);
  });
});
