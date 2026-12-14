<template>
  <details class="border-surface-800 max-w-3xl border-t text-sm open:pb-4">
    <summary
      class="text-surface-300 hover:text-surface-100 focus-visible:outline-primary-400 w-fit cursor-pointer rounded-sm py-3 font-medium focus-visible:outline-2"
    >
      {{ t('common.game_reference') }}
    </summary>
    <p class="text-surface-100 font-semibold">{{ title }}</p>
    <p class="text-surface-400 mt-1 mb-2">{{ t('common.pvp_reference_hint') }}</p>
    <slot />
  </details>
</template>
<script setup lang="ts">
  defineProps<{ title: string }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
