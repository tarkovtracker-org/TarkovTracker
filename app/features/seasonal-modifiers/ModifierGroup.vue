<template>
  <section>
    <h3 class="text-surface-300 text-xs font-semibold uppercase">
      <button
        v-if="collapsible"
        type="button"
        :aria-expanded="!collapsed"
        :aria-controls="panelId"
        class="hover:bg-state-hover hover:text-surface-50 focus-visible:ring-primary-400 my-0.5 flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-md px-1 text-start uppercase transition-colors focus:outline-none focus-visible:ring-2"
        @click="emit('toggle')"
      >
        <UIcon
          name="i-mdi-chevron-down"
          class="size-4 shrink-0 transition-transform"
          :class="{ '-rotate-90': collapsed }"
          aria-hidden="true"
        />
        <span class="min-w-0">{{ label }}</span>
        <span class="text-surface-400 tabular-nums">{{ count }}</span>
        <span v-if="collapsed && selectedCount" class="text-surface-50 ms-auto normal-case">
          {{ t('page.seasonal_modifiers.selected', { count: selectedCount }) }}
        </span>
      </button>
      <span v-else class="block px-1 pt-2.5 pb-1.5">{{ label }}</span>
    </h3>
    <div v-show="!collapsed" :id="panelId"><slot /></div>
  </section>
</template>
<script setup lang="ts">
  defineProps<{
    label: string;
    count: number;
    selectedCount: number;
    collapsible: boolean;
    collapsed: boolean;
  }>();
  const emit = defineEmits<{ toggle: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  const panelId = useId();
</script>
