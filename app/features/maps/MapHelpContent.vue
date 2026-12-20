<template>
  <div class="w-80 max-w-[calc(100vw-2rem)] space-y-3 p-3" data-testid="map-help">
    <p class="text-surface-200 text-xs font-semibold tracking-wide uppercase">
      {{ t('maps.help.title') }}
    </p>
    <dl class="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-2 text-xs">
      <template v-for="row in rows" :key="row.key">
        <dt class="text-surface-300">{{ row.label }}</dt>
        <dd class="flex flex-wrap items-center justify-end gap-1" :data-help-row="row.key">
          <template v-for="(token, index) in row.tokens" :key="index">
            <UKbd v-if="token.kind === 'key'">{{ token.text }}</UKbd>
            <span v-else :class="TOKEN_CLASSES[token.kind]" :aria-hidden="token.kind === 'joiner'">
              {{ token.text }}
            </span>
          </template>
        </dd>
      </template>
    </dl>
    <ul
      class="border-line-subtle text-surface-400 space-y-1 border-t pt-2 text-[11px] leading-snug"
    >
      <li v-for="tip in tips" :key="tip">{{ tip }}</li>
    </ul>
  </div>
</template>
<script setup lang="ts">
  import type { MapInputPreferences } from '@/features/maps/utils/mapInput';
  /** Map shortcuts as one action-to-keys table, plus the few things no key does. */
  const props = defineProps<{
    hasMultipleFloors: boolean;
    resizable: boolean;
    inputPreferences: MapInputPreferences;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  type Token = { kind: 'key' | 'joiner' | 'note'; text: string };
  const TOKEN_CLASSES: Record<Token['kind'], string> = {
    key: '',
    joiner: 'text-surface-500',
    note: 'text-surface-400 text-[11px]',
  };
  /** Keys pressed together join with +, alternatives with /. */
  const toTokens = (combos: string[][], note?: string): Token[] => {
    const tokens = combos.flatMap((combo, index) => [
      ...(index > 0 ? [{ kind: 'joiner' as const, text: '/' }] : []),
      ...combo.flatMap((key, keyIndex) => [
        ...(keyIndex > 0 ? [{ kind: 'joiner' as const, text: '+' }] : []),
        { kind: 'key' as const, text: key },
      ]),
    ]);
    return note ? [...tokens, { kind: 'note', text: note }] : tokens;
  };
  const wheelCombo = (binding: MapInputPreferences['wheelZoom']): string[][] => {
    if (binding === 'off') return [];
    const scroll = t('maps.controls.binding.scroll');
    if (binding === 'scroll') return [[scroll]];
    return [[t(`maps.controls.modifier.${binding}`), scroll]];
  };
  const zoomCombos = computed(() => [
    ...wheelCombo(props.inputPreferences.wheelZoom),
    ...(props.inputPreferences.doubleClickZoom ? [[t('maps.controls.double_click')]] : []),
    ['Q/E'],
  ]);
  const rows = computed(() =>
    [
      { key: 'pan', combos: [['WASD'], ['←↑↓→']], note: t('maps.help.or_drag') },
      { key: 'zoom', combos: zoomCombos.value },
      {
        key: 'floor',
        combos: wheelCombo(props.inputPreferences.wheelFloor),
        hidden: !props.hasMultipleFloors || props.inputPreferences.wheelFloor === 'off',
      },
      { key: 'reset', combos: [['R']] },
      { key: 'click_at_cursor', combos: [['F']] },
      { key: 'copy_coordinates', combos: [['C']] },
    ]
      .filter((row) => !row.hidden)
      .map((row) => ({
        key: row.key,
        label: t(`maps.help.actions.${row.key}`),
        tokens: toTokens(row.combos, row.note),
      }))
  );
  const tips = computed(() => [
    t('maps.help.click_marker'),
    t('maps.help.coordinates'),
    ...(props.resizable ? [t('maps.help.resize')] : []),
  ]);
</script>
