<template>
  <p
    v-if="extracts"
    data-testid="map-extract-source"
    class="text-surface-300 bg-surface-900/85 pointer-events-auto rounded px-1.5 py-0.5 text-xs leading-snug"
    :title="extracts.detail"
  >
    {{ extracts.label }} · {{ t('maps.extract_requirements.raid_notice') }}
  </p>
  <a
    v-if="artwork"
    :href="artwork.url"
    target="_blank"
    rel="noopener noreferrer"
    class="text-surface-300 bg-surface-900/85 pointer-events-auto rounded px-1.5 py-0.5 text-xs leading-snug underline-offset-2 hover:underline"
  >
    {{ t('maps.basemap_credit', { name: artwork.name }) }}
  </a>
</template>
<script setup lang="ts">
  /** Where the extract rules and the map artwork come from. */
  defineProps<{
    extracts: { label: string; detail: string | undefined } | null;
    artwork: { name: string; url: string } | null;
  }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
