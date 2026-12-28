<template>
  <div
    class="max-h-[min(80vh,34rem)] w-80 max-w-[min(calc(100vw-4rem),var(--reka-popper-available-width))] overflow-y-auto p-3 text-xs"
    data-testid="map-help"
  >
    <div class="flex items-center justify-between gap-2">
      <h3 class="text-surface-100 text-sm font-semibold">{{ t('maps.help.title') }}</h3>
      <button
        type="button"
        data-testid="map-help-close"
        :aria-label="t('common.close')"
        class="focus-visible:ring-primary-400 text-surface-300 hover:text-surface-100 hover:bg-state-hover -mr-1 flex size-8 items-center justify-center rounded-md focus:outline-none focus-visible:ring-2"
        @click="emit('close')"
      >
        <UIcon name="i-mdi-close" class="size-4" aria-hidden="true" />
      </button>
    </div>
    <section
      v-for="group in groups"
      :key="group.key"
      class="border-line-subtle mt-2 border-t pt-2"
      :aria-label="group.label"
    >
      <h4 class="text-surface-300 pb-1.5 text-[11px] font-semibold">{{ group.label }}</h4>
      <dl class="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5">
        <template v-for="row in group.rows" :key="row.key">
          <dt class="text-surface-200">{{ row.label }}</dt>
          <dd class="flex flex-wrap items-center justify-end gap-1" :data-help-row="row.key">
            <template v-for="(token, index) in row.tokens" :key="index">
              <UKbd v-if="token.kind === 'key'">{{ token.text }}</UKbd>
              <span
                v-else
                class="text-surface-400"
                :aria-hidden="token.kind === 'joiner' || undefined"
              >
                {{ token.text }}
              </span>
            </template>
          </dd>
        </template>
      </dl>
    </section>
    <ul
      class="border-line-subtle text-surface-300 mt-2 list-disc space-y-1 border-t pt-2 pl-4 text-[11px] leading-snug"
    >
      <li v-for="tip in tips" :key="tip">{{ tip }}</li>
    </ul>
  </div>
</template>
<script setup lang="ts">
  import type { MapInputPreferences } from '@/features/maps/utils/mapInput';
  /** Controls reference: everyday gestures first, then keys, with the bindings in use now. */
  const props = defineProps<{
    hasMultipleFloors: boolean;
    resizable: boolean;
    inputPreferences: MapInputPreferences;
  }>();
  const emit = defineEmits<{ close: [] }>();
  const { t } = useI18n({ useScope: 'global' });
  type Token = { kind: 'key' | 'joiner' | 'note'; text: string };
  /** Keys pressed together join with +, alternatives with /. */
  const toTokens = (combos: string[][], note?: string): Token[] => {
    const tokens = combos.flatMap((combo, index) => [
      ...(index > 0 ? [{ kind: 'joiner' as const, text: '/' }] : []),
      ...combo.flatMap((key, keyIndex) => [
        ...(keyIndex > 0 ? [{ kind: 'joiner' as const, text: '+' }] : []),
        { kind: 'key' as const, text: key },
      ]),
    ]);
    if (!note) return tokens;
    const joiner = tokens.length > 0 ? [{ kind: 'joiner' as const, text: '/' }] : [];
    return [...tokens, ...joiner, { kind: 'note', text: note }];
  };
  const wheelCombo = (binding: MapInputPreferences['wheelZoom']): string[][] => {
    if (binding === 'off') return [];
    const scroll = t('maps.controls.binding.scroll');
    if (binding === 'scroll') return [[scroll]];
    return [[t(`maps.controls.modifier.${binding}`), scroll]];
  };
  type Row = { key: string; label: string; combos: string[][]; note?: string; hidden?: boolean };
  const gestureRows = computed<Row[]>(() => {
    const { wheelZoom, wheelFloor, doubleClickZoom } = props.inputPreferences;
    return [
      { key: 'pan', label: t('maps.help.actions.pan'), combos: [], note: t('maps.help.drag') },
      {
        key: 'zoom',
        label: t('maps.help.actions.zoom'),
        combos: [
          ...wheelCombo(wheelZoom),
          ...(doubleClickZoom ? [[t('maps.controls.double_click')]] : []),
        ],
        note: t('maps.help.pinch'),
      },
      {
        key: 'open_marker',
        label: t('maps.help.actions.open_marker'),
        combos: [],
        note: t('maps.help.click'),
      },
      {
        key: 'floor',
        label: t('maps.help.actions.floor'),
        combos: wheelCombo(wheelFloor),
        hidden: !props.hasMultipleFloors || wheelFloor === 'off',
      },
    ];
  });
  const keyboardRows = computed<Row[]>(() => [
    { key: 'pan_keys', label: t('maps.help.actions.pan'), combos: [['WASD'], ['←↑↓→']] },
    { key: 'zoom_keys', label: t('maps.help.actions.zoom_out_in'), combos: [['Q'], ['E']] },
    { key: 'reset', label: t('maps.help.actions.reset'), combos: [['R']] },
    { key: 'click_at_cursor', label: t('maps.help.actions.click_at_cursor'), combos: [['F']] },
    { key: 'copy_coordinates', label: t('maps.help.actions.copy_coordinates'), combos: [['C']] },
  ]);
  const toDisplayRows = (rows: Row[]) =>
    rows
      .filter((row) => !row.hidden)
      .map(({ key, label, combos, note }) => ({ key, label, tokens: toTokens(combos, note) }));
  const groups = computed(() => [
    { key: 'gestures', label: t('maps.help.gestures'), rows: toDisplayRows(gestureRows.value) },
    { key: 'keyboard', label: t('maps.help.keyboard'), rows: toDisplayRows(keyboardRows.value) },
  ]);
  const tips = computed(() => [
    t('maps.help.keyboard_focus'),
    t('maps.help.coordinates'),
    ...(props.resizable ? [t('maps.help.resize')] : []),
  ]);
</script>
