<template>
  <div class="space-y-1.5 text-xs">
    <p class="text-warning-300">
      {{ $t('settings.log_import.live_sync.unsupported_hint') }}
    </p>
    <p class="text-surface-400">{{ $t('settings.log_import.live_sync.folder_browser_hint') }}</p>
    <i18n-t
      keypath="settings.log_import.live_sync.unsupported_alternatives"
      tag="p"
      scope="global"
      class="text-surface-400"
    >
      <template #monitor>
        <NuxtLink
          to="/resources/tarkovmonitor"
          class="text-info-300 hover:text-info-200 font-medium underline underline-offset-2"
          @click="$emit('navigate')"
        >
          {{ $t('page.resources.items.tarkovmonitor.name') }}
        </NuxtLink>
      </template>
    </i18n-t>
  </div>
</template>
<script setup lang="ts">
  defineEmits<{ navigate: [] }>();
</script>
