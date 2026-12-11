<template>
  <fieldset class="space-y-1">
    <legend class="flex items-center gap-1">
      <span class="text-surface-200 text-sm font-semibold">
        {{ $t('settings.log_import.version_filter_label') }}
      </span>
      <UTooltip :text="$t('settings.log_import.version_filter_tooltip')">
        <button
          type="button"
          class="text-surface-500 inline-flex"
          :aria-label="$t('settings.log_import.version_filter_tooltip')"
        >
          <UIcon name="i-mdi-information" class="h-3.5 w-3.5" />
        </button>
      </UTooltip>
    </legend>
    <div class="grid gap-2 sm:grid-cols-2">
      <UCheckbox
        v-for="version in versions"
        :key="version"
        :model-value="included.includes(version)"
        :disabled="disabled || (included.length === 1 && included.includes(version))"
        :label="formatLabel(version)"
        @update:model-value="(enabled) => emit('toggle', version, Boolean(enabled))"
      />
    </div>
    <p class="text-surface-400 text-xs">
      {{ $t('settings.log_import.version_filter_hint') }}
    </p>
  </fieldset>
</template>
<script setup lang="ts">
  defineProps<{
    versions: string[];
    included: string[];
    disabled: boolean;
    formatLabel: (version: string) => string;
  }>();
  const emit = defineEmits<{ toggle: [version: string, enabled: boolean] }>();
</script>
