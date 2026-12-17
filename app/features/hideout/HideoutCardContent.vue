<template>
  <div>
    <!-- Stash station special content -->
    <div v-if="isStash" class="bg-surface-700 mb-2.5 rounded-lg p-2.5 text-center sm:mb-3 sm:p-3">
      <div class="mb-2 text-xs sm:text-sm">
        {{ $t('page.hideout.stationcard.game_edition_description') }}
      </div>
      <UButton variant="soft" to="/settings" color="neutral">
        {{ $t('page.hideout.stationcard.settings_button') }}
      </UButton>
    </div>
    <!-- Next level requirements -->
    <div
      v-if="requirementsLevel"
      class="bg-surface-800 relative rounded-lg p-2.5 sm:p-3"
      :class="moduleHighlightClass"
    >
      <div class="mb-2.5 flex items-center text-sm font-medium sm:mb-3 sm:text-base">
        <UIcon
          name="i-mdi-package-variant-closed-check"
          class="text-success-500 light:text-success-800 mr-1.5 h-4 w-4 sm:mr-2 sm:h-5 sm:w-5"
        />
        {{ $t('page.hideout.stationcard.next_level') }}
      </div>
      <!-- Item Requirements Grid -->
      <div v-if="hasItemRequirements" class="mb-2.5 grid gap-2 sm:mb-3" :class="gridClass">
        <HideoutRequirement
          v-for="requirement in requirementsLevel.itemRequirements"
          :key="requirement.id"
          :requirement="requirement"
          :inline="inlineMaterials"
          :station-id="station.id"
          :level="requirementsLevel.level"
        />
      </div>
      <HideoutPrerequisites :level="requirementsLevel" />
    </div>
    <!-- Max level indicator -->
    <div v-if="!nextLevel" class="bg-surface-800 rounded p-2.5 sm:p-3">
      <div
        class="text-warning-500 light:text-warning-800 flex items-center justify-center text-center text-sm font-medium sm:text-base"
      >
        <UIcon name="i-mdi-star-check" class="mr-1.5 h-5 w-5 sm:mr-2 sm:h-6 sm:w-6" />
        {{ $t('page.hideout.stationcard.max_level') }}
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import HideoutPrerequisites from '@/features/hideout/HideoutPrerequisites.vue';
  import HideoutRequirement from '@/features/hideout/HideoutRequirement.vue';
  import { SPECIAL_STATIONS } from '@/utils/constants';
  import type { HideoutLevel, HideoutStation } from '@/types/tarkov';
  const props = defineProps<{
    station: HideoutStation;
    nextLevel: HideoutLevel | null;
    inlineMaterials: boolean;
    moduleHighlightClass: string;
  }>();
  const isStash = computed(() => props.station.normalizedName === SPECIAL_STATIONS.STASH);
  // The next level, while it has any item, station, skill or trader requirement to show.
  const requirementsLevel = computed(() => {
    const level = props.nextLevel;
    if (!level) return null;
    const requirementLists = [
      level.itemRequirements,
      level.stationLevelRequirements,
      level.skillRequirements,
      level.traderRequirements,
    ];
    return requirementLists.some((rows) => rows.length > 0) ? level : null;
  });
  const hasItemRequirements = computed(() => (props.nextLevel?.itemRequirements?.length || 0) > 0);
  const gridClass = computed(() =>
    props.inlineMaterials
      ? 'grid-cols-1'
      : 'grid-cols-[repeat(auto-fit,minmax(min(100%,5.25rem),1fr))] sm:gap-2.5'
  );
</script>
