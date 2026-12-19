<template>
  <AppTooltip v-if="holiday" v-model:open="open" :text="holidayTitle" disable-closing-trigger>
    <button
      type="button"
      class="shrink-0 cursor-help rounded focus-visible:outline-2 focus-visible:outline-amber-400"
      :aria-label="holidayTitle"
      @click="open = !open"
    >
      <img src="/img/christmas-2026.webp" width="48" height="48" alt="" />
    </button>
  </AppTooltip>
  <UBadge
    v-if="badge"
    :color="current ? 'success' : 'warning'"
    icon="i-lucide-heart-handshake"
    size="sm"
    variant="soft"
  >
    {{ label }}
  </UBadge>
</template>
<script setup lang="ts">
  import type { ProfileSupporterBadge } from '@/utils/profile';
  const { badge, holiday } = defineProps<{
    holiday?: boolean;
    badge: ProfileSupporterBadge | null;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const open = ref(false);
  const holidayTitle = computed(() => t('page.profile.badge_christmas_2026'));
  const current = computed(() => badge === 'active_subscriber');
  const label = computed(() =>
    current.value
      ? t('page.profile.badge_active_subscriber', 'Active Subscriber')
      : t('page.profile.badge_supporter', 'Supporter')
  );
</script>
