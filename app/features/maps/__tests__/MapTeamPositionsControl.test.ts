import { mount } from '@vue/test-utils';
import { describe, expect, it, vi } from 'vitest';
import { computed, nextTick, ref, shallowRef } from 'vue';
import MapTeamPositionsControl from '@/features/maps/MapTeamPositionsControl.vue';
import { teamPositionColor } from '@/features/maps/utils/teamMapPosition';
import type {
  TeamMapMember,
  TeamMapPositionsSession,
} from '@/features/maps/composables/useAppTeamMapPositions';
import type { TeamMapChannelState } from '@/features/maps/utils/teamMapChannel';
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: ref('en-US'),
    t: (key: string) => key.replace('maps.team_positions.', ''),
  }),
}));
vi.mock('@/stores/useMetadata', () => ({
  useMetadataStore: () => ({ maps: [{ id: 'customs', name: 'Customs' }] }),
}));
vi.mock('@/stores/useProgress', () => ({
  useProgressStore: () => ({ getDisplayName: (id: string) => `PVP-PMC-${id}` }),
}));
const stubs = {
  UPopover: {
    emits: ['update:open'],
    template:
      '<div><button data-testid="open" @click="$emit(\'update:open\', true)" /><slot /><slot name="content" /></div>',
  },
  UButton: { props: ['to'], template: '<a :href="to"><slot /></a>' },
  UIcon: true,
  USwitch: {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<button data-testid="share" :aria-pressed="modelValue" @click="$emit(\'update:modelValue\', !modelValue)" />',
  },
};
const member = (id: string, changes: Partial<TeamMapMember> = {}): TeamMapMember => ({
  id,
  name: id,
  color: teamPositionColor(['ana', 'ben', 'cy'], id),
  placement: 'right',
  point: null,
  ageMs: 0,
  stale: false,
  ...changes,
});
function setup(initial: TeamMapMember[] = [member('ben'), member('cy')]) {
  const state = ref<TeamMapChannelState>('connected');
  const sharing = ref(false);
  const paused = ref(false);
  const supported = ref(true);
  const status = ref<'idle' | 'connecting' | 'watching' | 'error'>('watching');
  const members = shallowRef(initial);
  const recheck = vi.fn();
  const session = {
    state,
    members,
    ownColor: computed(() => teamPositionColor(['ana', 'ben', 'cy'], 'ana')),
    paused,
    sharing,
    ready: ref(true),
    setSharing: (enabled: boolean) => {
      sharing.value = enabled;
    },
    recheck,
    watchFromMap: () => () => {},
  } as unknown as TeamMapPositionsSession;
  const wrapper = mount(MapTeamPositionsControl, {
    props: { session, raidPosition: { supported: computed(() => supported.value), status } },
    global: { stubs },
  });
  const has = (id: string) => wrapper.find(`[data-testid="${id}"]`).exists();
  const click = (id: string) => wrapper.get(`[data-testid="${id}"]`).trigger('click');
  return { click, has, members, paused, recheck, sharing, state, status, supported, wrapper };
}
describe('team positions control', () => {
  it('stays out of the toolbar for a player without teammates', () => {
    expect(setup([]).has('map-team-positions-toggle')).toBe(false);
  });
  it('shares only after the player turns it on and shows the color teammates see', async () => {
    const { click, has, sharing } = setup();
    expect(sharing.value).toBe(false);
    expect(has('map-team-positions-own-color')).toBe(false);
    await click('share');
    expect(sharing.value).toBe(true);
    expect(has('map-team-positions-own-color')).toBe(true);
  });
  it('explains the supporter requirement in place of the team list and checks again on opening', async () => {
    const { click, has, recheck, state, wrapper } = setup();
    state.value = 'locked';
    await nextTick();
    expect(has('map-team-positions-locked')).toBe(true);
    expect(has('map-team-positions-list')).toBe(false);
    expect(has('share')).toBe(false);
    expect(wrapper.get('a').attributes('href')).toBe('/supporter');
    await click('open');
    expect(recheck).toHaveBeenCalledOnce();
  });
  it('lets a player turn sharing off after the team lost its supporter', async () => {
    const { click, sharing, state } = setup();
    sharing.value = true;
    state.value = 'locked';
    await nextTick();
    await click('share');
    expect(sharing.value).toBe(false);
  });
  it('lets a browser without folder access follow the team but not share', async () => {
    const { has, supported, wrapper } = setup();
    supported.value = false;
    await nextTick();
    expect(has('share')).toBe(false);
    expect(has('map-team-positions-list')).toBe(true);
    expect(wrapper.get('[role="status"]').text()).toBe('view_only');
  });
  it('asks for the screenshots folder and reports a lost connection', async () => {
    const { sharing, state, status, wrapper } = setup();
    status.value = 'idle';
    sharing.value = true;
    await nextTick();
    expect(wrapper.get('[role="status"]').text()).toBe('connect_folder');
    state.value = 'error';
    await nextTick();
    expect(wrapper.get('[role="status"]').text()).toBe('connection_error');
  });
  it('says that a new teammate paused sharing', async () => {
    const { paused, wrapper } = setup();
    paused.value = true;
    await nextTick();
    expect(wrapper.get('[role="status"]').text()).toBe('paused');
  });
  it('lists where each teammate was last seen', () => {
    const point = { mapId: 'customs', x: 1, y: 2, z: 3, heading: 0, capturedAt: 1 };
    const { wrapper } = setup([member('ben', { point, ageMs: 180_000 }), member('cy')]);
    const [ben, cy] = wrapper.findAll('[data-testid="map-team-positions-list"] li');
    expect(ben!.text()).toContain('Customs');
    expect(ben!.text()).toContain('3');
    expect(cy!.text()).toContain('no_position');
  });
  it('names a teammate without a chosen name as the team page does', () => {
    const { wrapper } = setup([member('ben'), member('cy', { name: null })]);
    const [ben, cy] = wrapper.findAll('[data-testid="map-team-positions-list"] li');
    expect(ben!.text()).not.toContain('PVP-PMC-');
    expect(cy!.text()).toContain('PVP-PMC-cy');
  });
});
