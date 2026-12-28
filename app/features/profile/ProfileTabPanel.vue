<template>
  <ProfileOverviewTab
    v-if="visibleTab === 'overview'"
    :progress-tiles="progressTiles"
    :showcase-achievements="showcaseAchievements"
    :earned-achievements-count="earnedAchievementsCount"
    :total-achievements-count="totalAchievementsCount"
    :trader-standings="traderStandings"
    :season-picks="seasonPicks"
    :can-import-picks="canImportPicks"
    :heatmap="heatmap"
    :days="days"
    :hidden-modules="hiddenModules"
    :first-progress-label="firstProgressLabel"
    :latest-progress-label="latestProgressLabel"
    :recent-completed-tasks="recentCompletedTasks"
    :timeline-events="timelineEvents"
    :timeline-tone-classes="timelineToneClasses"
    :kappa-projection="kappaProjection"
    :kappa-confidence-class="kappaConfidenceClass"
    :kappa-confidence-label="kappaConfidenceLabel"
    :completed-kappa-tasks="completedKappaTasks"
    :total-kappa-tasks="totalKappaTasks"
    :show-collector-link="showCollectorLink"
    :completed-lightkeeper-tasks="completedLightkeeperTasks"
    :total-lightkeeper-tasks="totalLightkeeperTasks"
    :prestige-level="prestigeLevel"
    :format-date="formatDate"
    :format-date-time="formatDateTime"
    @jump-tab="emit('jumpTab', $event)"
  />
  <ProfileTasksTab
    v-else-if="visibleTab === 'tasks'"
    :counted-tasks="countedTasks"
    :is-task-successful="isTaskSuccessful"
    :is-task-failed="isTaskFailed"
    :is-task-locked="isTaskLocked"
    :objective-completions="objectiveCompletions"
  />
  <ProfileHideoutTab
    v-else-if="visibleTab === 'hideout'"
    :hideout-stations="hideoutStations"
    :hideout-module-completion-state="hideoutModuleCompletionState"
    :hideout-catalog-status="hideoutCatalogStatus"
  />
  <ProfileStorylineTab
    v-else-if="visibleTab === 'storyline'"
    :chapters="chapters"
    :story-chapter-completion-state="storyChapterCompletionState"
    :story-objective-completion-state="storyObjectiveCompletionState"
    :read-only="!isViewingCurrentMode"
    :completed-objective-ids="storyCompletedObjectiveIds"
    @toggle-chapter="emit('toggleChapter', $event)"
    @toggle-objective="(chapterId, objectiveId) => emit('toggleObjective', chapterId, objectiveId)"
  />
  <ProfileAchievementsTab
    v-else-if="visibleTab === 'achievements'"
    :key="selectedMode"
    :mode="selectedMode"
    :progress="achievementProgress"
    :inactive="isInactiveOwnMode"
    :read-only="!isViewingCurrentMode"
    @change="(id, complete) => emit('changeAchievement', id, complete)"
  />
</template>
<script setup lang="ts">
  import ProfileAchievementsTab from '@/features/profile/ProfileAchievementsTab.vue';
  import ProfileHideoutTab from '@/features/profile/ProfileHideoutTab.vue';
  import ProfileOverviewTab from '@/features/profile/ProfileOverviewTab.vue';
  import ProfileStorylineTab from '@/features/profile/ProfileStorylineTab.vue';
  import ProfileTasksTab from '@/features/profile/ProfileTasksTab.vue';
  import type { ProfileModuleKey } from '@/features/profile/profileCustomization';
  import type { ProgressStripTile } from '@/features/profile/ProfileProgressStrip.vue';
  import type {
    HeatmapCell,
    ShowcaseAchievement,
    TraderStanding,
  } from '@/features/profile/profileShowcaseHelpers';
  import type { dailyActivity, groupedActivity } from '@/features/profile/profileTimeline';
  import type {
    KappaProjection,
    ProfileDetailTab,
    ProfileTab,
    TimelineTone,
  } from '@/features/profile/profileTypes';
  import type { TaskObjectiveProgress, UserProgressData } from '@/types/progress';
  import type { HideoutStation, StoryChapter, Task } from '@/types/tarkov';
  import type { GameMode } from '@/utils/constants';
  import type { PicksBySeason } from '@/utils/seasonPicks';
  defineProps<{
    visibleTab: ProfileTab | null;
    progressTiles: readonly ProgressStripTile[];
    showcaseAchievements: readonly ShowcaseAchievement[];
    earnedAchievementsCount: number;
    totalAchievementsCount: number;
    traderStandings: readonly TraderStanding[];
    seasonPicks: PicksBySeason;
    canImportPicks: boolean;
    heatmap: readonly (readonly HeatmapCell[])[];
    days: ReturnType<typeof dailyActivity>;
    hiddenModules: readonly ProfileModuleKey[];
    firstProgressLabel: string;
    latestProgressLabel: string;
    recentCompletedTasks: number;
    timelineEvents: ReturnType<typeof groupedActivity>;
    timelineToneClasses: Record<TimelineTone, { chip: string; icon: string }>;
    kappaProjection: KappaProjection;
    kappaConfidenceClass: string;
    kappaConfidenceLabel: string;
    completedKappaTasks: number;
    totalKappaTasks: number;
    showCollectorLink: boolean;
    completedLightkeeperTasks: number;
    totalLightkeeperTasks: number;
    prestigeLevel: number;
    formatDate: (timestamp: number | null) => string;
    formatDateTime: (timestamp: number) => string;
    countedTasks: Task[];
    isTaskSuccessful: (taskId: string) => boolean;
    isTaskFailed: (taskId: string) => boolean;
    isTaskLocked: (taskId: string) => boolean;
    objectiveCompletions: Record<string, TaskObjectiveProgress>;
    hideoutStations?: HideoutStation[];
    hideoutModuleCompletionState: Record<string, boolean>;
    hideoutCatalogStatus: string;
    chapters: StoryChapter[];
    storyChapterCompletionState: Record<string, boolean>;
    storyObjectiveCompletionState: Record<string, Record<string, boolean>>;
    isViewingCurrentMode: boolean;
    storyCompletedObjectiveIds: (chapterId: string) => readonly string[];
    selectedMode: GameMode;
    achievementProgress?: UserProgressData['achievements'];
    isInactiveOwnMode: boolean;
  }>();
  const emit = defineEmits<{
    jumpTab: [tab: ProfileDetailTab];
    toggleChapter: [chapterId: string];
    toggleObjective: [chapterId: string, objectiveId: string];
    changeAchievement: [id: string, complete: boolean];
  }>();
</script>
