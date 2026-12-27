<template>
  <UAlert
    v-if="pairs"
    color="warning"
    variant="soft"
    icon="i-mdi-alert-outline"
    :title="t('page.seasonal_modifiers.saved_conflicts', { pairs })"
  />
  <p
    v-if="blockedMessage"
    role="alert"
    class="border-error-500/40 bg-error-500/10 text-error-200 rounded-lg border p-2.5 text-sm"
  >
    {{ blockedMessage }}
  </p>
</template>
<script setup lang="ts">
  import type { ModifierDisplay } from '@/features/seasonal-modifiers/planner';
  import type { BlockedMessage } from '@/features/seasonal-modifiers/useModifierPlanner';
  const props = defineProps<{
    conflicts: [ModifierDisplay, ModifierDisplay][];
    blocked: BlockedMessage | null;
  }>();
  const { t, locale } = useI18n({ useScope: 'global' });
  const signed = (value: number) =>
    new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }).format(value);
  const pairs = computed(() =>
    props.conflicts.map((pair) => pair.map((item) => item.name).join(' + ')).join(', ')
  );
  const blockedMessage = computed(() => {
    const pick = props.blocked;
    if (!pick) return null;
    if ('conflicts' in pick) {
      return t('page.seasonal_modifiers.blocked_conflict', {
        name: pick.name,
        others: pick.conflicts.join(', '),
      });
    }
    return t('page.seasonal_modifiers.impossible_balance', {
      name: pick.name,
      attempted: signed(-pick.attempted),
      minimum: signed(-pick.minimum),
    });
  });
</script>
