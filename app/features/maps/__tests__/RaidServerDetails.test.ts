import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computed, reactive, ref } from 'vue';
import RaidServerDetails from '@/features/maps/RaidServerDetails.vue';
const { loadRegion, route, flags } = vi.hoisted(() => ({
  loadRegion: vi.fn(),
  route: { path: '/tasks/maps' },
  flags: { streamer: false },
}));
const preferences = reactive(flags);
const activeRoute = reactive(route);
const server = ref<{ ip: string; port: number } | null>(null);
const liveSync = reactive({
  liveSyncEnabled: true,
  isLeaderTab: true,
  serverDetailsEnabled: false,
  currentRaid: null as { raidId: string; startedAt: number } | null,
  setServerDetailsEnabled(enabled: boolean) {
    liveSync.serverDetailsEnabled = enabled;
    if (!enabled) server.value = null;
  },
});
vi.mock('@/stores/useEftLogLiveSyncStore', () => ({ useEftLogLiveSyncStore: () => liveSync }));
vi.mock('@/stores/usePreferences', () => ({
  usePreferencesStore: () => reactive({ getStreamerMode: computed(() => preferences.streamer) }),
}));
vi.mock('@/utils/eftRaidServerRegion', () => ({ loadRaidServerRegionIndex: loadRegion }));
vi.mock('@/composables/useRaidServerEndpoint', () => ({ useRaidServerEndpoint: () => server }));
vi.mock('vue-i18n', () => ({
  useI18n: () => ({
    locale: ref('en'),
    t: (key: string, params?: { place?: string }) => params?.place ?? key,
  }),
}));
mockNuxtImport('useRoute', () => () => activeRoute);
beforeEach(() => {
  liveSync.setServerDetailsEnabled(false);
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
  it('opens opt-in without a lookup and hides exact details unless revealed', async () => {
    const wrapper = setup();
    const details = wrapper.get('details');
    details.element.open = true;
    await details.trigger('toggle');
    expect(loadRegion).not.toHaveBeenCalled();
    await wrapper.get('button').trigger('click');
    expect(liveSync.serverDetailsEnabled).toBe(true);
    expect(loadRegion).not.toHaveBeenCalled();
    liveSync.currentRaid = { raidId: 'ABC123', startedAt: Date.now() };
    server.value = { ip: '198.51.100.42', port: 31337 };
    await flushPromises();
    expect(wrapper.text()).not.toContain('198.51.100.42');
    expect(wrapper.get('p[role="status"]').text()).toContain('maps.raid_server.us_west');
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal('navigator', { clipboard: { writeText } });
    await wrapper.findAll('button')[2]!.trigger('click');
    expect(writeText).toHaveBeenCalledExactlyOnceWith('198.51.100.42:31337');
    expect(wrapper.text()).not.toContain('198.51.100.42');
    await wrapper.findAll('button')[1]!.trigger('click');
    expect(wrapper.text()).toContain('198.51.100.42:31337');
    details.element.open = false;
    await details.trigger('toggle');
    expect(wrapper.text()).not.toContain('198.51.100.42');
    expect(liveSync.serverDetailsEnabled).toBe(false);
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
