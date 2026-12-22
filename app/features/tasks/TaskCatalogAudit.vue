<template>
  <section
    class="bg-surface-900 border-line rounded-lg border p-4"
    data-testid="task-catalog-audit"
  >
    <h2 class="text-lg font-semibold">{{ t('page.tasks.catalog_audit.title') }}</h2>
    <p class="text-surface-400 mt-1 text-sm">{{ t('page.tasks.catalog_audit.description') }}</p>
    <p v-if="!ready" class="text-surface-400 mt-4 text-sm">
      {{ t(pendingMessageKey) }}
    </p>
    <p v-else-if="!issues.length" class="text-surface-400 mt-4 text-sm">
      {{ t('page.tasks.catalog_audit.empty') }}
    </p>
    <ul v-else class="mt-4 space-y-3">
      <li
        v-for="{ task, reasons } in issues"
        :key="task.id"
        class="border-line rounded-md border p-3"
      >
        <div class="font-semibold">{{ task.name || task.id }}</div>
        <div class="text-surface-400 text-xs">
          {{ task.trader?.name }} ·
          <code class="break-all">{{ task.id }}</code>
        </div>
        <ul class="mt-2 list-disc space-y-1 pl-5 text-sm">
          <li v-for="reason in reasons" :key="reason.code + ':' + (reason.reference ?? '')">
            {{ t(`page.tasks.catalog_audit.reasons.${reason.code}`) }}
            <code v-if="reason.reference" class="break-all">{{ reason.reference }}</code>
          </li>
        </ul>
      </li>
    </ul>
  </section>
</template>
<script setup lang="ts">
  import type { TaskCatalogIssue } from '@/features/tasks/taskCatalogAudit';
  const props = defineProps<{
    issues: TaskCatalogIssue[];
    ready: boolean;
    unavailable?: boolean;
  }>();
  const pendingMessageKey = computed(() =>
    props.unavailable ? 'page.tasks.catalog_audit.unavailable' : 'page.tasks.catalog_audit.waiting'
  );
  const { t } = useI18n({ useScope: 'global' });
</script>
