<script setup lang="ts">
  import { useSupporter } from '@/composables/useSupporter';
  const { passWarning } = useSupporter();
  const { t, locale } = useI18n({ useScope: 'global' });
</script>
<template>
  <UAlert
    v-if="passWarning"
    color="warning"
    icon="i-lucide-calendar-clock"
    :title="
      t('page.supporter.season_pass_warning', {
        date: new Date(passWarning).toLocaleDateString(locale),
      })
    "
  />
</template>
