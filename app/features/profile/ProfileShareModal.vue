<template>
  <UModal
    :open="open"
    :title="t('page.profile.share_modal_title')"
    :description="t('page.profile.share_modal_subtitle')"
    :ui="{ content: 'max-w-2xl' }"
    @update:open="emit('update:open', $event)"
  >
    <template #body>
      <div class="space-y-4">
        <div class="bg-surface-950 border-line overflow-hidden rounded-lg border">
          <img
            v-if="previewUrl"
            :src="previewUrl"
            :alt="cardPayload.displayName"
            class="aspect-2/1 w-full object-contain"
          />
          <div v-else class="flex aspect-2/1 items-center justify-center">
            <UIcon name="i-mdi-loading" class="text-surface-400 h-6 w-6 animate-spin" />
          </div>
        </div>
        <div v-if="canShareProfile" class="space-y-1.5">
          <span class="font-ui text-surface-300 text-xs font-medium">
            {{ t('page.profile.share_link_label') }}
          </span>
          <div class="flex items-center gap-2">
            <UInput :model-value="shareUrl" readonly class="min-w-0 flex-1 font-mono text-xs" />
            <UButton icon="i-mdi-link-variant" color="primary" size="sm" @click="emit('copyLink')">
              {{ t('page.profile.copy_profile_link') }}
            </UButton>
          </div>
        </div>
        <div
          v-else-if="shareIsPrivate"
          class="bg-surface-950/60 border-line text-surface-300 rounded-lg border p-3 text-xs"
        >
          {{ t('page.profile.share_private_intro', 'This mode is private. Enable sharing in ') }}
          <NuxtLink
            to="/settings#account"
            class="text-primary-300 hover:text-primary-200 light:text-primary-700 underline underline-offset-2"
          >
            {{ t('page.profile.account_settings_link', 'Account Settings') }}
          </NuxtLink>
          {{ t('page.profile.share_private_outro', ' to make this link public.') }}
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap items-center justify-between gap-2">
        <UButton
          icon="i-mdi-content-copy"
          color="neutral"
          variant="soft"
          size="sm"
          @click="emit('copySnapshot')"
        >
          {{ t('page.profile.copy_snapshot', 'Copy Snapshot') }}
        </UButton>
        <div class="flex items-center gap-2">
          <UButton
            icon="i-lucide-download"
            color="neutral"
            variant="soft"
            size="sm"
            :disabled="!cardBlob"
            @click="downloadCard"
          >
            {{ t('page.profile.download_card_png') }}
          </UButton>
          <UButton
            icon="i-lucide-image"
            color="primary"
            size="sm"
            :disabled="!cardBlob"
            @click="copyCard"
          >
            {{ t('page.profile.copy_card_image') }}
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
<script setup lang="ts">
  import {
    copyOperatorCardImage,
    downloadOperatorCard,
    renderOperatorCardBlob,
    type OperatorCardPayload,
  } from '@/features/profile/profileCardCanvas';
  const props = defineProps<{
    open: boolean;
    canShareProfile: boolean;
    shareIsPrivate: boolean;
    shareUrl: string;
    cardPayload: OperatorCardPayload;
  }>();
  const emit = defineEmits<{
    'update:open': [value: boolean];
    copyLink: [];
    copySnapshot: [];
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const toast = useToast();
  const cardBlob = shallowRef<Blob | null>(null);
  const previewUrl = ref<string | null>(null);
  let renderVersion = 0;
  const revokePreview = () => {
    if (previewUrl.value) URL.revokeObjectURL(previewUrl.value);
    previewUrl.value = null;
  };
  const renderPreview = async () => {
    const version = ++renderVersion;
    const blob = await renderOperatorCardBlob(props.cardPayload);
    if (version !== renderVersion || !props.open) return;
    revokePreview();
    cardBlob.value = blob;
    if (blob) previewUrl.value = URL.createObjectURL(blob);
  };
  watch(
    () => [props.open, props.cardPayload] as const,
    ([isOpen]) => {
      if (isOpen) {
        void renderPreview();
        return;
      }
      renderVersion += 1;
      cardBlob.value = null;
      revokePreview();
    },
    { immediate: true }
  );
  onBeforeUnmount(() => {
    renderVersion += 1;
    revokePreview();
  });
  const downloadCard = () => {
    if (!cardBlob.value) return;
    downloadOperatorCard(cardBlob.value, `${props.cardPayload.displayName || 'operator'}-card.png`);
  };
  const copyCard = async () => {
    if (!cardBlob.value) return;
    const outcome = await copyOperatorCardImage(cardBlob.value);
    toast.add({
      title:
        outcome === 'copied' ? t('page.profile.card_copied') : t('page.profile.card_downloaded'),
      icon: 'i-lucide-image',
    });
  };
</script>
