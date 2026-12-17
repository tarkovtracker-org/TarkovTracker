<template>
  <div class="flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center">
    <UInput
      :id="searchInputId"
      v-model="searchQuery"
      type="text"
      autocomplete="off"
      icon="i-mdi-magnify"
      size="sm"
      class="w-full md:w-60"
      :placeholder="$t('settings.skills.search_placeholder')"
      :aria-label="$t('settings.skills.search_placeholder')"
    >
      <template v-if="searchQuery" #trailing>
        <UButton
          icon="i-mdi-close"
          size="xs"
          variant="link"
          color="neutral"
          :aria-label="$t('common.clear_search')"
          @click="searchQuery = ''"
        />
      </template>
    </UInput>
    <div
      class="flex flex-wrap items-center gap-1"
      role="group"
      :aria-label="$t('settings.skills.filter_label')"
    >
      <UButton
        v-for="option in filterOptions"
        :key="option.value"
        size="xs"
        v-bind="option.toggle"
        :disabled="option.disabled"
        @click="skillFilter = option.value"
      >
        {{ option.label }}
        <span class="text-surface-400 tabular-nums">{{ option.count }}</span>
      </UButton>
    </div>
    <UButton
      v-if="canResetAll"
      :id="resetAllButtonId"
      icon="i-mdi-restore"
      size="xs"
      variant="ghost"
      color="neutral"
      class="md:ml-auto"
      @click="emit('reset-all')"
    >
      {{ $t('settings.skills.reset_all') }}
    </UButton>
  </div>
</template>
<script setup lang="ts" generic="T extends string">
  import type { ButtonProps } from '@nuxt/ui';
  type SkillFilterOption = {
    count: number;
    disabled: boolean;
    label: string;
    /** Variant, color, and pressed state of the option's toggle button. */
    toggle: Pick<ButtonProps, 'color' | 'variant'> & { 'aria-pressed': boolean };
    value: T;
  };
  defineProps<{
    canResetAll: boolean;
    filterOptions: SkillFilterOption[];
    resetAllButtonId: string;
    searchInputId: string;
  }>();
  const searchQuery = defineModel<string>('search', { required: true });
  const skillFilter = defineModel<T>('filter', { required: true });
  const emit = defineEmits<{ 'reset-all': [] }>();
</script>
