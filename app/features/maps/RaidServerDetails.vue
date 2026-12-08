<template>
  <details
    v-if="canRead"
    class="border-surface-700 mb-3 rounded-lg border px-3 py-2 text-sm"
    data-clarity-mask="true"
    data-testid="raid-server-details"
    @toggle="toggleDetails"
  >
    <summary class="text-surface-100 cursor-pointer font-medium">
      {{ t('maps.raid_server.title') }}
    </summary>
    <div class="mt-2 space-y-2">
      <p class="text-surface-400 text-xs">{{ t('maps.raid_server.privacy') }}</p>
      <UButton size="xs" color="neutral" variant="soft" @click="toggleEnabled">
        {{
          t(liveSync.serverDetailsEnabled ? 'maps.raid_server.disable' : 'maps.raid_server.enable')
        }}
      </UButton>
      <p class="text-surface-100" role="status">
        {{ liveSync.serverDetailsEnabled ? statusLabel : '' }}
      </p>
      <div v-if="endpoint" class="flex flex-wrap items-center gap-2">
        <UButton size="xs" color="neutral" variant="soft" @click="revealed = !revealed">
          {{ t(revealed ? 'maps.raid_server.hide_ip' : 'maps.raid_server.reveal_ip') }}
        </UButton>
        <UButton size="xs" color="neutral" variant="soft" @click="copyEndpoint">
          {{ t('maps.raid_server.copy_endpoint') }}
        </UButton>
        <code class="text-surface-200">{{ revealed ? formattedEndpoint : '' }}</code>
        <span class="text-surface-400 text-xs" role="status">{{ statusAnnouncement }}</span>
      </div>
      <a
        href="https://db-ip.com/"
        target="_blank"
        rel="noopener noreferrer"
        class="text-surface-400 inline-block text-xs underline"
      >
        {{ t('maps.raid_server.attribution') }}
      </a>
    </div>
  </details>
</template>
<script setup lang="ts">
  import { useEventListener } from '@vueuse/core';
  import { useRaidServerEndpoint } from '@/composables/useRaidServerEndpoint';
  import { useEftLogLiveSyncStore } from '@/stores/useEftLogLiveSyncStore';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { parseRaidIpv4 } from '@/utils/eftRaidServerEvidence';
  import { loadRaidServerRegionIndex } from '@/utils/eftRaidServerRegion';
  import { TASK_ROUTE_PATHS } from '@/utils/taskRouteView';
  const route = useRoute();
  const liveSync = useEftLogLiveSyncStore();
  const serverEndpoint = useRaidServerEndpoint();
  const preferences = usePreferencesStore();
  const { t, locale } = useI18n({ useScope: 'global' });
  const expanded = ref(false);
  const revealed = ref(false);
  const enabledAt = ref(0);
  const copyStatus = ref('');
  const isMapsRoute = computed(() => route.path.replace(/\/+$/, '') === TASK_ROUTE_PATHS.maps);
  const canRead = computed(
    () =>
      isMapsRoute.value &&
      liveSync.liveSyncEnabled &&
      liveSync.isLeaderTab &&
      !preferences.getStreamerMode
  );
  const endpoint = computed(() => (canRead.value && expanded.value ? serverEndpoint.value : null));
  const area = shallowRef<Awaited<
    ReturnType<Awaited<ReturnType<typeof loadRaidServerRegionIndex>>>
  > | null>(null);
  const waiting = ref(false);
  const formattedEndpoint = computed(() =>
    endpoint.value ? [endpoint.value.ip, endpoint.value.port].join(':') : ''
  );
  const statusAnnouncement = computed(() => (copyStatus.value ? t(copyStatus.value) : ''));
  function toggleEnabled() {
    if (liveSync.serverDetailsEnabled) closeDetails();
    else {
      enabledAt.value = Date.now();
      liveSync.setServerDetailsEnabled(true);
    }
  }
  function closeDetails() {
    revealed.value = false;
    copyStatus.value = '';
    liveSync.setServerDetailsEnabled(false);
  }
  function toggleDetails(event: Event) {
    expanded.value = (event.currentTarget as HTMLDetailsElement).open;
    if (!expanded.value) closeDetails();
  }
  function resetRevealWhenHidden() {
    if (!document.hidden) return;
    revealed.value = false;
    copyStatus.value = '';
  }
  useEventListener(
    import.meta.client ? document : undefined,
    'visibilitychange',
    resetRevealWhenHidden
  );
  useEventListener('pagehide', closeDetails);
  onBeforeUnmount(closeDetails);
  watch(
    canRead,
    (allowed) => {
      if (!allowed) {
        expanded.value = false;
        closeDetails();
      }
    },
    { flush: 'sync' }
  );
  async function findArea(ip: string) {
    const key = parseRaidIpv4(ip);
    if (key === null) return null;
    try {
      const lookup = await loadRaidServerRegionIndex();
      return lookup(key);
    } catch {
      return null;
    }
  }
  watch(
    endpoint,
    async (next, _last, onCleanup) => {
      revealed.value = false;
      copyStatus.value = '';
      area.value = null;
      waiting.value = next !== null;
      if (!next) return;
      let active = true;
      onCleanup(() => {
        active = false;
      });
      const result = await findArea(next.ip);
      if (!active) return;
      waiting.value = false;
      area.value = result;
    },
    { flush: 'sync' }
  );
  function describeArea() {
    const region = area.value;
    if (!region) return t('maps.raid_server.unknown');
    const place = region.usRegion
      ? t(`maps.raid_server.us_${region.usRegion}`)
      : new Intl.DisplayNames(locale.value, { type: 'region' }).of(region.country);
    return t('maps.raid_server.estimated', { place: place ?? region.country });
  }
  const statusLabel = computed(() => {
    if (liveSync.currentRaid?.raidId.startsWith('local:')) return t('maps.raid_server.local');
    if (!liveSync.currentRaid || liveSync.currentRaid.startedAt < enabledAt.value) {
      return t('maps.raid_server.awaiting');
    }
    if (waiting.value) return t('maps.raid_server.looking_up');
    return describeArea();
  });
  async function copyEndpoint() {
    const current = endpoint.value;
    if (!current) return;
    try {
      await navigator.clipboard.writeText(formattedEndpoint.value);
      if (current === endpoint.value) copyStatus.value = 'maps.raid_server.copied';
    } catch {
      if (current === endpoint.value) copyStatus.value = 'maps.raid_server.copy_failed';
    }
  }
</script>
