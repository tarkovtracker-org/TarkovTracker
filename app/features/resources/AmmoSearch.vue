<template>
  <UInput
    v-model="query"
    type="text"
    autocomplete="off"
    icon="i-mdi-magnify"
    class="w-full sm:w-72"
    :placeholder="t('page.ammo.search')"
    :aria-label="t('page.ammo.search')"
    :ui="{ trailing: 'pe-1' }"
  >
    <template v-if="query" #trailing>
      <UButton
        color="neutral"
        variant="link"
        size="sm"
        icon="i-mdi-close-circle"
        :aria-label="t('common.clear_search')"
        @click="query = ''"
      />
    </template>
  </UInput>
</template>
<script setup lang="ts">
  const { t } = useI18n({ useScope: 'global' });
  const query = defineModel<string>({ required: true });
</script>
