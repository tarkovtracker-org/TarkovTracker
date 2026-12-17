<template>
  <div class="space-y-4">
    <GenericCard
      icon="i-heroicons-video-camera"
      icon-color="primary"
      highlight-color="primary"
      :fill-height="false"
      :title="t('common.streamer_tools', 'Streamer Tools')"
      title-classes="text-lg font-semibold"
    >
      <template #title-right>
        <UButton
          icon="i-mdi-account-box-outline"
          color="neutral"
          variant="soft"
          size="xs"
          to="/account"
        >
          {{ t('streamer_tools.manage_sharing', 'Manage Sharing') }}
        </UButton>
      </template>
      <template #content>
        <p class="text-surface-300 px-4 py-4 text-sm">
          {{
            t(
              'streamer_tools.subtitle',
              'Generate browser-source links for OBS, Streamlabs Desktop, XSplit, and vMix to show live Kappa progress.'
            )
          }}
        </p>
      </template>
    </GenericCard>
    <LoginRequiredAlert
      v-if="!isLoggedIn"
      :title="
        t(
          'streamer_tools.login_required',
          'Log in to generate personalized streamer overlay links.'
        )
      "
      redirect-path="/settings#streamer-tools"
    />
    <template v-else>
      <UAlert
        v-if="!isModePublic"
        icon="i-mdi-alert-outline"
        color="warning"
        variant="soft"
        :title="
          t(
            'streamer_tools.mode_private',
            'This game mode is private. Public sharing must be enabled for browser-source links to work.'
          )
        "
      >
        <template #description>
          <div class="mt-2">
            <UButton icon="i-mdi-account-cog" color="warning" variant="solid" to="/account">
              {{ t('streamer_tools.open_account_settings', 'Open Account Settings') }}
            </UButton>
          </div>
        </template>
      </UAlert>
      <UAlert
        v-if="visibilityError"
        icon="i-mdi-alert-circle"
        color="error"
        variant="soft"
        :title="visibilityError"
      />
      <GenericCard
        icon="i-mdi-tune-variant"
        highlight-color="primary"
        :fill-height="false"
        :title="t('streamer_tools.content_title', 'Content')"
        title-classes="text-lg font-semibold"
      >
        <template #content>
          <div class="space-y-4 p-4">
            <article class="space-y-2">
              <p
                :id="modeGroupLabelId"
                class="text-surface-300 text-xs font-semibold tracking-wider uppercase"
              >
                {{ t('streamer_tools.mode_label', 'Game Mode') }}
              </p>
              <div
                role="radiogroup"
                :aria-labelledby="modeGroupLabelId"
                class="border-line flex rounded-md border p-1"
              >
                <button
                  type="button"
                  role="radio"
                  :aria-checked="selectedMode === GAME_MODES.PVP"
                  class="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded px-1.5 py-2 text-sm font-semibold transition-colors sm:flex-row sm:gap-1"
                  :class="modeButtonClass(GAME_MODES.PVP, selectedMode)"
                  @click="selectedMode = GAME_MODES.PVP"
                >
                  <GameModeBadge :mode="GAME_MODES.PVP" class="-my-1" />
                  <span
                    class="flex min-h-8 min-w-0 items-center text-center leading-tight wrap-anywhere sm:min-h-0"
                  >
                    {{ t('common.pvp', 'PvP') }}
                  </span>
                </button>
                <button
                  type="button"
                  role="radio"
                  :aria-checked="selectedMode === GAME_MODES.PVE"
                  class="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded px-1.5 py-2 text-sm font-semibold transition-colors sm:flex-row sm:gap-1"
                  :class="modeButtonClass(GAME_MODES.PVE, selectedMode)"
                  @click="selectedMode = GAME_MODES.PVE"
                >
                  <GameModeBadge :mode="GAME_MODES.PVE" class="-my-1" />
                  <span
                    class="flex min-h-8 min-w-0 items-center text-center leading-tight wrap-anywhere sm:min-h-0"
                  >
                    {{ t('common.pve', 'PvE') }}
                  </span>
                </button>
                <button
                  type="button"
                  role="radio"
                  :aria-checked="selectedMode === GAME_MODES.SEASONAL"
                  class="flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded px-1.5 py-2 text-sm font-semibold transition-colors sm:flex-row sm:gap-1"
                  :class="modeButtonClass(GAME_MODES.SEASONAL, selectedMode)"
                  @click="selectedMode = GAME_MODES.SEASONAL"
                >
                  <GameModeBadge :mode="GAME_MODES.SEASONAL" class="-my-1" />
                  <span
                    class="flex min-h-8 min-w-0 items-center text-center leading-tight wrap-anywhere sm:min-h-0"
                  >
                    {{ t('common.seasonal_pvp', 'Seasonal PvP') }}
                  </span>
                </button>
              </div>
            </article>
            <article class="space-y-2">
              <p
                :id="metricGroupLabelId"
                class="text-surface-300 text-xs font-semibold tracking-wider uppercase"
              >
                {{ t('streamer_tools.metric_label', 'Widget') }}
              </p>
              <div
                role="radiogroup"
                :aria-labelledby="metricGroupLabelId"
                class="grid gap-3 sm:grid-cols-3"
              >
                <button
                  v-for="option in metricOptions"
                  :key="option.value"
                  type="button"
                  role="radio"
                  :aria-checked="selectedMetric === option.value"
                  class="rounded-md border px-3 py-2 text-left transition-colors"
                  :class="metricOptionClass(selectedMetric === option.value)"
                  @click="selectedMetric = option.value"
                >
                  <div class="text-sm font-semibold">{{ option.label }}</div>
                  <div class="text-surface-400 text-xs">{{ option.description }}</div>
                </button>
              </div>
            </article>
          </div>
        </template>
      </GenericCard>
      <StreamerToolsAppearanceCard :editor="streamerTools" :field-ids="appearanceFieldIds" />
      <GenericCard
        v-if="isModePublic"
        icon="i-mdi-monitor-eye"
        highlight-color="kappa"
        :fill-height="false"
        :title="t('streamer_tools.your_overlay_title', 'Your Overlay')"
        title-classes="text-lg font-semibold"
      >
        <template #content>
          <div class="space-y-4 p-4">
            <article class="space-y-2">
              <div class="flex items-center justify-between">
                <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
                  {{ t('streamer_tools.preview', 'Preview') }}
                </p>
                <span class="text-surface-500 text-xs">
                  {{ previewDimensionLabel }}
                </span>
              </div>
              <div
                class="border-line relative overflow-hidden rounded-lg border"
                :class="previewFrame.frameClass"
              >
                <div
                  v-if="!isSelfContained"
                  class="absolute inset-0"
                  :style="{
                    backgroundImage:
                      'linear-gradient(45deg, var(--color-checker-dark) 25%, transparent 25%), linear-gradient(-45deg, var(--color-checker-dark) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, var(--color-checker-dark) 75%), linear-gradient(-45deg, transparent 75%, var(--color-checker-dark) 75%)',
                    backgroundSize: '20px 20px',
                    backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0',
                    backgroundColor: 'var(--color-checker-bg)',
                  }"
                />
                <iframe
                  :src="overlayUrl"
                  class="relative w-full border-0"
                  :class="previewFrame.iframeClass"
                  :style="previewFrame.iframeStyle"
                  loading="lazy"
                  :title="t('streamer_tools.preview_title', 'Streamer overlay preview')"
                ></iframe>
              </div>
              <p class="text-surface-500 text-xs">
                {{ previewHelpText }}
              </p>
            </article>
            <article class="space-y-2">
              <p class="text-surface-300 text-xs font-semibold tracking-wider uppercase">
                {{ t('streamer_tools.browser_source_url', 'Browser Source URL') }}
              </p>
              <div class="flex flex-col gap-2 sm:flex-row">
                <UInput :model-value="overlayUrl" readonly class="flex-1" />
                <UButton
                  icon="i-mdi-content-copy"
                  color="primary"
                  variant="solid"
                  class="sm:w-36 sm:justify-center"
                  @click="copyOverlayUrl"
                >
                  {{ t('streamer_tools.copy_link', 'Copy Link') }}
                </UButton>
              </div>
            </article>
            <div class="flex flex-wrap gap-2">
              <UButton
                :to="overlayUrl"
                target="_blank"
                rel="noopener"
                icon="i-mdi-open-in-new"
                color="neutral"
                variant="soft"
                size="sm"
                :disabled="!overlayUrl"
              >
                {{ t('streamer_tools.open_overlay', 'Open Overlay') }}
              </UButton>
              <UButton
                :to="apiUrl"
                target="_blank"
                rel="noopener"
                icon="i-mdi-api"
                color="neutral"
                variant="soft"
                size="sm"
                :disabled="!apiUrl"
              >
                {{ t('streamer_tools.open_json', 'Open JSON') }}
              </UButton>
            </div>
          </div>
        </template>
      </GenericCard>
      <GenericCard
        icon="i-mdi-broadcast"
        highlight-color="info"
        :fill-height="false"
        :title="t('streamer_tools.setup_title', 'Platform Setup')"
        :subtitle="
          t(
            'streamer_tools.setup_subtitle',
            'Browser-source settings that align with OBS and major streaming tools.'
          )
        "
      >
        <template #content>
          <div class="space-y-4 p-4">
            <div class="bg-surface-900 border-line rounded-md border p-4">
              <div class="flex items-center gap-2">
                <UIcon name="i-mdi-information-outline" class="text-primary-400 shrink-0" />
                <p class="text-surface-200 text-sm font-semibold">
                  {{ setupModeCopy.title }}
                </p>
              </div>
              <p class="text-surface-400 mt-2 text-sm">
                {{ setupModeCopy.description }}
              </p>
            </div>
            <details open class="text-sm">
              <summary class="text-surface-300 cursor-pointer text-sm font-semibold select-none">
                {{ t('streamer_tools.platform_obs', 'OBS Studio / Streamlabs Desktop') }}
              </summary>
              <ol class="text-surface-400 mt-3 list-inside list-decimal space-y-2 pl-1">
                <li>
                  {{
                    t(
                      'streamer_tools.obs_step_1',
                      'In your scene, click + under Sources and select Browser.'
                    )
                  }}
                </li>
                <li>
                  {{
                    t(
                      'streamer_tools.obs_step_2',
                      'Paste the Browser Source URL from above into the URL field.'
                    )
                  }}
                </li>
                <li>
                  <span>
                    {{ t('streamer_tools.obs_step_3_prefix', 'Set Width and Height to') }}
                  </span>
                  <span class="text-primary-300 font-semibold">
                    {{ ` ${recommendedWidth} × ${recommendedHeight}` }}
                  </span>
                  <span class="text-surface-500">
                    {{ ' ' + setupModeCopy.sizeNote }}
                  </span>
                </li>
                <li>
                  {{ setupModeCopy.positionStep }}
                </li>
                <li>
                  {{
                    t(
                      'streamer_tools.obs_step_5',
                      'Recommended: check "Shutdown source when not visible" and "Refresh browser when scene becomes active".'
                    )
                  }}
                </li>
              </ol>
            </details>
            <details class="text-sm">
              <summary class="text-surface-300 cursor-pointer text-sm font-semibold select-none">
                {{ t('streamer_tools.platform_xsplit', 'XSplit / vMix') }}
              </summary>
              <ol class="text-surface-400 mt-3 list-inside list-decimal space-y-2 pl-1">
                <li>
                  {{ t('streamer_tools.xsplit_step_1', 'Add a Webpage / Browser input source.') }}
                </li>
                <li>
                  {{
                    t('streamer_tools.xsplit_step_2', 'Paste the Browser Source URL from above.')
                  }}
                </li>
                <li>
                  <span>
                    {{ t('streamer_tools.obs_step_3_prefix', 'Set Width and Height to') }}
                  </span>
                  <span class="text-primary-300 font-semibold">
                    {{ ` ${recommendedWidth} × ${recommendedHeight}` }}
                  </span>
                </li>
                <li>
                  {{
                    t(
                      'streamer_tools.xsplit_step_4',
                      'Ensure transparency is enabled in the source properties.'
                    )
                  }}
                </li>
              </ol>
            </details>
            <div
              class="light:bg-warning-100 rounded-md border border-amber-500/30 bg-amber-950/30 px-3 py-2"
            >
              <div class="flex gap-2">
                <UIcon
                  name="i-mdi-alert-outline"
                  class="light:text-warning-900 mt-0.5 shrink-0 text-amber-400"
                />
                <div class="space-y-1">
                  <p class="light:text-warning-900 text-xs font-semibold text-amber-300">
                    {{
                      t(
                        'streamer_tools.setup_scaling_warning_title',
                        'Avoid resizing the source in OBS'
                      )
                    }}
                  </p>
                  <p class="light:text-warning-900 text-xs text-amber-400/80">
                    {{
                      t(
                        'streamer_tools.setup_scaling_warning',
                        'Dragging the source handles to make it larger in OBS will stretch the image and cause heavy blur. To change the widget size, use the Resolution, Text Size, or Custom Scale settings on this page instead — the overlay re-renders at native quality.'
                      )
                    }}
                  </p>
                </div>
              </div>
            </div>
            <div class="bg-surface-900/60 border-line-subtle rounded-md border px-3 py-2">
              <p class="text-surface-500 text-xs">
                {{
                  t(
                    'streamer_tools.setup_transparency_note',
                    'The overlay background is transparent by default. No Custom CSS or color-key filters are needed — OBS and Streamlabs support transparent browser sources natively.'
                  )
                }}
              </p>
            </div>
          </div>
        </template>
      </GenericCard>
    </template>
  </div>
