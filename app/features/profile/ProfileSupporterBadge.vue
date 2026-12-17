<template>
  <span v-if="holiday" class="inline-flex items-center gap-2 text-sm font-semibold text-amber-400">
    <img src="/img/christmas-2026.webp" width="48" height="48" alt="" />
    {{ t('page.profile.badge_christmas_2026') }}
  </span>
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
  import type { ProfileSupporterBadge } from '@/utils/profileSupporterBadge';
  const { badge, holiday } = defineProps<{
    holiday?: boolean;
    badge: ProfileSupporterBadge | null;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const current = computed(() => badge === 'active_subscriber');
  const label = computed(() =>
    current.value
      ? t('page.profile.badge_active_subscriber', 'Active Subscriber')
      : t('page.profile.badge_supporter', 'Supporter')
  );
</script>
