<template>
  <div
    data-help-target="hideout-help-demo"
    class="border-surface-700/70 bg-surface-900 space-y-3 rounded-[28px] border p-3 shadow-xl sm:space-y-4 sm:p-4"
  >
    <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div class="space-y-1">
        <div class="text-surface-400 text-[11px] font-semibold tracking-[0.18em] uppercase">
          {{ demoLabel }}
        </div>
        <div class="text-surface-50 text-lg font-semibold">
          {{ demoTitle }}
        </div>
        <p class="text-surface-300 text-sm leading-6">
          {{ demoSummary }}
        </p>
      </div>
      <UBadge color="warning" variant="soft" size="sm">
        {{ safeLabel }}
      </UBadge>
    </div>
    <GenericCard
      :highlight-color="highlightColor"
      :fill-height="false"
      :show-divider="false"
      class="rounded-lg"
      header-classes="pb-1.5 sm:pb-2"
    >
      <template #header>
        <div
          class="flex items-start justify-between gap-2.5 pb-1.5 text-base sm:items-center sm:gap-3 sm:pb-2 sm:text-lg"
        >
          <div class="flex min-w-0 items-start gap-2.5 sm:items-center sm:gap-3">
            <span
              :class="highlightClasses"
              class="inline-flex shrink-0 items-center justify-center rounded-br-lg px-2.5 py-1 shadow-lg sm:px-3"
            >
              <img
                v-if="stationAvatar"
                :src="stationAvatar"
                :alt="stationName"
                class="block h-8 w-8 pt-0 sm:h-9 sm:w-9"
              />
              <div v-else class="flex h-8 w-8 items-center justify-center sm:h-9 sm:w-9">
                <UIcon name="i-mdi-hammer-screwdriver" class="h-5 w-5 text-white sm:h-6 sm:w-6" />
              </div>
            </span>
            <div class="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
              <span class="inline-block min-w-0 text-left leading-5 font-medium sm:leading-6">
                {{ stationName }}
              </span>
              <div
                v-if="showStatusBadge"
                data-help-target="hideout-help-demo-status"
                class="inline-flex items-center rounded-md border px-2 py-0.5 text-[10px] leading-none font-semibold sm:px-2.5 sm:text-xs"
                :class="statusBadgeClasses"
              >
                <span class="whitespace-nowrap">
                  <template v-if="mode === 'locked'">
                    {{ t('page.hideout.stationcard.level_not_ready') }}
                  </template>
                  <template v-else>
                    <i18n-t
                      keypath="page.hideout.stationcard.level"
                      scope="global"
                      :plural="statusLevel"
                    >
                      <template #level>{{ statusLevel }}</template>
                    </i18n-t>
                  </template>
                </span>
              </div>
            </div>
          </div>
          <UButton
            icon="i-mdi-chevron-up"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="collapseLabel"
            class="mt-0.5 -mr-1 shrink-0 sm:mt-0"
            disabled
          />
        </div>
      </template>
      <template #content>
        <div v-if="showRequirementsPanel" class="space-y-2.5 sm:space-y-3">
          <HideoutHelpDemoRequirements
            :level="activeDemoLevel"
            :mode="mode"
            :requirement-complete="requirementComplete"
            @toggle-requirement="$emit('toggleRequirement')"
          />
        </div>
        <div v-else class="bg-surface-800 rounded p-2.5 sm:p-3">
          <div
            class="text-warning-500 light:text-warning-800 flex items-center justify-center text-center text-sm font-medium sm:text-base"
          >
            <UIcon name="i-mdi-star-check" class="mr-1.5 h-5 w-5 sm:mr-2 sm:h-6 sm:w-6" />
            {{ maxedLabel }}
          </div>
        </div>
      </template>
      <template #footer>
        <div class="p-1.5 sm:p-2">
          <div v-if="showBuildButton" class="flex flex-col gap-1.5 sm:gap-2">
            <UButton
              data-help-target="hideout-help-demo-build"
              color="success"
              variant="solid"
              size="md"
              block
              :disabled="mode === 'locked'"
              :ui="upgradeButtonUi"
              @click="$emit('build')"
            >
              <i18n-t
                keypath="page.hideout.stationcard.upgrade_button"
                scope="global"
                :plural="buildLevel"
              >
                <template #level>{{ buildLevel }}</template>
              </i18n-t>
            </UButton>
          </div>
          <div
            v-else-if="showBuiltState"
            class="border-success-500/40 bg-success-950/30 rounded-lg border p-2.5 sm:p-3"
          >
            <div class="text-success-300 text-center text-sm font-semibold">
              {{ builtLabel }}
            </div>
          </div>
        </div>
      </template>
    </GenericCard>
  </div>
