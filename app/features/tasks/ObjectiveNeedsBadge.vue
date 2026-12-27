<template>
  <AppTooltip :text="label">
    <span
      role="img"
      tabindex="0"
      :aria-label="label"
      class="text-surface-300 focus-visible:ring-primary-400 inline-flex shrink-0 items-center gap-0.5 rounded-sm align-middle text-xs tabular-nums focus:outline-none focus-visible:ring-2"
      data-testid="objective-needs"
      @click.stop
    >
      <UIcon :name="icon" aria-hidden="true" class="h-4 w-4" :style="{ color }" />
      <span v-if="userIds.length > 1" aria-hidden="true">{{ userIds.length }}</span>
    </span>
  </AppTooltip>
</template>
<script setup lang="ts">
  import { mapObjectiveCategory } from '@/composables/useMapObjectiveMarks';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  const CATEGORY_COLOR_KEYS = {
    self: 'SELF_OBJECTIVE',
    pinned: 'PINNED_OBJECTIVE',
    team: 'TEAM_OBJECTIVE',
  } as const;
  const props = defineProps<{
    taskId: string;
    /** Players who still need the objective. */
    userIds: string[];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const label = computed(() =>
    t('page.tasks.questcard.needed_by', {
      names: props.userIds
        .map((id) => progressStore.getDisplayName(id))
        .filter(Boolean)
        .join(', '),
    })
  );
  const icon = computed(() =>
    props.userIds.length > 1 ? 'i-mdi-account-multiple' : 'i-mdi-account'
  );
  /** The color the map gives this objective's marker: yours, pinned, or only the team's. */
  const color = computed(() => {
    const pinned = preferencesStore.getPinnedTaskIds.includes(props.taskId);
    const category = mapObjectiveCategory(pinned, props.userIds);
    return preferencesStore.getMapMarkerColors[CATEGORY_COLOR_KEYS[category]];
  });
</script>
