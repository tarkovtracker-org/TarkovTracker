<template>
  <UPopover v-if="teammates.length > 0" :content="{ align: 'end', sideOffset: 6 }">
    <UButton
      variant="ghost"
      color="neutral"
      size="sm"
      trailing-icon="i-mdi-chevron-down"
      class="text-surface-200 border-line border leading-none"
      data-testid="task-team-filter"
      :aria-label="t('page.tasks.filters.team_aria_label', { name: shownNames })"
      :aria-description="teamRestricted ? t('page.tasks.filters.team_restricted') : undefined"
    >
      <UIcon :name="summaryIcon" class="h-4 w-4 shrink-0" />
      <span class="hidden max-w-36 truncate text-xs leading-none uppercase sm:inline">
        {{ summaryLabel }}
      </span>
      <UIcon v-if="teamRestricted" name="i-mdi-filter-alert" class="size-4" />
    </UButton>
    <template #content>
      <div class="w-72 space-y-1 p-2" role="group" :aria-labelledby="titleId">
        <div class="flex min-h-7 items-center justify-between gap-2 px-1">
          <h3 :id="titleId" class="text-surface-200 text-xs font-semibold">
            {{ t('page.tasks.filters.team_title') }}
          </h3>
          <UButton
            v-if="!isEveryoneShown"
            size="xs"
            variant="ghost"
            color="primary"
            :label="t('page.tasks.filters.show_everyone')"
            @click="showEveryone"
          />
        </div>
        <TaskTeamFilterRow
          v-for="id in members"
          :key="id"
          :member-id="id"
          :name="memberName(id)"
          :shown="isShown(id)"
          :last-shown="isLastShown(id)"
          @toggle="toggleMember(id)"
          @only="showOnly(id)"
        />
        <button
          v-if="teamRestricted"
          type="button"
          class="text-primary w-full px-2 py-1.5 text-left text-xs"
          @click="showTeamTasks"
        >
          {{ t('page.tasks.filters.restore_team') }}
        </button>
        <p class="text-surface-400 px-1 text-xs">{{ t('page.tasks.filters.team_hint') }}</p>
      </div>
    </template>
  </UPopover>
</template>
<script setup lang="ts">
  import { useTaskTeamVisibility } from '@/features/tasks/composables/useTaskTeamVisibility';
  import TaskTeamFilterRow from '@/features/tasks/TaskTeamFilterRow.vue';
  import { usePreferencesStore } from '@/stores/usePreferences';
  import { useProgressStore } from '@/stores/useProgress';
  import { useSystemStoreWithSupabase } from '@/stores/useSystemStore';
  import { useTeamStore } from '@/stores/useTeamStore';
  const { t } = useI18n({ useScope: 'global' });
  const titleId = useId();
  const preferencesStore = usePreferencesStore();
  const progressStore = useProgressStore();
  const teamStore = useTeamStore();
  const { hasInitiallyLoaded: hasSystemInitiallyLoaded, hasTeam } = useSystemStoreWithSupabase();
  const {
    teammates,
    members,
    shownIds,
    isMemberHidden,
    isShown,
    isLastShown,
    isEveryoneShown,
    toggleMember,
    showOnly,
    showEveryone,
  } = useTaskTeamVisibility();
  const memberName = (id: string): string =>
    progressStore.getDisplayName(id) ||
    (id === 'self' ? t('page.tasks.user_views.yourself', 'You') : id);
  const shownNames = computed(() => shownIds.value.map(memberName).join(', '));
  const summaryLabel = computed(() => {
    if (shownIds.value.length === 1) return shownNames.value;
    if (isEveryoneShown.value) return t('page.tasks.filters.team_everyone');
    return t('page.tasks.filters.team_some', {
      shown: shownIds.value.length,
      total: members.value.length,
    });
  });
  const summaryIcon = computed(() => {
    if (shownIds.value.length > 1) return 'i-mdi-account-multiple';
    return isShown('self') ? 'i-mdi-account-circle' : 'i-mdi-account';
  });
  const canValidateSelectedTeammateView = computed(() => {
    if (teammates.value.length > 0) return true;
    if (teamStore.teamMembers.length > 0) return true;
    if (!hasSystemInitiallyLoaded.value) return false;
    return !hasTeam();
  });
  const teamRestricted = computed(
    () =>
      preferencesStore.taskTeamAllHidden ||
      preferencesStore.mapTeamAllHidden ||
      preferencesStore.getMapShowTeamObjectives === false ||
      preferencesStore.getTaskSharedByAllOnly
  );
  const showTeamTasks = () => {
    // Restore display filters only; keep individual exclusions and sharing permissions.
    preferencesStore.setQuestTeamHideAll(false);
    preferencesStore.setMapTeamHideAll(false);
    preferencesStore.setMapShowTeamObjectives(true);
    // Exit any route-local recommendation before clearing the saved shared-only filter.
    preferencesStore.setTaskUserView('all');
    preferencesStore.setTaskSharedByAllOnly(false);
  };
  watch(
    () => teammates.value.length > 0,
    (present) => {
      preferencesStore.taskTeammatesPresent = present;
    },
    { immediate: true }
  );
  watch(
    [() => preferencesStore.getTaskUserView, teammates, canValidateSelectedTeammateView],
    ([userView, currentTeammates, canValidate]) => {
      if (userView === 'self' || userView === 'all') return;
      if (!canValidate) return;
      if (!currentTeammates.includes(userView) || isMemberHidden(userView)) {
        preferencesStore.setTaskUserView(currentTeammates.length > 0 ? 'all' : 'self');
      }
    },
    { immediate: true }
  );
</script>
