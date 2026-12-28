<template>
  <div class="min-h-[1100px] w-full space-y-6">
    <div class="space-y-3" aria-hidden="true">
      <div
        class="bg-surface-900 border-surface-700/50 space-y-3 rounded-lg border px-3 py-3 shadow-sm sm:px-4"
      >
        <div class="flex flex-wrap items-center gap-3">
          <USkeleton class="h-9 w-full sm:w-56 lg:w-72" />
          <div class="flex flex-1 items-center justify-center gap-2">
            <USkeleton class="h-8 w-16 sm:w-20" />
            <USkeleton class="h-8 w-16 sm:w-20" />
            <USkeleton class="h-8 w-16 sm:w-20" />
            <USkeleton class="hidden h-8 w-16 sm:w-20 lg:block" />
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <USkeleton class="h-9 w-28 sm:w-44" />
            <USkeleton class="h-9 w-9" />
            <USkeleton class="h-9 w-9" />
          </div>
        </div>
      </div>
      <div
        class="bg-surface-900 border-surface-700/50 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-3 shadow-sm sm:px-4"
      >
        <USkeleton v-for="i in 6" :key="`status-${i}`" class="h-8 w-24" />
      </div>
    </div>
    <div
      class="bg-surface-900 border-surface-700/50 rounded-lg border p-4 shadow-sm"
      aria-hidden="true"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="space-y-2">
          <USkeleton class="h-5 w-40 rounded" />
          <USkeleton class="h-3 w-72 max-w-full rounded" />
        </div>
        <USkeleton class="h-8 w-8" />
      </div>
    </div>
    <div class="space-y-4" aria-hidden="true">
      <div
        v-for="i in 4"
        :key="i"
        class="bg-surface-800 border-surface-400/10 rounded-lg border p-4 sm:p-5"
      >
        <div class="flex items-start justify-between gap-3">
          <div class="flex min-w-0 items-start gap-3">
            <USkeleton class="h-10 w-10 shrink-0 rounded-full" />
            <div class="min-w-0 space-y-2">
              <USkeleton class="h-4 w-48 max-w-full rounded sm:w-64" />
              <USkeleton class="h-3 w-24 rounded" />
            </div>
          </div>
          <USkeleton class="h-8 w-20 shrink-0" />
        </div>
        <div class="mt-4 flex flex-wrap gap-2">
          <USkeleton class="h-6 w-16 rounded-full" />
          <USkeleton class="h-6 w-24 rounded-full" />
          <USkeleton class="h-6 w-20 rounded-full" />
        </div>
        <div class="mt-4 space-y-3">
          <USkeleton class="h-10 w-full" />
          <USkeleton class="h-10 w-full" />
          <USkeleton class="h-10 w-full" />
        </div>
        <div class="mt-4 flex items-center gap-2">
          <USkeleton class="h-8 w-24" />
          <USkeleton class="h-8 w-24" />
          <USkeleton class="h-8 w-24" />
        </div>
      </div>
    </div>
    <div role="status" class="flex items-center justify-center py-2">
      <UIcon name="i-mdi-loading" class="text-surface-400 mr-2 h-5 w-5 animate-spin" />
      <span class="text-surface-400 text-sm">{{ t('page.tasks.loading') }}</span>
    </div>
  </div>
</template>
<script setup lang="ts">
  const { t } = useI18n({ useScope: 'global' });
</script>
