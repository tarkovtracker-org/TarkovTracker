<template>
  <div class="grid grid-cols-2 gap-2 lg:flex">
    <UInput
      v-model="query"
      class="col-span-2 w-full min-w-0 lg:w-auto lg:flex-1"
      type="search"
      icon="i-mdi-magnify"
      :aria-label="t('page.seasonal_modifiers.filter')"
      :placeholder="t('page.seasonal_modifiers.filter')"
    />
    <USelect
      v-model="category"
      class="w-full min-w-0 lg:w-44 lg:shrink-0"
      :items="categoryOptions"
      :aria-label="t('page.seasonal_modifiers.filter_category')"
    />
    <USelect
      v-model="order"
      class="w-full min-w-0 lg:w-48 lg:shrink-0"
      :items="orderOptions"
      :aria-label="t('page.seasonal_modifiers.sort')"
    />
    <UButton
      v-if="selectedCount !== null"
      color="neutral"
      :variant="onlySelected ? 'soft' : 'outline'"
      :aria-pressed="onlySelected"
      class="col-span-2 justify-center"
      :label="t('page.seasonal_modifiers.selected', { count: selectedCount })"
      @click="onlySelected = !onlySelected"
    />
  </div>
</template>
<script setup lang="ts">
  import { modifierCategories, type ModifierOrder } from '@/features/seasonal-modifiers/planner';
  const query = defineModel<string>('query', { required: true });
  const category = defineModel<string>('category', { required: true });
  const order = defineModel<ModifierOrder>('order', { required: true });
  const onlySelected = defineModel<boolean>('onlySelected', { required: true });
  defineProps<{ selectedCount: number | null }>();
  const { t } = useI18n({ useScope: 'global' });
  const categoryOptions = computed(() => [
    { value: 'all', label: t('page.seasonal_modifiers.all_categories') },
    ...modifierCategories.map((key) => ({
      value: key,
      label: t(`page.seasonal_modifiers.categories.${key}`),
    })),
  ]);
  const orderOptions = computed(() =>
    (['category', 'low', 'high'] as const).map((value) => ({
      value,
      label: t(`page.seasonal_modifiers.order_${value}`),
    }))
  );
</script>
