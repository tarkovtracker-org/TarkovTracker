<template>
  <div class="space-y-3">
    <StashCellCompare
      :row="row"
      :bitmap="bitmap"
      :item-name="selectedName"
      :reference="reference"
    />
    <StashItemPicker
      :key="row.cell.key"
      :row="row"
      :items="items"
      :tracked="tracked"
      :image-for="imageFor"
      @choose="choose"
    />
    <div class="grid gap-3 sm:grid-cols-2">
      <div v-if="stackable" class="space-y-2">
        <label
          :for="quantityId"
          class="text-surface-300 block text-xs font-semibold tracking-wide uppercase"
        >
          {{ $t('stash_import.quantity') }}
        </label>
        <input
          :id="quantityId"
          :value="row.quantity"
          type="number"
          min="1"
          :max="maxQuantity"
          step="1"
          inputmode="numeric"
          class="bg-surface-950 focus:border-primary-400 w-full rounded-md border px-3 py-2 text-sm outline-none"
          :class="row.quantity === null ? 'border-warning-400' : 'border-surface-600'"
          :placeholder="$t('stash_import.quantity_placeholder')"
          @input="setQuantity"
        />
        <p class="text-surface-400 text-xs">{{ $t('stash_import.stack_help') }}</p>
      </div>
      <fieldset class="space-y-2" :class="stackable ? '' : 'sm:col-span-2'">
        <legend
          class="text-surface-300 mb-1 flex items-center gap-1.5 text-xs font-semibold tracking-wide uppercase"
        >
          {{ $t('stash_import.raid_status') }}
          <span
            class="inline-flex size-4 items-center justify-center leading-none"
            :title="$t('stash_import.unknown_help')"
            :aria-label="$t('stash_import.unknown_help')"
          >
            <UIcon name="i-mdi-information-outline" class="text-surface-400 size-3.5" />
          </span>
        </legend>
        <div
          class="bg-surface-950 inline-flex flex-wrap items-center gap-1 rounded-md p-0.5"
          :title="row.raidStatus === 'unknown' ? $t('stash_import.unknown_help') : undefined"
        >
          <label
            v-for="status in statuses"
            :key="status"
            class="has-focus-visible:ring-primary-400 inline-flex min-h-7 cursor-pointer items-center rounded px-2 py-0.5 text-center text-xs whitespace-nowrap transition-colors has-focus-visible:ring-2"
            :class="
              displayRaidStatus === status
                ? 'bg-surface-700 text-surface-50 font-semibold'
                : 'text-surface-400 hover:text-surface-200'
            "
          >
            <input
              type="radio"
              class="sr-only"
              :name="`raid-status-${row.cell.key}`"
              :value="status"
              :checked="displayRaidStatus === status"
              @click="setRaidStatus(status)"
              @keydown.space.prevent="!$event.repeat && setRaidStatus(status)"
              @keyup.space.prevent
            />
            {{ $t(`stash_import.raid_short_${status}`) }}
          </label>
        </div>
        <p class="sr-only">{{ $t('stash_import.unknown_help') }}</p>
      </fieldset>
    </div>
    <div class="flex flex-wrap items-center gap-2">
      <UButton icon="i-mdi-check" :disabled="!canConfirm" @click="confirm">
        {{ $t('stash_import.confirm_next') }}
      </UButton>
      <UButton variant="soft" color="neutral" icon="i-mdi-close" @click="exclude">
        {{ $t('stash_import.exclude') }}
      </UButton>
    </div>
    <details
      v-if="row.cell.slotsWide > 1 || row.cell.slotsHigh > 1"
      class="border-surface-700 rounded-md border p-3 text-sm"
    >
      <summary class="text-surface-300 cursor-pointer">{{ $t('stash_import.split') }}</summary>
      <p class="text-surface-400 mt-2 text-xs">{{ $t('stash_import.split_help') }}</p>
      <div class="mt-2 flex flex-wrap items-end gap-2">
        <label class="text-surface-300 text-xs">
          {{ $t('stash_import.columns') }}
          <input
            v-model.number="columns"
            type="number"
            min="1"
            :max="row.cell.slotsWide"
            class="bg-surface-950 border-surface-600 mt-1 block w-20 rounded-md border p-2 text-sm"
          />
        </label>
        <label class="text-surface-300 text-xs">
          {{ $t('stash_import.rows') }}
          <input
            v-model.number="rows"
            type="number"
            min="1"
            :max="row.cell.slotsHigh"
            class="bg-surface-950 border-surface-600 mt-1 block w-20 rounded-md border p-2 text-sm"
          />
        </label>
        <UButton
          variant="soft"
          color="neutral"
          :disabled="!canSplit"
          @click="$emit('split', columns, rows)"
        >
          {{ $t('stash_import.split_apply') }}
        </UButton>
      </div>
    </details>
  </div>
