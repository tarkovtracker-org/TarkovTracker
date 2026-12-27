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
const mountClock = (clockEntries: TaskMapClockEntry[] = entries) =>
  mount(TaskMapRaidClock, {
    props: { entries: clockEntries, separatorClass: 'clock-separator' },
    attrs: { class: 'clock-root', 'data-testid': 'clock' },
    global: {
      stubs: {
        UPopover: {
          props: ['open'],
          emits: ['update:open'],
          template:
            '<div><slot /><div v-if="open" data-popover><slot name="content" /></div></div>',
        },
        UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
      },
    },
  });
const cultistEntries = (cultistScope: TaskMapClockEntry['cultistScope']): TaskMapClockEntry[] => [
  { icon: 'i-day', period: 'day', label: 'Day', value: '11:00:00', cultist: false, cultistScope },
  {
    icon: 'i-night',
    period: 'night',
    label: 'Night',
    value: '23:00:00',
    cultist: true,
    cultistScope,
  },
];
const hoverClock = async (wrapper: ReturnType<typeof mountClock>, pointerType = 'mouse') => {
  wrapper
    .get('button')
    .element.dispatchEvent(Object.assign(new MouseEvent('pointerenter'), { pointerType }));
  await nextTick();
};
describe('TaskMapRaidClock', () => {
  it('keeps the ticking times outside the button that opens the details', () => {
    const clock = mountClock().get('[data-testid="clock"]');
    expect(clock.classes()).toContain('clock-root');
    const button = clock.get('button');
    expect(button.attributes('aria-label')).toBe('page.tasks.map.raid_time_tooltip');
    expect(button.text()).toBe('');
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
    const wrapper = mountClock(cultistEntries('standard'));
    const markers = wrapper.findAll('[data-testid="cultist-marker"]');
    expect(markers.map((marker) => marker.classes('invisible'))).toEqual([true, false]);
    expect(markers[1]!.text()).toBe('page.tasks.map.cultist_hours');
  });
  it('explains only the raid time on hover when the map has no Cultist marker', async () => {
    const wrapper = mountClock();
    expect(wrapper.find('[data-popover]').exists()).toBe(false);
    await hoverClock(wrapper);
    expect(wrapper.get('[data-popover]').text()).toBe('page.tasks.map.raid_time_tooltip');
  });
  it.each([
    ['standard', 'page.tasks.map.cultist_hours_hint'],
    ['ground-zero-21', 'page.tasks.map.cultist_hours_hint_ground_zero'],
  ] as const)('explains the knife on hover for %s maps', async (scope, hint) => {
    const wrapper = mountClock(cultistEntries(scope));
    await hoverClock(wrapper);
    const details = wrapper.get('[data-popover]');
    expect(details.find('[data-icon="i-mdi-knife-military"]').exists()).toBe(true);
    expect(details.findAll('p').map((line) => line.text())).toEqual([
      'page.tasks.map.raid_time_tooltip',
      'page.tasks.map.cultist_hours',
      hint,
    ]);
  });
  it('does not open from a touch pointer passing over, leaving the tap to toggle it', async () => {
    const wrapper = mountClock(cultistEntries('standard'));
    await hoverClock(wrapper, 'touch');
    expect(wrapper.find('[data-popover]').exists()).toBe(false);
  });
  it('states the hours, the missing guarantee and the Ground Zero level in English', () => {
    const messages = JSON.parse(
      readFileSync(resolve(process.cwd(), 'app/locales/en.json'), 'utf8')
    );
    const map = messages.page.tasks.map;
    expect(map.cultist_hours).toContain('22:00–07:00');
    expect(map.cultist_hours_hint).toMatch(/isn't guaranteed/);
    expect(map.cultist_hours_hint_ground_zero).toMatch(/Level 21\+/);
    expect(map.cultist_hours_hint_ground_zero).toMatch(/isn't guaranteed/);
  });
});
