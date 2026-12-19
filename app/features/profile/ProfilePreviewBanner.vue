<template>
  <div
    class="bg-surface-900 border-primary-500/35 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3"
  >
    <div class="flex min-w-0 items-center gap-3">
      <div
        class="bg-primary-700/25 text-primary-300 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
      >
        <UIcon name="i-lucide-flask-conical" class="h-5 w-5" />
      </div>
      <div class="min-w-0">
        <div class="font-ui light:text-surface-50 text-sm font-semibold text-white">
          {{ t('page.profile.preview_banner_title') }}
        </div>
        <p class="font-ui text-surface-400 text-xs">
          {{ t('page.profile.preview_banner_description') }}
        </p>
      </div>
    </div>
    <UButton
      color="primary"
      size="sm"
      icon="i-lucide-user-check"
      :loading="pending"
      @click="emit('activate')"
    >
      {{ t('page.profile.preview_banner_cta') }}
    </UButton>
  </div>
</template>
<script setup lang="ts">
  defineProps<{ pending: boolean }>();
  const emit = defineEmits<{ activate: [] }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
