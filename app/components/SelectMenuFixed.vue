<script setup lang="ts">
  import type { SelectMenuItem } from '#ui/types';
  type SelectMenuItemLike =
    | SelectMenuItem
    | (Record<string, string | number | boolean | undefined> & {
        label?: string;
        value?: string | number;
      });
  type SelectMenuValue = SelectMenuItemLike | number | string;
  const props = defineProps<{
    modelValue?: SelectMenuValue;
    items?: SelectMenuValue[];
    valueKey?: string;
    labelKey?: string;
  }>();
  defineEmits(['update:modelValue']);
  const slots = useSlots();
  const hasCustomDefault = computed(() => !!slots.default);
  const valueKey = computed(() => props.valueKey || 'value');
  const labelKey = computed(() => props.labelKey || 'label');
  const asRecord = (value: SelectMenuValue | undefined) =>
    typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  const getProp = (value: SelectMenuValue | undefined, key: string) => {
    const record = asRecord(value);
    if (!record) return value;
    const hasKey = Object.prototype.hasOwnProperty.call(record, key) || key in (record as object);
    return hasKey ? record[key] : value;
  };
  const getCurrentLabel = () => {
    if (!props.items?.length) return '';
    const currentItem = props.items.find((item) => {
      const itemValue = getProp(item, valueKey.value);
      const compareValue = getProp(props.modelValue, valueKey.value);
      return itemValue === compareValue;
    });
    if (!currentItem) return '';
    const currentRecord = asRecord(currentItem);
    return currentRecord ? currentRecord[labelKey.value] : currentItem;
  };
  const getLongestLabel = () => {
    if (!props.items?.length) return '';
    const labels = props.items.map((item) => {
      const record = asRecord(item);
      return record ? record[labelKey.value] : item;
    });
    return labels.reduce((longest, label) => {
      const labelStr = String(label || '');
      const longestStr = String(longest || '');
      return labelStr.length > longestStr.length ? labelStr : longestStr;
    }, '');
  };
</script>
<template>
  <USelectMenu
    v-bind="$attrs"
    :model-value="modelValue"
    :items="items"
    :value-key="valueKey"
    :label-key="labelKey"
    :search-input="false"
    @update:model-value="$emit('update:modelValue', $event)"
  >
    <template v-if="!hasCustomDefault" #default>
      <span class="inline-grid max-w-full min-w-0">
        <span
          class="col-start-1 row-start-1 min-w-0 justify-self-start break-words whitespace-normal"
        >
          {{ getCurrentLabel() }}
        </span>
        <span aria-hidden="true" class="invisible col-start-1 row-start-1 min-w-0 truncate pr-6">
          {{ getLongestLabel() }}
        </span>
      </span>
    </template>
    <template v-for="(_, name) in $slots" #[name]="slotData">
      <slot :name="name" v-bind="slotData" />
    </template>
  </USelectMenu>
</template>
