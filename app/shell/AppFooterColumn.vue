<template>
  <nav :aria-label="title">
    <h2 class="text-surface-300 text-xs font-semibold tracking-wider uppercase">{{ title }}</h2>
    <ul class="mt-3 list-disc space-y-0.5 marker:text-transparent">
      <li v-for="item in items" :key="item.label">
        <button v-if="item.onClick" type="button" :class="linkClass" @click="item.onClick">
          {{ item.label }}
        </button>
        <a
          v-else-if="item.href"
          :href="item.href"
          target="_blank"
          rel="noopener noreferrer"
          :class="linkClass"
        >
          {{ item.label }}
        </a>
        <NuxtLink v-else :to="item.to" :class="linkClass">{{ item.label }}</NuxtLink>
      </li>
    </ul>
  </nav>
</template>
<script setup lang="ts">
  import type { FooterNavItem } from '@/shell/footerNavigation';
  defineProps<{
    title: string;
    items: FooterNavItem[];
  }>();
  const linkClass =
    'text-info-400 hover:text-info-300 focus-visible:ring-primary-500 inline-flex min-h-8 items-center rounded text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none';
</script>
