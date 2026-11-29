<template>
  <div>
    <UButton
      color="neutral"
      variant="ghost"
      icon="i-lucide-languages"
      block
      class="justify-start"
      :aria-expanded="showLocales"
      :aria-controls="localeListId"
      @click="showLocales = !showLocales"
    >
      {{ t('settings.locale') }}
      <span class="text-surface-400 ms-auto min-w-0 truncate">
        {{ getLocaleNativeName(locale) }}
      </span>
      <UIcon
        :name="showLocales ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
        class="size-3.5 shrink-0"
      />
    </UButton>
    <div
      v-show="showLocales"
      :id="localeListId"
      class="border-surface-700/60 mt-1 grid max-h-48 overflow-y-auto rounded-lg border p-1"
      :aria-busy="pending"
    >
      <UButton
        v-for="code in availableLocales"
        :key="code"
        color="neutral"
        variant="ghost"
        size="sm"
        :disabled="isDisabled(code)"
        :aria-pressed="code === locale"
        class="justify-between"
        @click="selectLocale(code)"
      >
        {{ getLocaleNativeName(code) }}
        <UIcon v-if="code === locale" name="i-lucide-check" class="size-4" />
      </UButton>
    </div>
    <p v-if="status" class="text-surface-400 mt-1 px-2 text-xs" role="status">
      {{ status }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import { useLocaleSwitch } from '@/composables/useLocaleSwitch';
  import { getLocaleNativeName } from '@/utils/locales';
  const { t } = useI18n({ useScope: 'global' });
  const { locale, availableLocales, pending, status, isDisabled, selectLocale } = useLocaleSwitch();
  const showLocales = ref(false);
  const localeListId = useId();
</script>
