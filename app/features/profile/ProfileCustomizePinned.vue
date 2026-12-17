<template>
  <div v-if="pinOptions.length" class="space-y-2">
    <div class="flex items-center justify-between">
      <span class="font-ui text-surface-200 text-xs font-semibold tracking-wider uppercase">
        {{ t('page.profile.customize_pinned') }}
      </span>
      <span class="text-surface-500 font-mono text-[11px] tabular-nums">
        {{ pinnedIds.length }}/{{ PROFILE_MAX_PINNED }}
      </span>
    </div>
    <div class="max-h-40 space-y-1 overflow-y-auto pr-1">
      <button
        v-for="entry in pinOptions"
        :key="entry.id"
        type="button"
        class="border-line-subtle flex w-full items-center gap-2 rounded-md border px-2.5 py-1.5 text-left text-xs transition-colors"
        :class="
          isPinned(entry.id)
            ? 'border-primary-400 bg-primary-900/20 light:text-surface-50 text-white'
            : 'bg-surface-950/60 text-surface-300 hover:bg-state-hover'
        "
        :disabled="!isPinned(entry.id) && pinnedIds.length >= PROFILE_MAX_PINNED"
        @click="togglePin(entry.id)"
      >
        <img
          v-if="entry.imageLink"
          :src="entry.imageLink"
          alt=""
          class="h-5 w-5 shrink-0 object-contain"
        />
        <span class="font-ui min-w-0 flex-1 truncate">{{ entry.name }}</span>
        <UIcon
          :name="isPinned(entry.id) ? 'i-lucide-pin' : 'i-lucide-plus'"
          class="h-3.5 w-3.5 shrink-0"
        />
      </button>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { PROFILE_MAX_PINNED } from '@/features/profile/profileCustomization';
  import type { Achievement } from '@/types/achievement';
  const props = defineProps<{
    pinnedIds: readonly string[];
    earnedAchievements: readonly Achievement[];
  }>();
  const emit = defineEmits<{ update: [ids: string[]] }>();
  const { t } = useI18n({ useScope: 'global' });
  const pinOptions = computed(() => {
    const earnedIds = new Set(props.earnedAchievements.map((entry) => entry.id));
    const missingPins = props.pinnedIds
      .filter((id) => !earnedIds.has(id))
      .map((id) => ({ id, name: id, imageLink: undefined }));
    return [...missingPins, ...props.earnedAchievements];
  });
  const isPinned = (id: string) => props.pinnedIds.includes(id);
  const togglePin = (id: string) => {
    const next = isPinned(id)
      ? props.pinnedIds.filter((item) => item !== id)
      : [...props.pinnedIds, id].slice(0, PROFILE_MAX_PINNED);
    emit('update', next);
  };
</script>