</template>
<script setup lang="ts">
  import HideoutHelpDemoRequirements from '@/features/hideout/HideoutHelpDemoRequirements.vue';
  import { useMetadataStore } from '@/stores/useMetadata';
  import { CARD_HIGHLIGHT_GRADIENTS } from '@/utils/cardHighlights';
  import type { HideoutHelpDemoMode } from '@/features/hideout/hideoutHelpTour';
  import type { HideoutLevel, HideoutStation } from '@/types/tarkov';
  const GenericCard = defineAsyncComponent(() => import('@/components/ui/GenericCard.vue'));
  interface Props {
    mode: HideoutHelpDemoMode;
    requirementComplete: boolean;
  }
  const FALLBACK_DEMO_STATION: HideoutStation = {
    id: 'workbench',
    imageLink: '',
    levels: [
      {
        constructionTime: 0,
        crafts: [],
        id: 'workbench-level-1',
        itemRequirements: [
          {
            count: 2,
            id: 'demo-screw-nuts',
            item: {
              id: '',
              name: 'Screw nuts',
            },
            quantity: 2,
          },
          {
            count: 2,
            id: 'demo-bolts',
            item: {
              id: '',
              name: 'Bolts',
            },
            quantity: 2,
          },
          {
            count: 1,
            id: 'demo-leatherman',
            item: {
              id: '',
              name: 'Leatherman Multitool',
            },
            quantity: 1,
          },
          {
            count: 1,
            id: 'demo-roubles',
            item: {
              id: '',
              name: 'Roubles',
            },
            quantity: 1,
          },
        ],
        level: 1,
        skillRequirements: [],
        stationLevelRequirements: [],
        traderRequirements: [],
      },
      {
        constructionTime: 0,
        crafts: [],
        id: 'workbench-level-2',
        itemRequirements: [
          {
            count: 3,
            id: 'demo-light-bulbs',
            item: {
              id: '',
              name: 'Light bulb',
            },
            quantity: 3,
          },
          {
            count: 1,
            id: 'demo-toolset',
            item: {
              id: '',
              name: 'Toolset',
            },
            quantity: 1,
          },
        ],
        level: 2,
        skillRequirements: [
          {
            id: 'demo-skill-crafting',
            level: 2,
            name: 'Crafting',
            skill: {
              id: 'crafting',
              name: 'Crafting',
            },
          },
        ],
        stationLevelRequirements: [
          {
            id: 'demo-station-generator',
            level: 2,
            station: {
              id: 'generator',
              name: 'Generator',
            },
          },
        ],
        traderRequirements: [
          {
            id: 'demo-trader-mechanic',
            trader: {
              id: 'mechanic',
              name: 'Mechanic',
            },
            value: 2,
          },
        ],
      },
    ],
    name: 'Workbench',
    normalizedName: 'workbench',
  };
  const props = defineProps<Props>();
  defineEmits<{
    build: [];
    toggleRequirement: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const metadataStore = useMetadataStore();
  const copy = (key: string, fallback: string) => {
    const value = t(key);
    return value === key ? fallback : value;
  };
  const hasLevelPrerequisites = (level: HideoutLevel) => {
    return (
      level.stationLevelRequirements.length > 0 ||
      level.skillRequirements.length > 0 ||
      level.traderRequirements.length > 0
    );
  };
  const demoLabel = computed(() => copy('page_help.hideout.demo.label', 'Guided preview'));
  const demoTitle = computed(() =>
    copy('page_help.hideout.demo.title', 'Hideout station walkthrough')
  );
  const demoSummary = computed(() =>
    copy(
      'page_help.hideout.demo.summary',
      'These actions are temporary. Closing help restores your real hideout progress and filters.'
    )
  );
  const safeLabel = computed(() => copy('page_help.hideout.demo.safe', 'No progress saved'));
  const collapseLabel = computed(() => copy('hideout.collapse', 'Collapse'));
  const builtLabel = computed(() => copy('page_help.hideout.demo.built', 'Upgrade complete'));
  const maxedLabel = computed(() => t('page.hideout.stationcard.max_level'));
  const upgradeButtonUi = {
    base: 'bg-success-500 hover:bg-success-600 active:bg-success-700 text-white border border-success-700',
  };
  const fallbackAvailableDemoLevel = FALLBACK_DEMO_STATION.levels[0] as HideoutLevel;
  const fallbackLockedDemoLevel =
    (FALLBACK_DEMO_STATION.levels[1] as HideoutLevel | undefined) ?? fallbackAvailableDemoLevel;
  const hideoutStations = computed<HideoutStation[]>(
    () => unref(metadataStore.hideoutStations) ?? []
  );
  const demoStation = computed(() => {
    const stations = hideoutStations.value;
    return (
      stations.find(
        (station) =>
          station.normalizedName === 'workbench' &&
          station.levels.some((level) => level.itemRequirements.length > 0)
      ) ??
      stations.find((station) =>
        station.levels.some((level) => level.itemRequirements.length > 0)
      ) ??
      FALLBACK_DEMO_STATION
    );
  });
  const availableDemoLevel = computed<HideoutLevel>(() => {
    return (
      demoStation.value.levels.find(
        (level) => level.level === 1 && level.itemRequirements.length > 0
      ) ??
      demoStation.value.levels.find((level) => level.itemRequirements.length > 0) ??
      fallbackAvailableDemoLevel
    );
  });
  const lockedDemoLevel = computed<HideoutLevel>(() => {
    return (
      demoStation.value.levels.find(
        (level) =>
          level.level === 2 && level.itemRequirements.length > 0 && hasLevelPrerequisites(level)
      ) ??
      demoStation.value.levels.find(
        (level) => level.itemRequirements.length > 0 && hasLevelPrerequisites(level)
      ) ??
      fallbackLockedDemoLevel
    );
  });
  const activeDemoLevel = computed<HideoutLevel>(() => {
    return props.mode === 'locked' ? lockedDemoLevel.value : availableDemoLevel.value;
  });
  const stationName = computed(() => demoStation.value.name || FALLBACK_DEMO_STATION.name);
  const stationAvatar = computed(() => demoStation.value.imageLink || '');
  const showRequirementsPanel = computed(() => props.mode !== 'maxed');
  const showBuildButton = computed(() => props.mode === 'available' || props.mode === 'locked');
  const showBuiltState = computed(() => props.mode === 'built');
  const showStatusBadge = computed(() => props.mode !== 'maxed');
  const statusLevel = computed(() => {
    if (props.mode === 'built') {
      return availableDemoLevel.value.level;
    }
    return Math.max(availableDemoLevel.value.level - 1, 0);
  });
  const buildLevel = computed(() => activeDemoLevel.value.level || 1);
  const highlightColor = computed<'locked' | 'primary' | 'success'>(() => {
    if (props.mode === 'maxed') return 'primary';
    return props.mode === 'locked' ? 'locked' : 'success';
  });
  const highlightClasses = computed(() => ({
    [CARD_HIGHLIGHT_GRADIENTS[highlightColor.value]]: true,
  }));
  const statusBadgeClasses = computed(() => {
    if (props.mode === 'locked') {
      return 'border-locked-500/50 bg-locked-500/20 text-locked-400';
    }
    return 'bg-success-500/20 border-success-500/50 text-success-400';
  });
  const mode = computed(() => props.mode);
</script>
