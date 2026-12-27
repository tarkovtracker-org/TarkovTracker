<template>
  <div>
    <ClientOnly>
      <HomePage>
        <template #header>
          <PageHeader :title="$t('seo.routes.home.heading')" class="mb-3" />
        </template>
      </HomePage>
      <template #fallback>
        <div class="min-h-[calc(100vh-250px)] px-3 pt-6 pb-4 sm:px-6">
          <div class="mx-auto max-w-350 xl:max-w-400 2xl:max-w-450">
            <PageHeader :title="$t('seo.routes.home.heading')" class="mb-3" />
          </div>
        </div>
      </template>
    </ClientOnly>
    <div class="px-3 pb-4 sm:px-6">
      <p
        class="text-surface-400 mx-auto max-w-350 text-xs leading-5 xl:max-w-400 2xl:max-w-450"
        data-testid="home-description"
      >
        {{ $t('seo.routes.home.description') }}
      </p>
    </div>
  </div>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import HomePage from '@/pages/index.vue';
</script>
