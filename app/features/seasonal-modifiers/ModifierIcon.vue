<template>
  <span
    aria-hidden="true"
    class="light:mix-blend-multiply flex size-12 shrink-0 items-center justify-center mix-blend-screen"
  >
    <img
      v-if="!failed"
      :src="art.src"
      alt=""
      class="light:invert size-full object-contain brightness-100 grayscale"
      loading="lazy"
      @error="failed = true"
    />
    <UIcon v-else :name="art.symbol" class="size-7" />
  </span>
</template>
<script setup lang="ts">
  import { modifierArt } from '@/features/seasonal-modifiers/modifierArt';
  const props = defineProps<{ id: string }>();
  const art = computed(() => modifierArt(props.id));
  const failed = ref(false);
  watch(
    () => props.id,
    () => {
      failed.value = false;
    }
  );
</script>
