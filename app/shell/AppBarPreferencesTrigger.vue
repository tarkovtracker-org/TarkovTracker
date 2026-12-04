<template>
  <AppTooltip :text="displayName || triggerLabel" :disabled="open">
    <UButton
      color="neutral"
      :variant="loggedIn ? 'outline' : 'ghost'"
      :aria-label="triggerLabel"
      :class="loggedIn ? 'xl:w-auto xl:min-w-0 xl:shrink xl:px-2.5' : ''"
      class="font-ui h-[34px] w-[34px] shrink-0 justify-center gap-1.5 rounded-md px-0 text-[13px]"
      data-testid="app-bar-preferences"
    >
      <template v-if="loggedIn">
        <img
          :src="avatarSrc"
          alt=""
          class="size-5 shrink-0 rounded-full"
          @error="$emit('avatarError')"
        />
        <span class="hidden max-w-24 min-w-0 truncate xl:inline" :title="displayName">
          {{ displayName }}
        </span>
        <UIcon
          name="i-lucide-chevron-down"
          class="text-surface-400 hidden size-3.5 shrink-0 xl:block"
        />
      </template>
      <UIcon v-else name="i-lucide-sliders-horizontal" class="size-4" />
    </UButton>
  </AppTooltip>
</template>
<script setup lang="ts">
  defineProps<{
    loggedIn: boolean;
    open: boolean;
    triggerLabel: string;
    displayName?: string;
    avatarSrc?: string;
  }>();
  defineEmits<{ avatarError: [] }>();
</script>
