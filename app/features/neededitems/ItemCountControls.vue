<template>
  <div class="flex items-center gap-1">
    <div class="bg-surface-700 border-line-strong flex items-center rounded-md border shadow-sm">
      <button
        type="button"
        :disabled="disabled || !canDecrease"
        class="text-surface-200 hover:bg-surface-600 active:bg-surface-500 light:hover:text-surface-50 flex items-center justify-center rounded-l-md transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        :class="sizeClasses.button"
        :title="decreaseText"
        :aria-label="decreaseText"
        @click="$emit('decrease')"
      >
        <UIcon name="i-mdi-minus" :class="sizeClasses.icon" />
      </button>
      <div
        class="bg-surface-800 border-line-strong flex items-center justify-center border-x"
        :class="sizeClasses.value"
      >
        <template v-if="isEditing">
          <input
            ref="inputRef"
            v-model.number="editValue"
            type="number"
            :min="minimumCount"
            :max="neededCount"
            :aria-label="countLabel ?? $t('needed_items.aria.enter_count')"
            class="bg-surface-900 focus:ring-primary-500 light:text-surface-50 h-full w-full text-center font-semibold text-white tabular-nums focus:ring-2 focus:outline-none focus:ring-inset"
            :class="sizeClasses.text"
            @blur="commitEdit"
            @keydown.enter="commitEdit"
            @keydown.escape="cancelEdit"
          />
        </template>
        <button
          v-else
          type="button"
          :disabled="disabled"
          class="hover:bg-surface-600 light:text-surface-50 h-full w-full font-semibold text-white tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50"
          :class="sizeClasses.text"
          :title="$t('needed_items.aria.click_to_enter_value')"
          :aria-label="countLabel ?? $t('needed_items.aria.click_to_enter_value')"
          @click="startEdit"
        >
          {{ formatNumber(currentCount) }}/{{ formatNumber(neededCount) }}
        </button>
      </div>
      <button
        type="button"
        :disabled="disabled || !canIncrease"
        class="text-surface-200 hover:bg-surface-600 active:bg-surface-500 light:hover:text-surface-50 flex items-center justify-center rounded-r-md transition-colors hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
        :class="sizeClasses.button"
        :title="increaseText"
        :aria-label="increaseText"
        @click="$emit('increase')"
      >
        <UIcon name="i-mdi-plus" :class="sizeClasses.icon" />
      </button>
    </div>
    <button
      v-if="showToggle"
      type="button"
      :disabled="disabled"
      class="flex items-center justify-center rounded-md border transition-colors disabled:cursor-not-allowed disabled:opacity-50"
      :title="toggleLabel"
      :aria-label="toggleLabel"
      :class="[
        sizeClasses.button,
        isComplete
          ? 'bg-success-600 border-success-500 hover:bg-success-700 text-white'
          : 'bg-surface-700 text-surface-200 hover:bg-surface-600 light:hover:text-surface-50 border-line-strong hover:text-white',
      ]"
      @click="$emit('toggle')"
    >
      <UIcon name="i-mdi-check-circle" :class="sizeClasses.icon" />
    </button>
  </div>
</template>
<script setup lang="ts">
  import { useCountEditController } from '@/composables/useCountEditController';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  type ItemCountControlsSize = 'xs' | 'sm' | 'md' | 'tile' | 'responsive';
  const SIZE_CLASSES: Record<
    ItemCountControlsSize,
    { button: string; icon: string; value: string; text: string }
  > = {
    xs: {
      button: 'h-5 w-5',
      icon: 'h-3 w-3',
      value: 'h-5 min-w-8',
      text: 'px-0.5 text-[10px]',
    },
    sm: {
      button: 'h-6 w-6',
      icon: 'h-3.5 w-3.5',
      value: 'h-6 min-w-10',
      text: 'px-1 text-xs',
    },
    // 32px targets, comfortable for touch: the default stepper in Needed Items rows.
    md: {
      button: 'h-8 w-8',
      icon: 'h-4 w-4',
      value: 'h-8 min-w-12',
      text: 'px-1.5 text-sm',
    },
    // Two-column phone tiles are ~150px wide; step down to 28px there only.
    tile: {
      button: 'h-7 w-7 sm:h-8 sm:w-8',
      icon: 'h-4 w-4',
      value: 'h-7 min-w-10 sm:h-8 sm:min-w-12',
      text: 'px-1 text-xs sm:px-1.5 sm:text-sm',
    },
    responsive: {
      button: 'h-5 w-5 sm:h-6 sm:w-6 lg:h-8 lg:w-8',
      icon: 'h-3 w-3 sm:h-3.5 sm:w-3.5 lg:h-5 lg:w-5',
      value: 'h-5 min-w-8 sm:h-6 sm:min-w-10 lg:h-8 lg:min-w-16',
      text: 'px-0.5 text-[10px] sm:text-xs lg:px-2 lg:text-sm',
    },
  };
  const formatNumber = useLocaleNumberFormatter();
  const { t } = useI18n({ useScope: 'global' });
  const props = withDefaults(
    defineProps<{
      currentCount: number;
      neededCount: number;
      size?: ItemCountControlsSize;
      disabled?: boolean;
      decreaseLabel?: string;
      increaseLabel?: string;
      minimumCount?: number;
      showToggle?: boolean;
      countLabel?: string;
    }>(),
    {
      size: 'responsive',
      disabled: false,
      decreaseLabel: undefined,
      increaseLabel: undefined,
      minimumCount: 0,
      showToggle: true,
      countLabel: undefined,
    }
  );
  const emit = defineEmits<{
    decrease: [];
    increase: [];
    toggle: [];
    setCount: [count: number];
  }>();
  const decreaseText = computed(() => props.decreaseLabel ?? t('needed_items.aria.decrease_count'));
  const increaseText = computed(() => props.increaseLabel ?? t('needed_items.aria.increase_count'));
  const sizeClasses = computed(() => SIZE_CLASSES[props.size]);
  const isComplete = computed(() => props.currentCount >= props.neededCount);
  const toggleLabel = computed(() =>
    isComplete.value
      ? t('needed_items.aria.mark_as_incomplete')
      : t('needed_items.aria.mark_as_complete')
  );
  const {
    isEditing,
    editValue,
    inputRef,
    startEdit,
    commitEdit,
    cancelEdit,
    canIncrease,
    canDecrease,
  } = useCountEditController({
    current: () => props.currentCount,
    max: () => props.neededCount,
    min: () => props.minimumCount,
    onUpdate: (count) => emit('setCount', count),
    externalChangeBehavior: 'cancel',
  });
  watch(
    () => props.disabled,
    (disabled) => {
      if (disabled) cancelEdit();
    },
    { flush: 'sync' }
  );
</script>