</template>
<script setup lang="ts">
  import StashCellCompare from '@/features/stash-import/StashCellCompare.vue';
  import StashItemPicker from '@/features/stash-import/StashItemPicker.vue';
  import { canSplitRegion } from '@/utils/stashScan/regions';
  import { selectItem } from '@/utils/stashScan/review';
  import {
    SCAN_LIMITS,
    type RaidStatus,
    type ReviewedCell,
    type ScanItem,
    type ScanItemImages,
  } from '@/utils/stashScan/types';
  const props = defineProps<{
    row: ReviewedCell;
    items: ScanItem[];
    tracked?: ReadonlySet<string>;
    bitmap?: ImageBitmap;
    imageFor?: (id: string) => ScanItemImages | undefined;
  }>();
  const emit = defineEmits<{
    next: [];
    split: [columns: number, rows: number];
    change: [patch: Partial<ReviewedCell>];
  }>();
  // The game has two states. Keep uncertain evidence internal; its counts are
  // already treated as non-FIR unless the user explicitly selects FIR.
  const statuses: RaidStatus[] = ['fir', 'non_fir'];
  const displayRaidStatus = computed(() => (props.row.raidStatus === 'fir' ? 'fir' : 'non_fir'));
  const quantityId = useId();
  const row = computed(() => props.row);
  const columns = ref(1);
  const rows = ref(1);
  watch(
    () => props.row.cell.key,
    () => {
      columns.value = rows.value = 1;
    }
  );
  const itemsById = computed(() => new Map(props.items.map((item) => [item.id, item])));
  const selectedName = computed(() => itemsById.value.get(props.row.itemId)?.name ?? '');
  const iconOf = (id: string) => props.imageFor?.(id)?.icon;
  const reference = computed(() => {
    if (!props.row.itemId) return undefined;
    const images = props.imageFor?.(props.row.itemId);
    return images?.grid || images?.icon;
  });
  const maxQuantity = computed(
    () => itemsById.value.get(props.row.itemId)?.maxStack || SCAN_LIMITS.quantity
  );
  /** Unknown items stay editable; a non-stackable identity is always exactly one unit. */
  const stackable = computed(() => !props.row.itemId || maxQuantity.value > 1);
  const validQuantity = computed(
    () =>
      Number.isSafeInteger(props.row.quantity) &&
      Number(props.row.quantity) >= 1 &&
      Number(props.row.quantity) <= maxQuantity.value
  );
  /** Confirming an item that cannot stack also settles it at one unit. */
  const canConfirm = computed(
    () => Boolean(props.row.itemId) && (!stackable.value || validQuantity.value)
  );
  const canSplit = computed(
    () =>
      canSplitRegion(props.row.cell, columns.value, rows.value) && columns.value * rows.value > 1
  );
  function choose(item: ScanItem) {
    const updated = { ...props.row };
    selectItem(updated, item);
    emit('change', updated);
  }
  function setQuantity(event: Event) {
    const input = event.target as HTMLInputElement;
    emit('change', { quantity: input.value === '' ? null : Number(input.value), reviewed: false });
  }
  function setRaidStatus(status: RaidStatus) {
    emit('change', { raidStatus: status });
  }
  function confirm() {
    emit('change', {
      reviewed: true,
      excluded: false,
      ...(stackable.value ? {} : { quantity: 1 }),
    });
    emit('next');
  }
  function exclude() {
    emit('change', { excluded: true });
    emit('next');
  }
</script>
