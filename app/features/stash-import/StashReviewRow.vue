<template>
  <div class="rounded-md border transition-colors" :class="rowTone">
    <button
      type="button"
      class="flex w-full items-center gap-3 px-2.5 py-2 text-left"
      :aria-expanded="open"
      :aria-controls="editorId"
      :aria-description="state === 'skip' ? skipDetail : undefined"
      @click="$emit('toggle')"
    >
      <StashCellThumb class="size-14" :bitmap="bitmap" :cell="row.cell" />
      <span class="min-w-0 flex-1">
        <span class="block truncate text-sm" :class="look.name">{{ title }}</span>
        <span class="mt-1 flex flex-wrap items-center gap-1.5 text-xs">
          <template v-if="state !== 'removed' && !row.omitted">
            <span class="text-surface-400 shrink-0 tabular-nums" :aria-label="amount(row)">
              {{ row.quantity === null ? amount(row) : `×${row.quantity}` }}
            </span>
            <span
              class="rounded px-1.5 py-0.5"
              :class="
                row.raidStatus === 'fir'
                  ? 'bg-success-500/15 text-success-300'
                  : 'bg-surface-700 text-surface-300'
              "
              :title="
                row.raidStatus === 'unknown'
                  ? $t('stash_import.unknown_help')
                  : $t(`stash_import.${row.raidStatus}`)
              "
            >
              {{ $t(`stash_import.raid_short_${row.raidStatus === 'fir' ? 'fir' : 'non_fir'}`) }}
            </span>
          </template>
          <span v-if="badge" class="rounded px-1.5 py-0.5" :class="badge.tone">
            {{ $t(badge.label) }}
          </span>
          <span
            v-if="state === 'skip'"
            class="bg-surface-700 text-surface-300 rounded px-1.5 py-0.5"
            :title="skipDetail"
          >
            {{ $t('stash_import.legend_skip') }}
          </span>
        </span>
      </span>
      <UIcon :name="look.icon" class="size-5 shrink-0" :class="look.tone" />
    </button>
    <div v-if="open" :id="editorId" class="border-line border-t p-3">
      <StashCellEditor
        :row="row"
        :items="items"
        :tracked="tracked"
        :bitmap="bitmap"
        :image-for="imageFor"
        @next="$emit('next')"
        @split="(columns, rows) => $emit('split', columns, rows)"
        @change="$emit('change', $event)"
      />
    </div>
  </div>
</template>
<script setup lang="ts">
  import StashCellEditor from '@/features/stash-import/StashCellEditor.vue';
  import StashCellThumb from '@/features/stash-import/StashCellThumb.vue';
  import { reviewState } from '@/utils/stashScan/review';
  import type { ReviewedCell, ScanItem, ScanItemImages } from '@/utils/stashScan/types';
  const props = defineProps<{
    row: ReviewedCell;
    items: ScanItem[];
    open: boolean;
    bitmap?: ImageBitmap;
    tracked?: ReadonlySet<string>;
    itemName: (id: string) => string;
    imageFor?: (id: string) => ScanItemImages | undefined;
  }>();
  defineEmits<{
    toggle: [];
    next: [];
    split: [columns: number, rows: number];
    change: [patch: Partial<ReviewedCell>];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const editorId = useId();
  const state = computed(() => reviewState(props.row, props.tracked));
  /** An omitted row has no confirmed identity, so it is titled by the name read from it. */
  const readName = computed(() => {
    const best = props.items.find((item) => item.id === props.row.cell.candidates[0]?.itemId);
    return best?.shortName.replace(/ Default$/, '') ?? '';
  });
  const title = computed(() => {
    if (props.row.omitted) return readName.value;
    return props.row.itemId ? props.itemName(props.row.itemId) : t('stash_import.unidentified');
  });
  const skipDetail = computed(() =>
    t(props.row.omitted ? 'stash_import.omitted_detail' : 'stash_import.skip_detail')
  );
  const amount = (row: ReviewedCell) =>
    row.quantity === null
      ? t('stash_import.quantity_missing')
      : t('stash_import.units', { count: row.quantity });
  const nameClass = (row: ReviewedCell) =>
    row.itemId ? 'text-surface-100' : 'text-warning-300 italic';
  const quiet = 'border-surface-700 bg-surface-850 hover:bg-surface-800';
  const look = computed(() => {
    switch (state.value) {
      case 'removed':
        return {
          row: quiet,
          name: 'text-surface-500 line-through',
          icon: 'i-mdi-minus-circle-outline',
          tone: 'text-surface-500',
        };
      case 'check':
        return {
          row: 'border-warning-400/40 bg-warning-500/5 hover:bg-surface-800',
          name: nameClass(props.row),
          icon: 'i-mdi-alert-circle-outline',
          tone: 'text-warning-400',
        };
      case 'skip':
        return {
          row: quiet,
          name: 'text-surface-300',
          icon: 'i-mdi-minus-circle-outline',
          tone: 'text-surface-400',
        };
      default:
        return {
          row: quiet,
          name: nameClass(props.row),
          icon: 'i-mdi-check-circle',
          tone: 'text-success-400',
        };
    }
  });
  const badges = {
    check: { label: 'stash_import.legend_check', tone: 'bg-warning-500/15 text-warning-300' },
    removed: { label: 'stash_import.removed', tone: 'bg-surface-700 text-surface-400' },
    ok: { label: 'stash_import.legend_ok', tone: 'bg-success-500/15 text-success-300' },
    skip: { label: 'stash_import.legend_ok', tone: 'bg-success-500/15 text-success-300' },
  };
  /** An omitted row was never confirmed, so it shows only the "not needed" badge. */
  const badge = computed(() => (props.row.omitted ? undefined : badges[state.value]));
  const rowTone = computed(() =>
    props.open ? 'border-primary-400/70 bg-surface-800' : look.value.row
  );
</script>
