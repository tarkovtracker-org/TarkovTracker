<template>
  <div
    class="bg-surface-800 col-span-full space-y-2 rounded-md p-3 text-sm"
    @keydown.esc="emit('cancel')"
  >
    <div role="alert" class="space-y-1">
      <p v-if="needsRep">
        {{
          $t('page.dashboard.traders.rep_needed', {
            level: pending,
            value: minimum.toFixed(2),
            current: reputation.toFixed(2),
          })
        }}
      </p>
      <p v-if="needsPmc">
        {{
          $t('page.dashboard.traders.level_needed', {
            level: pending,
            pmc: requiredPmc,
          })
        }}
      </p>
      <p v-if="commerce">
        {{ $t('page.traders.commerce', { value: commerce.toLocaleString(locale) }) }}
      </p>
      <p v-if="removals">{{ $t('page.dashboard.traders.hideout_reset', { count: removals }) }}</p>
    </div>
    <div class="grid gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
      <button
        type="button"
        data-cancel
        class="text-surface-300 min-h-11 px-2 hover:underline"
        @click="emit('cancel')"
      >
        {{ $t('common.cancel') }}
      </button>
      <button
        type="button"
        data-manual
        class="border-line min-h-11 rounded-md border px-3 hover:underline"
        @click="emit('apply', false)"
      >
        {{
          needsRep
            ? $t('page.dashboard.traders.keep_rep')
            : $t('page.dashboard.traders.override', { level: pending })
        }}
      </button>
      <button
        v-if="needsRep"
        type="button"
        data-correct
        class="bg-primary-500 text-surface-950 min-h-11 rounded-md px-3 font-semibold hover:underline"
        @click="emit('apply', true)"
      >
        {{ $t('page.dashboard.traders.correct_rep', { value: minimum.toFixed(2) }) }}
      </button>
    </div>
  </div>
</template>
<script setup lang="ts">
  const { locale } = useI18n();
  defineProps<{
    pending: number;
    minimum: number;
    reputation: number;
    needsRep: boolean;
    needsPmc: boolean;
    requiredPmc?: number;
    commerce?: number;
    removals: number;
  }>();
  const emit = defineEmits<{ cancel: []; apply: [correct: boolean] }>();
</script>
