<template>
  <div class="space-y-4">
    <ProfileProgressStrip :tiles="progressTiles" @jump-tab="emit('jumpTab', $event)" />
    <div v-if="showEndgame || showRightColumn" class="grid gap-4 xl:grid-cols-12">
      <div v-if="showEndgame" :class="endgameColClass">
        <ProfileEndgameCard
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
        />
      </div>
      <div v-if="showRightColumn" class="space-y-4" :class="rightColClass">
        <ProfileTrophyCase
          v-if="showTrophies"
          :items="showcaseAchievements"
          :earned-count="earnedAchievementsCount"
          :total-count="totalAchievementsCount"
          @view-all="emit('jumpTab', 'achievements')"
        />
        <ProfileTraderStrip v-if="showTraders" :standings="traderStandings" />
      </div>
    </div>
    <ProfileActivityCard
      v-if="showActivity"
      :heatmap="heatmap"
      :days="days"
      :events="timelineEvents"
      :timeline-tone-classes="timelineToneClasses"
      :first-progress-label="firstProgressLabel"
      :latest-progress-label="latestProgressLabel"
      :recent-completed-tasks="recentCompletedTasks"
      :format-date="formatDate"
      :format-date-time="formatDateTime"
    />
  </div>
</template>
<script setup lang="ts">
  import ProfileActivityCard from '@/features/profile/ProfileActivityCard.vue';
  import ProfileEndgameCard from '@/features/profile/ProfileEndgameCard.vue';
  import ProfileProgressStrip, {
    type ProgressStripTile,
  } from '@/features/profile/ProfileProgressStrip.vue';
  import ProfileTraderStrip from '@/features/profile/ProfileTraderStrip.vue';
  import ProfileTrophyCase from '@/features/profile/ProfileTrophyCase.vue';
  import type { ProfileModuleKey } from '@/features/profile/profileCustomization';
  import type {
    HeatmapCell,
    ShowcaseAchievement,
    TraderStanding,
  } from '@/features/profile/profileShowcaseHelpers';
  import type { dailyActivity, groupedActivity } from '@/features/profile/profileTimeline';
  import type {
    KappaProjection,
    ProfileDetailTab,
    TimelineTone,
  } from '@/features/profile/profileTypes';
  interface Props {
    progressTiles: readonly ProgressStripTile[];
    showcaseAchievements: readonly ShowcaseAchievement[];
    earnedAchievementsCount: number;
    totalAchievementsCount: number;
    traderStandings: readonly TraderStanding[];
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
  }
  const props = defineProps<Props>();
  const emit = defineEmits<{ jumpTab: [tab: ProfileDetailTab] }>();
  const isVisible = (key: ProfileModuleKey) => !props.hiddenModules.includes(key);
  const showEndgame = computed(() => isVisible('endgame'));
  const showTrophies = computed(() => isVisible('trophies'));
  const showTraders = computed(() => isVisible('traders'));
  const showActivity = computed(() => isVisible('activity'));
  const showRightColumn = computed(() => showTrophies.value || showTraders.value);
  const endgameColClass = computed(() =>
    showRightColumn.value ? 'xl:col-span-5' : 'xl:col-span-12'
  );
  const rightColClass = computed(() => (showEndgame.value ? 'xl:col-span-7' : 'xl:col-span-12'));
</script>
