<template>
  <div class="flex items-center gap-1">
    <button
      type="button"
      class="focus-visible:ring-primary-400 flex min-h-9 w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none"
      :class="
        shown
          ? 'bg-primary-500/12 ring-primary-500/25 light:text-primary-700 text-white ring-1'
          : 'text-surface-400 hover:bg-state-hover light:hover:text-surface-50 hover:text-white'
      "
      :aria-pressed="shown"
      :aria-disabled="lastShown || undefined"
      :title="lastShown ? t('page.tasks.filters.team_last_shown') : undefined"
      :data-member="memberId"
      @click="emit('toggle')"
    >
      <UIcon :name="shown ? 'i-mdi-eye' : 'i-mdi-eye-off'" class="size-4 shrink-0" />
      <span class="flex-1 truncate">{{ name }}</span>
      <UBadge v-if="memberId === 'self'" size="sm" color="primary" variant="soft">
        {{ t('page.tasks.user_views.yourself') }}
      </UBadge>
    </button>
    <UButton
      size="xs"
      variant="ghost"
      color="neutral"
      :label="t('page.tasks.filters.team_only')"
      :aria-label="t('page.tasks.filters.team_only_label', { name })"
      :disabled="lastShown"
      @click="emit('only')"
    />
  </div>
</template>
<script setup lang="ts">
  /** One person in the team checklist: show or hide them, or show only them. */
  defineProps<{
    memberId: string;
    name: string;
    shown: boolean;
    /** The only person still shown, who cannot be hidden. */
    lastShown: boolean;
  }>();
  const emit = defineEmits<{ toggle: []; only: [] }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
