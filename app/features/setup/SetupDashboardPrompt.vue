<template>
  <section
    v-if="showPrompt"
    data-testid="setup-dashboard-prompt"
    class="border-primary-500/40 bg-primary-500/10 mb-3 flex flex-col gap-x-4 gap-y-1 rounded-md border px-3 py-2 sm:flex-row sm:items-center sm:justify-between sm:px-4"
  >
    <div class="min-w-0">
      <div class="flex flex-wrap items-center gap-2">
        <h2 class="text-surface-50 text-sm font-semibold">{{ $t(promptTitle) }}</h2>
        <UBadge v-if="isResuming" color="primary" variant="subtle" size="xs">
          {{ $t('setup.step_counter', { current: stepIndex + 1, total: visibleSteps.length }) }}
        </UBadge>
      </div>
      <p class="text-surface-300 text-xs leading-5">{{ $t(promptDescription) }}</p>
    </div>
    <div class="flex shrink-0 items-center gap-2 self-end sm:self-center">
      <UButton
        color="neutral"
        variant="ghost"
        size="sm"
        icon="i-mdi-close"
        :aria-label="$t('setup.dashboard_dismiss')"
        @click="dismiss"
      />
      <UButton
        to="/setup"
        prefetch-on="interaction"
        color="primary"
        variant="solid"
        size="sm"
        icon="i-mdi-arrow-right"
        trailing
      >
        {{ $t(isResuming ? 'setup.resume' : 'setup.dashboard_cta') }}
      </UButton>
    </div>
  </section>
</template>
<script setup lang="ts">
  import { hasAnySubstantialProgress } from '@/features/setup/setupProgress';
  import { useSetupCheckpoint } from '@/features/setup/useSetupCheckpoint';
  import { useTarkovStore } from '@/stores/useTarkov';
  const tarkov = useTarkovStore();
  const { step, stepIndex, visibleSteps, isCompleted, dismissed, dismiss } = useSetupCheckpoint();
  const isResuming = computed(() => step.value !== 'start' && !isCompleted.value);
  const promptTitle = computed(() =>
    isResuming.value ? 'setup.dashboard_resume_title' : 'setup.dashboard_welcome_title'
  );
  const promptDescription = computed(() =>
    isResuming.value ? 'setup.dashboard_resume_description' : 'setup.dashboard_welcome_description'
  );
  const showPrompt = computed(() => {
    if (dismissed.value || isCompleted.value) return false;
    return isResuming.value || !hasAnySubstantialProgress(tarkov.$state ?? tarkov);
  });
</script>
