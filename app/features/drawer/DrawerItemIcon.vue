<template>
  <div :class="['flex shrink-0 items-center justify-center', sizeClass]">
    <NuxtImg
      v-if="avatar"
      :src="avatar"
      :alt="avatarAlt ?? ''"
      class="size-5 rounded-full"
      width="20"
      height="20"
    />
    <img
      v-else-if="iconSrc"
      :src="iconSrc"
      alt=""
      width="20"
      height="20"
      class="light:invert size-5 object-contain"
      :class="colorClass"
    />
    <UIcon
      v-else-if="icon?.startsWith('i-')"
      :name="icon"
      class="size-5 transition-colors"
      :class="colorClass"
    />
    <span v-else :class="[iconClass, colorClass]" />
  </div>
</template>
<script setup lang="ts">
  const props = defineProps<{
    icon?: string;
    iconSrc?: string;
    avatar?: string | null;
    avatarAlt?: string;
    colorClass?: string;
    hasMargin?: boolean;
  }>();
  const sizeClass = computed(() => (props.hasMargin ? 'mr-3 w-5' : 'w-5'));
  const iconClass = computed(() => {
    if (!props.icon) {
      return ['mdi', 'mdi-help-circle', 'text-2xl'];
    }
    return ['mdi', props.icon, 'text-2xl'];
  });
</script>
