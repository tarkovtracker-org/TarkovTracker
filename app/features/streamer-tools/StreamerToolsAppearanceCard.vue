<template>
  <GenericCard
    icon="i-mdi-palette-outline"
    highlight-color="accent"
    :fill-height="false"
    :title="t('common.appearance', 'Appearance')"
    title-classes="text-lg font-semibold"
  >
    <template #content>
      <details open class="p-4">
        <summary class="text-surface-300 cursor-pointer text-sm font-semibold select-none">
          {{ t('streamer_tools.customize_options', 'Customize overlay options') }}
        </summary>
        <div class="mt-3 flex justify-end">
          <UButton
            icon="i-mdi-restore"
            color="neutral"
            variant="soft"
            size="xs"
            @click="resetStreamerToolsSettings"
          >
            {{ t('streamer_tools.reset_defaults', 'Reset Defaults') }}
          </UButton>
        </div>
        <div class="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.layout_label', 'Layout') }}
            </p>
            <SelectMenuFixed v-model="selectedLayout" :items="layoutOptions" value-key="value" />
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.accent_label', 'Accent') }}
            </p>
            <SelectMenuFixed v-model="selectedAccent" :items="accentOptions" value-key="value" />
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.text_size', 'Text Size') }}
            </p>
            <SelectMenuFixed v-model="selectedSize" :items="sizeOptions" value-key="value" />
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.resolution_label', 'Resolution') }}
            </p>
            <SelectMenuFixed
              v-model="selectedResolution"
              :items="resolutionOptions"
              value-key="value"
            />
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.container_label', 'Container') }}
            </p>
            <SelectMenuFixed
              v-model="selectedContainer"
              :items="containerOptions"
              value-key="value"
            />
          </article>
          <article v-if="!isSelfContained" class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.align_label', 'Alignment') }}
            </p>
            <SelectMenuFixed v-model="selectedAlign" :items="alignOptions" value-key="value" />
          </article>
          <article v-if="isSelfContained" class="space-y-2 sm:col-span-2 lg:col-span-3">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('common.self_contained', 'Self Contained') }}
            </p>
            <p class="text-surface-400 text-xs">
              {{
                t(
                  'streamer_tools.self_contained_hint',
                  'Outputs only the widget bounds. Move the browser source in OBS/Streamlabs instead of changing overlay alignment.'
                )
              }}
            </p>
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.refresh_label', 'Refresh Interval') }}
            </p>
            <SelectMenuFixed v-model="intervalMs" :items="intervalOptions" value-key="value" />
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.background_label', 'Background') }}
            </p>
            <SelectMenuFixed
              v-model="selectedBackground"
              :items="backgroundOptions"
              value-key="value"
            />
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.font_label', 'Font') }}
            </p>
            <SelectMenuFixed v-model="selectedFont" :items="fontOptions" value-key="value" />
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.show_title', 'Show title') }}
            </p>
            <label
              class="border-line flex h-9 cursor-pointer items-center justify-between rounded-md border px-3"
            >
              <span class="text-surface-200 text-sm">
                {{ t('streamer_tools.show_title', 'Show title') }}
              </span>
              <USwitch v-model="showTitle" />
            </label>
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.show_percent', 'Show percent') }}
            </p>
            <label
              class="border-line flex h-9 cursor-pointer items-center justify-between rounded-md border px-3"
            >
              <span class="text-surface-200 text-sm">
                {{ t('streamer_tools.show_percent', 'Show percent') }}
              </span>
              <USwitch v-model="showPercent" />
            </label>
          </article>
          <article class="space-y-2">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.show_remaining', 'Show remaining') }}
            </p>
            <label
              class="border-line flex h-9 cursor-pointer items-center justify-between rounded-md border px-3"
            >
              <span class="text-surface-200 text-sm">
                {{ t('streamer_tools.show_remaining', 'Show remaining') }}
              </span>
              <USwitch v-model="showRemaining" />
            </label>
          </article>
          <article class="space-y-2 sm:col-span-2 lg:col-span-3">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.custom_label', 'Custom Label') }}
            </p>
            <UInput
              v-model="customLabel"
              :placeholder="
                t('streamer_tools.custom_label_placeholder', 'Optional title for your overlay')
              "
              :maxlength="60"
            />
          </article>
          <article v-if="isCustomAccent" class="space-y-2">
            <label
              :for="fieldIds.customAccentColor"
              class="text-surface-300 block text-xs font-semibold tracking-wider uppercase"
            >
              {{ t('streamer_tools.custom_accent', 'Custom Accent') }}
            </label>
            <input
              :id="fieldIds.customAccentColor"
              v-model="customAccentColor"
              type="color"
              class="border-surface-700 bg-surface-850 h-9 w-full cursor-pointer rounded border px-1"
            />
          </article>
          <article v-if="isCustomBackground" class="space-y-2 sm:col-span-2 lg:col-span-3">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.custom_background', 'Custom Background') }}
            </p>
            <div class="grid gap-4 sm:grid-cols-2">
              <div class="space-y-1">
                <label
                  :for="fieldIds.customBackgroundColor"
                  class="text-surface-200 block text-xs font-medium"
                >
                  {{ t('streamer_tools.background_color', 'Color') }}
                </label>
                <input
                  :id="fieldIds.customBackgroundColor"
                  v-model="customBackgroundColor"
                  type="color"
                  class="border-surface-700 bg-surface-850 h-9 w-full cursor-pointer rounded border px-1"
                />
              </div>
              <div class="space-y-1">
                <label
                  :for="fieldIds.customBackgroundOpacity"
                  class="text-surface-200 block text-xs font-medium"
                >
                  {{
                    t('streamer_tools.background_opacity', 'Opacity') +
                    ` (${normalizedCustomBackgroundOpacity}%)`
                  }}
                </label>
                <input
                  :id="fieldIds.customBackgroundOpacity"
                  v-model.number="customBackgroundOpacity"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  class="accent-primary-500 mt-2 w-full"
                />
              </div>
            </div>
          </article>
          <article v-if="isCustomResolution" class="space-y-2 sm:col-span-2 lg:col-span-3">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('common.custom_scale', 'Custom Scale') }}
            </p>
            <div class="max-w-sm space-y-1">
              <label
                :for="fieldIds.customScalePercent"
                class="text-surface-200 block text-xs font-medium"
              >
                {{
                  t('streamer_tools.custom_scale_percent', 'Scale') +
                  ` (${normalizedCustomScalePercent}%)`
                }}
              </label>
              <input
                :id="fieldIds.customScalePercent"
                v-model.number="customScalePercent"
                type="range"
                min="50"
                max="250"
                step="1"
                class="accent-primary-500 w-full"
              />
            </div>
          </article>
          <article class="space-y-4 sm:col-span-2 lg:col-span-3">
            <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
              {{ t('streamer_tools.colors_label', 'Colors') }}
            </p>
            <div class="border-surface-700 space-y-4 rounded-lg border p-3">
              <p class="text-surface-400 text-[11px] font-semibold tracking-wider uppercase">
                {{ t('streamer_tools.colors_text', 'Text') }}
              </p>
              <div class="space-y-1">
                <label :for="fieldIds.textColor" class="text-surface-200 block text-xs font-medium">
                  {{ t('streamer_tools.text_color', 'Text Color') }}
                </label>
                <input
                  :id="fieldIds.textColor"
                  v-model="textColor"
                  type="color"
                  class="border-surface-700 bg-surface-850 h-9 w-full max-w-xs cursor-pointer rounded border px-1"
                />
              </div>
            </div>
            <div class="border-surface-700 space-y-4 rounded-lg border p-3">
              <p class="text-surface-400 text-[11px] font-semibold tracking-wider uppercase">
                {{ t('streamer_tools.colors_card', 'Card') }}
              </p>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="space-y-1">
                  <label
                    :for="fieldIds.cardColor"
                    class="text-surface-200 block text-xs font-medium"
                  >
                    {{ t('streamer_tools.card_color', 'Card Color') }}
                  </label>
                  <input
                    :id="fieldIds.cardColor"
                    v-model="cardColor"
                    type="color"
                    class="border-surface-700 bg-surface-850 h-9 w-full cursor-pointer rounded border px-1"
                  />
                </div>
                <div class="space-y-1">
                  <label
                    :for="fieldIds.cardOpacity"
                    class="text-surface-200 block text-xs font-medium"
                  >
                    {{
                      t('streamer_tools.card_opacity', 'Card Opacity') +
                      ` (${normalizedCardOpacity}%)`
                    }}
                  </label>
                  <input
                    :id="fieldIds.cardOpacity"
                    v-model.number="cardOpacity"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    class="accent-primary-500 mt-2 w-full"
                  />
                </div>
              </div>
            </div>
            <div class="border-surface-700 space-y-4 rounded-lg border p-3">
              <p class="text-surface-400 text-[11px] font-semibold tracking-wider uppercase">
                {{ t('streamer_tools.colors_border', 'Border') }}
              </p>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="space-y-1">
                  <label
                    :for="fieldIds.borderColor"
                    class="text-surface-200 block text-xs font-medium"
                  >
                    {{ t('streamer_tools.border_color', 'Border Color') }}
                  </label>
                  <input
                    :id="fieldIds.borderColor"
                    v-model="borderColor"
                    type="color"
                    class="border-surface-700 bg-surface-850 h-9 w-full cursor-pointer rounded border px-1"
                  />
                </div>
                <div class="space-y-1">
                  <label
                    :for="fieldIds.borderOpacity"
                    class="text-surface-200 block text-xs font-medium"
                  >
                    {{
                      t('streamer_tools.border_opacity', 'Border Opacity') +
                      ` (${normalizedBorderOpacity}%)`
                    }}
                  </label>
                  <input
                    :id="fieldIds.borderOpacity"
                    v-model.number="borderOpacity"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    class="accent-primary-500 mt-2 w-full"
                  />
                </div>
              </div>
            </div>
            <div class="border-surface-700 space-y-4 rounded-lg border p-3">
              <p class="text-surface-400 text-[11px] font-semibold tracking-wider uppercase">
                {{ t('common.progress_track', 'Progress Track') }}
              </p>
              <div class="grid gap-4 sm:grid-cols-2">
                <div class="space-y-1">
                  <label
                    :for="fieldIds.trackColor"
                    class="text-surface-200 block text-xs font-medium"
                  >
                    {{ t('common.progress_track', 'Progress Track') }}
                  </label>
                  <input
                    :id="fieldIds.trackColor"
                    v-model="trackColor"
                    type="color"
                    class="border-surface-700 bg-surface-850 h-9 w-full cursor-pointer rounded border px-1"
                  />
                </div>
                <div class="space-y-1">
                  <label
                    :for="fieldIds.trackOpacity"
                    class="text-surface-200 block text-xs font-medium"
                  >
                    {{
                      t('streamer_tools.track_opacity', 'Track Opacity') +
                      ` (${normalizedTrackOpacity}%)`
                    }}
                  </label>
                  <input
                    :id="fieldIds.trackOpacity"
                    v-model.number="trackOpacity"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    class="accent-primary-500 mt-2 w-full"
                  />
                </div>
              </div>
            </div>
          </article>
        </div>
      </details>
    </template>
  </GenericCard>
