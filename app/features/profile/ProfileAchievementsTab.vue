<template>
  <div class="space-y-3">
    <p v-if="loading" role="status" class="text-muted py-8 text-center">
      {{ t('page.profile.achievement_loading') }}
    </p>
    <div v-else-if="!achievements.length" class="flex items-center justify-center gap-3 py-8">
      <span role="alert">{{ t('page.profile.achievement_error') }}</span>
      <UButton color="neutral" variant="outline" icon="i-mdi-refresh" @click="refresh()">
        {{ t('common.retry') }}
      </UButton>
    </div>
    <template v-else>
      <div class="flex flex-wrap items-center gap-3">
        <div class="flex items-center gap-2">
          <UIcon name="i-mdi-trophy-outline" class="text-warning-400 size-5" />
          <span class="font-semibold tabular-nums" aria-live="polite">
            {{ completed }} / {{ achievements.length }}
          </span>
        </div>
        <UProgress
          class="min-w-20 flex-1"
          :model-value="completed"
          :max="achievements.length"
          :aria-label="t('page.profile.achievements')"
          size="sm"
          color="success"
        />
        <UInput
          v-model="search"
          type="search"
          icon="i-mdi-magnify"
          :aria-label="t('page.profile.achievement_search')"
          :placeholder="t('page.profile.achievement_search')"
          class="w-full sm:w-60"
        />
        <div class="flex gap-1">
          <UButton
            v-for="item in filters"
            :key="item.id"
            :aria-pressed="filter === item.id"
            size="sm"
            :color="item.color"
            :variant="item.variant"
            @click="filter = item.id"
          >
            {{ item.label }}
          </UButton>
        </div>
      </div>
      <p v-if="inactive" class="text-muted text-sm">{{ t('page.profile.achievement_mode') }}</p>
      <p v-if="!visible.length" role="status" class="text-muted py-8 text-center">
        {{ t('page.profile.achievement_empty') }}
      </p>
      <ul
        v-else
        class="divide-surface-700/60 border-line bg-surface-900 divide-y overflow-hidden rounded-xl border"
      >
        <ProfileAchievementRow
          v-for="entry in visible"
          :key="entry.id"
          :entry="entry"
          :earned="earned(entry.id)"
          :read-only="readOnly"
          @change="emit('change', entry.id, $event)"
        />
      </ul>
    </template>
  </div>
</template>
<script setup lang="ts">
  import ProfileAchievementRow from '@/features/profile/ProfileAchievementRow.vue';
  import { useAchievements } from '@/features/profile/useAchievements';
  import type { UserProgressData } from '@/types/progress';
  import type { GameMode } from '@/utils/constants';
  const props = defineProps<{
    mode: GameMode;
    progress: UserProgressData['achievements'];
    readOnly: boolean;
    inactive: boolean;
  }>();
  const emit = defineEmits<{ change: [id: string, complete: boolean] }>();
  const { t } = useI18n({ useScope: 'global' });
  const { achievements, status, refresh } = useAchievements(() => props.mode);
  const loading = computed(() => status.value === 'pending' || status.value === 'idle');
  const search = ref('');
  const filter = ref<'all' | 'completed' | 'remaining'>('all');
  const choices = computed(
    () =>
      [
        { id: 'all', label: t('common.all') },
        { id: 'remaining', label: t('page.profile.achievement_remaining') },
        { id: 'completed', label: t('common.completed') },
      ] as const
  );
  const filters = computed(() =>
    choices.value.map((item) => ({
      ...item,
      ...(item.id === filter.value
        ? ({ color: 'primary', variant: 'soft' } as const)
        : ({ color: 'neutral', variant: 'ghost' } as const)),
    }))
  );
  const earned = (id: string) => props.progress?.[id]?.complete === true;
  const completed = computed(() => achievements.value.filter((entry) => earned(entry.id)).length);
  const matchesStatus = (id: string) =>
    filter.value === 'all' || (filter.value === 'completed') === earned(id);
  const visible = computed(() => {
    const term = search.value.trim().toLocaleLowerCase();
    return achievements.value.filter(
      (entry) =>
        matchesStatus(entry.id) &&
        [entry.name, entry.description].join(' ').toLocaleLowerCase().includes(term)
    );
  });
</script>
