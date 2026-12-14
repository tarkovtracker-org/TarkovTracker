<template>
  <div
    role="group"
    :aria-label="t('page.ammo.preview')"
    class="grid w-full grid-cols-4 gap-1 sm:flex sm:w-auto sm:flex-wrap"
  >
    <UButton
      v-for="choice in [0, 1, 2, 3, 4]"
      :key="choice"
      size="sm"
      class="justify-center first:col-span-4"
      :aria-pressed="preview === choice"
      :variant="preview === choice ? 'solid' : 'soft'"
      :color="preview === choice ? 'primary' : 'neutral'"
      @click="preview = choice"
    >
      {{ choice ? t('page.ammo.level', { level: choice }) : t('page.ammo.mine') }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  const { t } = useI18n({ useScope: 'global' });
  const preview = defineModel<number>({ required: true });
</script>
