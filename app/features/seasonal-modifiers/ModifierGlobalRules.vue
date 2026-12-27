<template>
  <details
    :open="open"
    class="border-surface-700 bg-surface-900/70 rounded-lg border px-3 py-2 text-sm"
  >
    <summary class="cursor-pointer font-semibold tracking-wider uppercase">
      {{ t('page.seasonal_modifiers.global_rules') }}
    </summary>
    <dl class="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      <div
        v-for="rule in rules"
        :key="rule.id"
        class="bg-surface-800/60 relative min-h-16 rounded-lg p-2.5 ps-16"
      >
        <dt class="font-semibold">
          <ModifierIcon :id="rule.id" class="absolute start-2 top-2" />
          {{ rule.name }}
        </dt>
        <dd class="text-surface-300 mt-0.5 whitespace-pre-line">{{ rule.effect }}</dd>
      </div>
    </dl>
  </details>
</template>
<script setup lang="ts">
  import ModifierIcon from '@/features/seasonal-modifiers/ModifierIcon.vue';
  defineProps<{ rules: { id: string; name: string; effect: string }[]; open: boolean }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
