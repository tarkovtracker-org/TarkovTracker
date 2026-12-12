<template>
  <div class="bg-surface-900/80 border-line space-y-3 rounded-md border p-3">
    <div class="border-surface-800 flex items-center justify-between gap-2 border-b pb-2">
      <span class="text-surface-100 min-w-0 truncate text-sm font-semibold">
        {{ preview.displayName }}
      </span>
      <span
        class="text-surface-100 inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold"
      >
        <FactionBadge :faction="preview.pmcFaction" :size="18" />
        <span>{{ preview.pmcFaction }}</span>
      </span>
    </div>
    <dl
      class="grid grid-cols-2 gap-x-4 gap-y-2.5"
      :class="
        preview.achievementIds && preview.gameEditionGuess !== null
          ? 'sm:grid-cols-5'
          : 'sm:grid-cols-4'
      "
    >
      <div>
        <dt class="text-surface-400 text-xs">{{ $t('common.level') }}</dt>
        <dd class="text-surface-100 text-sm font-semibold tabular-nums">
          {{ level }}
        </dd>
      </div>
      <div>
        <dt class="text-surface-400 text-xs">{{ $t('common.prestige') }}</dt>
        <dd class="text-surface-100 text-sm font-semibold tabular-nums">
          {{ preview.prestigeLevel }}
        </dd>
      </div>
      <div>
        <dt class="text-surface-400 text-xs">
          {{ $t('settings.tarkov_dev_import.last_refreshed') }}
        </dt>
        <dd class="mt-0.5">
          <UTooltip v-if="updatedTooltip" :text="updatedTooltip">
            <time
              :datetime="updatedIso"
              tabindex="0"
              class="cursor-help text-sm font-semibold underline decoration-dotted underline-offset-4"
              :class="timeToneClass"
            >
              {{ updatedLabel }}
            </time>
          </UTooltip>
          <span v-else class="text-sm font-semibold" :class="timeToneClass">
            {{ updatedLabel }}
          </span>
        </dd>
      </div>
      <div v-if="preview.gameEditionGuess !== null">
        <dt class="text-surface-400 text-xs">
          {{ $t('settings.tarkov_dev_import.edition_guess') }}
        </dt>
        <dd class="text-surface-100 truncate text-sm font-semibold">
          {{ editionLabel }}
        </dd>
      </div>
      <div v-if="preview.achievementIds">
        <dt class="text-surface-400 text-xs">
          {{ $t('settings.tarkov_dev_import.achievements_label') }}
        </dt>
        <dd class="text-surface-100 text-sm font-semibold tabular-nums">
          {{ preview.achievementIds.length }}
        </dd>
      </div>
    </dl>
    <TarkovDevSkillsList
      :skills="skills"
      :columns="2"
      :summary-label="`${$t('settings.tarkov_dev_import.skills_count', { count: skills.length })} · ${$t('settings.tarkov_dev_import.skills_details_toggle')}`"
    />
  </div>
</template>
<script setup lang="ts">
  import FactionBadge from '@/components/FactionBadge.vue';
  import TarkovDevSkillsList from '@/features/settings/TarkovDevSkillsList.vue';
  import type { TarkovDevImportResult } from '@/utils/tarkovDevProfileParser';
  const props = defineProps<{
    preview: TarkovDevImportResult;
    level: number;
    editionLabel: string;
    updatedTooltip: string | null;
    updatedIso?: string;
    updatedLabel: string;
    isAging: boolean;
    skills: ReadonlyArray<{ id: string; value: number }>;
  }>();
  const timeToneClass = computed(() => (props.isAging ? 'text-warning-400' : 'text-surface-100'));
</script>
