import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, reactive, ref } from 'vue';
import RaidServerDetails from '@/features/maps/RaidServerDetails.vue';
import type { EftRaidServerDetails } from '@/utils/eftRaidServerEvidence';
const { loadRegion, route, flags } = vi.hoisted(() => ({
  loadRegion: vi.fn(),
  route: { path: '/tasks/maps' },
  flags: { streamer: false },
}));
const preferences = reactive(flags);
const activeRoute = reactive(route);
const server = ref<EftRaidServerDetails | null>(null);
const endpoint = { ip: '198.51.100.42', port: 31337, recent: false };
const liveSync = reactive({
  liveSyncEnabled: true,
  isLeaderTab: true,
  currentRaid: null as { raidId: string; startedAt: number } | null,
});
vi.mock('@/stores/useEftLogLiveSyncStore', () => ({ useEftLogLiveSyncStore: () => liveSync }));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => reactive({ getStreamerMode: computed(() => preferences.streamer) }),
}));
vi.mock('@/features/maps/utils/eftRaidServerRegion', () => ({
  loadRaidServerRegionIndex: loadRegion,
}));
vi.mock('@/composables/useRaidServerEndpoint', () => ({ useRaidServerEndpoint: () => server }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: ref('en'),
    t: (key: string, params?: { place?: string }) => params?.place ?? key,
  }),
}));
mockNuxtImport('useRoute', () => () => activeRoute);
beforeEach(() => {
  server.value = null;
  liveSync.currentRaid = null;
  activeRoute.path = '/tasks/maps';
  preferences.streamer = false;
  loadRegion.mockReset().mockResolvedValue(() => ({ country: 'US', usRegion: 'west' }));
});
afterEach(() => vi.unstubAllGlobals());
function setup() {
  return mount(RaidServerDetails, {
    global: { stubs: { UButton: { template: '<button><slot /></button>' } } },
  });
}
describe('private raid server details', () => {
  it('reads a captured raid on demand, without rendering its address until revealed', async () => {
    server.value = endpoint;
    const wrapper = setup();
    const details = wrapper.get('details');
    expect(loadRegion).not.toHaveBeenCalled();
    expect(wrapper.html()).not.toContain(endpoint.ip);
    details.element.open = true;
    await details.trigger('toggle');
    await flushPromises();
    expect(wrapper.text()).not.toContain(endpoint.ip);
    expect(wrapper.text()).toContain('maps.raid_server.current_raid');
    expect(wrapper.get('p[role="status"]').text()).toContain('maps.raid_server.us_west');
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await wrapper.findAll('button')[1]!.trigger('click');
    expect(writeText).toHaveBeenCalledExactlyOnceWith('198.51.100.42:31337');
    expect(wrapper.html()).not.toContain(endpoint.ip);
    await wrapper.findAll('button')[0]!.trigger('click');
    expect(wrapper.text()).toContain('198.51.100.42:31337');
    details.element.open = false;
    await details.trigger('toggle');
    expect(wrapper.html()).not.toContain(endpoint.ip);
    expect(server.value).toEqual(endpoint);
    details.element.open = true;
    await details.trigger('toggle');
    expect(wrapper.html()).not.toContain(endpoint.ip);
    server.value = { ...endpoint, recent: true };
    await flushPromises();
    expect(wrapper.text()).toContain('maps.raid_server.last_raid');
    expect(wrapper.html()).not.toContain(endpoint.ip);
    wrapper.unmount();
  });
  it('has no controls away from Maps or in Streamer Mode', async () => {
    const wrapper = setup();
    activeRoute.path = '/tasks';
    await flushPromises();
    expect(wrapper.find('details').exists()).toBe(false);
    activeRoute.path = '/tasks/maps';
    preferences.streamer = true;
    await flushPromises();
    expect(wrapper.find('details').exists()).toBe(false);
    expect(loadRegion).not.toHaveBeenCalled();
    wrapper.unmount();
  });
});