</template>
<script setup lang="ts">
  import GameModeBadge from '@/components/GameModeBadge.vue';
  import LoginRequiredAlert from '@/components/ui/LoginRequiredAlert.vue';
  import { writeToClipboard } from '@/composables/useCopyToClipboard';
  import { useStreamerToolsOverlay } from '@/features/streamer-tools/composables/useStreamerToolsOverlay';
  import {
    describePreviewFrame,
    metricOptionClass,
    modeButtonClass,
  } from '@/features/streamer-tools/overlayView';
  import StreamerToolsAppearanceCard from '@/features/streamer-tools/StreamerToolsAppearanceCard.vue';
  const { t } = useI18n({ useScope: 'global' });
  const toast = useToast();
  const streamerTools = useStreamerToolsOverlay();
  const {
    selectedMode,
    selectedMetric,
    metricOptions,
    isSelfContained,
    isLoggedIn,
    isModePublic,
    visibilityError,
    overlayUrl,
    apiUrl,
    recommendedWidth,
    recommendedHeight,
    previewDimensionLabel,
    selfContainedPreviewHeight,
    previewHelpText,
  } = streamerTools;
  const modeGroupLabelId = useId();
  const metricGroupLabelId = useId();
  // Created here, after the radio group ids, so every id keeps its place in the panel's sequence.
  const appearanceFieldIds = {
    customAccentColor: useId(),
    customBackgroundColor: useId(),
    customBackgroundOpacity: useId(),
    customScalePercent: useId(),
    textColor: useId(),
    cardColor: useId(),
    cardOpacity: useId(),
    borderColor: useId(),
    borderOpacity: useId(),
    trackColor: useId(),
    trackOpacity: useId(),
  };
  const previewFrame = computed(() =>
    describePreviewFrame(isSelfContained.value, selfContainedPreviewHeight.value)
  );
  const setupModeCopy = computed(() =>
    isSelfContained.value
      ? {
          title: t(
            'streamer_tools.setup_mode_self_contained',
            'Self Contained mode — widget-sized source'
          ),
          description: t(
            'streamer_tools.setup_mode_self_contained_desc',
            'The browser source outputs only the widget. Drag and resize the source anywhere in your scene to position it.'
          ),
          sizeNote: t(
            'streamer_tools.obs_step_3_self_note',
            '(or any size that fits your layout).'
          ),
          positionStep: t(
            'streamer_tools.obs_step_4_self',
            'Drag the source to your desired position in the scene preview.'
          ),
        }
      : {
          title: t(
            'streamer_tools.setup_mode_canvas',
            'Scene Canvas mode — full-resolution source'
          ),
          description: t(
            'streamer_tools.setup_mode_canvas_desc',
            'The browser source fills your entire stream canvas. The widget is positioned automatically based on the Alignment setting above. Set the source dimensions to match your stream resolution.'
          ),
          sizeNote: t(
            'streamer_tools.obs_step_3_canvas_note',
            '(must match your stream resolution).'
          ),
          positionStep: t(
            'streamer_tools.obs_step_4_canvas',
            'Use Edit > Transform > Center on Screen (or Ctrl+D) to center the source in your scene.'
          ),
        }
  );
  const copyOverlayUrl = async () => {
    if (!isModePublic.value || !overlayUrl.value) return;
    const copied = await writeToClipboard(overlayUrl.value);
    toast.add({
      color: copied ? 'success' : 'error',
      title: copied
        ? t('streamer_tools.copy_success', 'Overlay URL copied')
        : t('streamer_tools.copy_failed', 'Failed to copy overlay URL'),
    });
  };
</script>