</template>
<script setup lang="ts">
  import type { StreamerToolsOverlay } from '@/features/streamer-tools/composables/useStreamerToolsOverlay';
  type AppearanceFieldId =
    | 'borderColor'
    | 'borderOpacity'
    | 'cardColor'
    | 'cardOpacity'
    | 'customAccentColor'
    | 'customBackgroundColor'
    | 'customBackgroundOpacity'
    | 'customScalePercent'
    | 'textColor'
    | 'trackColor'
    | 'trackOpacity';
  const { editor, fieldIds } = defineProps<{
    /** The panel's overlay editor; this card edits its appearance settings. */
    editor: StreamerToolsOverlay;
    /** Input ids, created by the panel so they keep their place in its id sequence. */
    fieldIds: Record<AppearanceFieldId, string>;
  }>();
  const { t } = useI18n({ useScope: 'global' });
  const toast = useToast();
  const {
    selectedLayout,
    selectedAccent,
    selectedSize,
    selectedResolution,
    selectedContainer,
    selectedAlign,
    intervalMs,
    selectedBackground,
    selectedFont,
    showTitle,
    showPercent,
    showRemaining,
    customLabel,
    customAccentColor,
    customBackgroundColor,
    customBackgroundOpacity,
    customScalePercent,
    textColor,
    cardColor,
    cardOpacity,
    borderColor,
    borderOpacity,
    trackColor,
    trackOpacity,
  } = editor;
  const {
    layoutOptions,
    accentOptions,
    sizeOptions,
    resolutionOptions,
    containerOptions,
    alignOptions,
    intervalOptions,
    backgroundOptions,
    fontOptions,
    isSelfContained,
    isCustomAccent,
    isCustomBackground,
    isCustomResolution,
    normalizedCustomBackgroundOpacity,
    normalizedCustomScalePercent,
    normalizedCardOpacity,
    normalizedBorderOpacity,
    normalizedTrackOpacity,
    resetSettings,
  } = editor;
  const resetStreamerToolsSettings = () => {
    resetSettings();
    toast.add({
      color: 'neutral',
      title: t('streamer_tools.settings_reset', 'Streamer settings reset'),
    });
  };
</script>
