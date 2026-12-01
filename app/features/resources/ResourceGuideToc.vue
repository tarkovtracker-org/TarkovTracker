<template>
  <aside class="order-first min-w-0 lg:order-last">
    <div class="space-y-2 lg:hidden">
      <p class="text-surface-400 text-xs font-semibold tracking-[0.2em] uppercase">
        {{ t('page.resources.on_this_page', 'On this page') }}
      </p>
      <nav
        class="flex flex-wrap items-center gap-1.5"
        :aria-label="t('page.resources.on_this_page', 'On this page')"
      >
        <a
          v-for="item in items"
          :key="item.id"
          :href="`#${item.id}`"
          :aria-current="activeId === item.id ? 'location' : undefined"
          :class="[
            'focus-visible:ring-primary-400/40 max-w-full rounded-full border px-3 py-1.5 text-xs font-medium wrap-anywhere transition-colors focus-visible:ring-2 focus-visible:outline-none',
            activeId === item.id
              ? 'border-primary-400/40 bg-primary-500/15 text-primary-200'
              : 'text-surface-300 hover:text-primary-300 border-line hover:border-line-strong bg-state-hover',
          ]"
          @click="$emit('select', item.id, $event)"
        >
          {{ item.label }}
        </a>
      </nav>
    </div>
    <div class="hidden lg:sticky lg:top-16 lg:block lg:space-y-3">
      <p class="text-surface-400 text-xs font-semibold tracking-[0.2em] uppercase">
        {{ t('page.resources.on_this_page', 'On this page') }}
      </p>
      <nav class="space-y-1" :aria-label="t('page.resources.on_this_page', 'On this page')">
        <a
          v-for="item in items"
          :key="item.id"
          :href="`#${item.id}`"
          :aria-current="activeId === item.id ? 'location' : undefined"
          :class="[
            'focus-visible:ring-primary-400/40 block rounded-md px-2 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none',
            activeId === item.id
              ? 'bg-primary-500/15 text-primary-200'
              : 'text-surface-300 hover:text-primary-300 hover:bg-state-hover',
          ]"
          @click="$emit('select', item.id, $event)"
        >
          {{ item.label }}
        </a>
      </nav>
    </div>
  </aside>
</template>
<script setup lang="ts">
  export interface ResourceGuideTocItem {
    id: string;
    label: string;
  }
  defineProps<{ items: ResourceGuideTocItem[]; activeId: string }>();
  defineEmits<{ select: [id: string, event: MouseEvent] }>();
  const { t } = useI18n({ useScope: 'global' });
</script>
