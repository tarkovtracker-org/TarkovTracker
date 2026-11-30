<template>
  <div class="min-h-[calc(100vh-250px)] px-3 py-6 sm:px-6">
    <div class="mx-auto max-w-275 space-y-6">
      <PageHeader :title="t('page.supporter.title')" :description="t('page.supporter.subtitle')">
        <template #actions>
          <nav :aria-label="t('page.supporter.policies_title')" class="flex flex-wrap gap-2">
            <UButton
              to="/terms-of-service#supporter"
              size="sm"
              color="neutral"
              variant="link"
              icon="i-mdi-file-document-outline"
              :label="t('common.terms_of_service')"
            />
            <UButton
              to="/privacy"
              size="sm"
              color="neutral"
              variant="link"
              icon="i-mdi-shield-account-outline"
              :label="t('common.privacy_policy')"
            />
          </nav>
        </template>
      </PageHeader>
      <ClientOnly>
        <SupporterPage />
      </ClientOnly>
      <section
        aria-labelledby="supporter-policies-title"
        class="border-surface-700/60 text-surface-400 space-y-2 border-t pt-5 text-xs"
      >
        <h2 id="supporter-policies-title" class="text-surface-200 text-sm font-semibold">
          {{ t('page.supporter.policies_title') }}
        </h2>
        <p>
          {{ t('page.supporter.terms_summary') }}
          <NuxtLink to="/terms-of-service#refunds" class="text-link underline">
            {{ t('page.supporter.payment_terms_link') }}
          </NuxtLink>
        </p>
        <p>
          {{ t('page.supporter.retention_summary') }}
          <NuxtLink to="/terms-of-service#privacy" class="text-link underline">
            {{ t('page.supporter.retention_terms_link') }}
          </NuxtLink>
        </p>
        <p>{{ t('page.supporter.privacy_summary') }}</p>
        <p>
          {{ t('page.supporter.kofi_note') }}
          <a
            href="https://ko-fi.com/dysektai"
            target="_blank"
            rel="noopener noreferrer"
            class="text-link underline"
          >
            ko-fi.com/dysektai
          </a>
        </p>
      </section>
    </div>
  </div>
</template>
<script setup lang="ts">
  import PageHeader from '@/components/ui/PageHeader.vue';
  import SupporterPage from '@/features/client-pages/SupporterPage.client.vue';
  const { t } = useI18n({ useScope: 'global' });
  definePageMeta({ layout: 'default' });
</script>
