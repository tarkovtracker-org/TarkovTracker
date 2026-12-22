<template>
  <ProfileBadgeIcon v-if="holiday || founderHoliday" :label="holidayTitle">
    <img src="/img/christmas-2026.webp" width="48" height="48" alt="" />
  </ProfileBadgeIcon>
  <ProfileBadgeIcon v-if="badge" :key="badge" :label="label">
    <span
      aria-hidden="true"
      class="relative grid size-11 place-items-center"
      :class="current ? 'text-emerald-300' : 'text-supporter-300 light:text-supporter-500'"
    >
      <svg viewBox="0 0 44 44" class="absolute inset-0 size-full">
        <path
          d="M22 2 40 8v16q0 9-18 18Q4 33 4 24V8Z"
          class="fill-zinc-900"
          stroke="currentColor"
          stroke-width="2"
        />
        <path d="M22 6 36 11v13q0 7-14 14Q8 31 8 24V11Z" fill="currentColor" opacity=".12" />
      </svg>
      <UIcon
        :name="current ? 'i-lucide-crown' : 'i-lucide-heart-handshake'"
        class="relative mb-1 size-6"
      />
    </span>
  </ProfileBadgeIcon>
</template>
<script setup lang="ts">
  import ProfileBadgeIcon from '@/features/profile/ProfileBadgeIcon.vue';
  import type { ProfileSupporterBadge } from '@/utils/profile';
  const { badge, holiday, founderHoliday } = defineProps<{
    holiday?: boolean;
    founderHoliday?: boolean;
    badge: ProfileSupporterBadge | null;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const holidayTitle = computed(() =>
    founderHoliday
      ? t('page.profile.badge_christmas_founder_2026', 'Christmas 2026 · Founder')
      : t('page.profile.badge_christmas_2026', 'Christmas 2026 Supporter')
  );
  const current = computed(() => badge === 'active_subscriber');
  const label = computed(() =>
    current.value
      ? t('page.profile.badge_active_subscriber', 'Active Subscriber')
      : t('page.profile.badge_supporter', 'Supporter')
  );
</script>
