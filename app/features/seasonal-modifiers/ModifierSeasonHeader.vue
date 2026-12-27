<template>
  <div class="flex flex-col gap-3">
    <header
      class="relative isolate flex flex-wrap items-center justify-between gap-4 overflow-hidden rounded-xl border bg-linear-to-r px-5 py-5 sm:px-7"
      :class="
        archive
          ? 'border-success-500/35 from-success-500/20 to-surface-950 text-success-300'
          : 'border-info-500/35 from-info-500/20 to-surface-950 text-info-300'
      "
    >
      <UIcon
        :name="archive ? 'i-mdi-radar' : 'i-mdi-earth'"
        class="pointer-events-none absolute start-1/3 -top-16 -z-10 size-72 opacity-10"
        aria-hidden="true"
      />
      <div>
        <h1 class="text-xs font-bold tracking-widest uppercase">
          {{ t('page.seasonal_modifiers.title') }}
        </h1>
        <p class="text-surface-50 mt-1 text-2xl font-black tracking-tight uppercase sm:text-3xl">
          {{ t(archive ? 'page.seasonal_modifiers.kord' : 'page.seasonal_modifiers.untar') }}
        </p>
      </div>
      <div class="bg-surface-950/70 flex flex-wrap gap-1 rounded-lg p-1">
        <UButton
          v-for="option in seasons"
          :key="option.key"
          :color="archive === option.past ? option.color : 'neutral'"
          :variant="archive === option.past ? 'soft' : 'ghost'"
          :aria-pressed="archive === option.past"
          :label="
            wide
              ? t(option.key)
              : t('page.seasonal_modifiers.season_number', { number: option.past ? 1 : 2 })
          "
          :aria-label="t(option.key)"
          @click="archive = option.past"
        />
      </div>
    </header>
    <div
      class="text-surface-300 flex flex-col items-start justify-between gap-1 text-xs sm:flex-row sm:items-center"
    >
      <p>
        {{
          t(
            archive ? 'page.seasonal_modifiers.archive_note' : 'page.seasonal_modifiers.season_note'
          )
        }}
      </p>
      <UButton
        :href="archive ? '/api/tarkov/kord-breach' : seasonSource"
        target="_blank"
        rel="noopener noreferrer"
        color="neutral"
        variant="link"
        trailing-icon="i-mdi-open-in-new"
        :label="
          t(
            archive
              ? 'page.seasonal_modifiers.archive_source'
              : 'page.seasonal_modifiers.season_source'
          )
        "
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  const archive = defineModel<boolean>('archive', { required: true });
  defineProps<{ wide: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
  const seasonSource = 'https://tarkov.dev/';
  const seasons = [
    { key: 'page.seasonal_modifiers.archive', past: true, color: 'success' },
    { key: 'page.seasonal_modifiers.season', past: false, color: 'info' },
  ] as const;
</script>
