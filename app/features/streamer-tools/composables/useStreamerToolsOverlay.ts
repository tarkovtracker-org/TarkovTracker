import {
  DEFAULT_STREAMER_TOOLS_SETTINGS,
  normalizeEditedStreamerToolsSettings,
  sanitizeStreamerToolsSettings,
  usePersistedStreamerToolsSettings,
  type OverlayAccent,
  type OverlayAlign,
  type OverlayBackground,
  type OverlayContainer,
  type OverlayFont,
  type OverlayLayout,
  type OverlayMetric,
  type OverlayResolution,
  type OverlaySize,
  type StreamerToolsSettings,
} from '@/features/streamer-tools/composables/useStreamerToolsSettings';
import {
  buildOverlayUrl,
  calculateSelfContainedPreviewHeight,
  hasCustomColorGroup,
  resolveConfiguredAppOrigin,
} from '@/features/streamer-tools/overlayView';
import { logger } from '@/utils/logger';
import {
  createProfileVisibility,
  fetchProfileVisibilityRows,
  isCurrentProfileVisibilityRequest,
  loadCurrentProfileVisibility,
} from '@/utils/profileVisibility';
interface IntervalOption {
  label: string;
  value: number;
}
interface MetricOption {
  description: string;
  label: string;
  value: OverlayMetric;
}
interface SelectOption<T extends string> {
  label: string;
  value: T;
}
export function useStreamerToolsOverlay() {
  const persistedSettings = usePersistedStreamerToolsSettings();
  const { t } = useI18n({ useScope: 'global' });
  const { $supabase } = useNuxtApp();
  const runtimeConfig = useRuntimeConfig();
  /** Editor state; every field below is a ref into it, starting from the saved settings. */
  const settings = reactive<StreamerToolsSettings>({ ...persistedSettings.value });
  const settingRefs = toRefs(settings);
  const {
    mode: selectedMode,
    metric: selectedMetric,
    layout: selectedLayout,
    accent: selectedAccent,
    size: selectedSize,
    align: selectedAlign,
    background: selectedBackground,
    container: selectedContainer,
    resolution: selectedResolution,
    font: selectedFont,
  } = settingRefs;
  const {
    intervalMs,
    customAccentColor,
    customBackgroundColor,
    customBackgroundOpacity,
    customScalePercent,
    showPercent,
    showRemaining,
    customLabel,
    showTitle,
    textColor,
    cardColor,
    cardOpacity,
    borderColor,
    borderOpacity,
    trackColor,
    trackOpacity,
  } = settingRefs;
  const intervalOptions = computed<IntervalOption[]>(() => [
    { label: t('streamer_tools.interval_60s', 'Every 60 seconds'), value: 60000 },
    { label: t('streamer_tools.interval_120s', 'Every 2 minutes'), value: 120000 },
    { label: t('streamer_tools.interval_300s', 'Every 5 minutes'), value: 300000 },
    { label: t('streamer_tools.interval_600s', 'Every 10 minutes'), value: 600000 },
  ]);
  const metricOptions = computed<MetricOption[]>(() => [
    {
      description: t(
        'streamer_tools.metric_tasks_desc',
        'Completed and remaining Kappa-required tasks.'
      ),
      label: t('common.kappa_tasks', 'Kappa Tasks'),
      value: 'tasks',
    },
    {
      description: t(
        'streamer_tools.metric_items_desc',
        'Collected and remaining Kappa task items.'
      ),
      label: t('streamer_tools.metric_items', 'Kappa Items'),
      value: 'items',
    },
    {
      description: t(
        'streamer_tools.metric_summary_desc',
        'Tasks and items in one overlay widget.'
      ),
      label: t('streamer_tools.metric_summary', 'Combined Summary'),
      value: 'summary',
    },
  ]);
  const layoutOptions = computed<SelectOption<OverlayLayout>[]>(() => [
    { label: t('streamer_tools.layout_card', 'Full Card'), value: 'card' },
    { label: t('streamer_tools.layout_minimal', 'Minimal Pill'), value: 'minimal' },
    { label: t('streamer_tools.layout_text', 'Text Only'), value: 'text' },
  ]);
  const accentOptions = computed<SelectOption<OverlayAccent>[]>(() => [
    { label: t('streamer_tools.accent_kappa', 'Red'), value: 'kappa' },
    { label: t('streamer_tools.accent_info', 'Cyan'), value: 'info' },
    { label: t('streamer_tools.accent_success', 'Green'), value: 'success' },
    { label: t('streamer_tools.accent_warning', 'Orange'), value: 'warning' },
    { label: t('streamer_tools.accent_custom', 'Custom'), value: 'custom' },
  ]);
  const sizeOptions = computed<SelectOption<OverlaySize>[]>(() => [
    { label: t('streamer_tools.size_sm', 'Small'), value: 'sm' },
    { label: t('streamer_tools.size_md', 'Medium'), value: 'md' },
    { label: t('streamer_tools.size_lg', 'Large'), value: 'lg' },
  ]);
  const resolutionOptions = computed<SelectOption<OverlayResolution>[]>(() => [
    { label: t('streamer_tools.resolution_1080', '1080p'), value: '1080p' },
    { label: t('streamer_tools.resolution_1440', '1440p'), value: '1440p' },
    { label: t('common.custom_scale', 'Custom Scale'), value: 'custom' },
  ]);
  const alignOptions = computed<SelectOption<OverlayAlign>[]>(() => [
    { label: t('streamer_tools.align_top_left', 'Top Left'), value: 'top-left' },
    { label: t('streamer_tools.align_top_center', 'Top Center'), value: 'top-center' },
    { label: t('streamer_tools.align_top_right', 'Top Right'), value: 'top-right' },
    { label: t('streamer_tools.align_center_left', 'Center Left'), value: 'center-left' },
    { label: t('streamer_tools.align_center', 'Center'), value: 'center' },
    { label: t('streamer_tools.align_center_right', 'Center Right'), value: 'center-right' },
    { label: t('streamer_tools.align_bottom_left', 'Bottom Left'), value: 'bottom-left' },
    { label: t('streamer_tools.align_bottom_center', 'Bottom Center'), value: 'bottom-center' },
    { label: t('streamer_tools.align_bottom_right', 'Bottom Right'), value: 'bottom-right' },
  ]);
  const backgroundOptions = computed<SelectOption<OverlayBackground>[]>(() => [
    { label: t('streamer_tools.background_transparent', 'Transparent'), value: 'transparent' },
    { label: t('streamer_tools.background_custom', 'Custom Color'), value: 'custom' },
  ]);
  const containerOptions = computed<SelectOption<OverlayContainer>[]>(() => [
    { label: t('streamer_tools.container_canvas', 'Scene Canvas'), value: 'canvas' },
    {
      label: t('common.self_contained', 'Self Contained'),
      value: 'self-contained',
    },
  ]);
  const fontOptions = computed<SelectOption<OverlayFont>[]>(() => [
    { label: 'Rajdhani', value: 'rajdhani' },
    { label: 'Inter', value: 'inter' },
    { label: 'Poppins', value: 'poppins' },
    { label: 'Oswald', value: 'oswald' },
    { label: 'Outfit', value: 'outfit' },
    { label: 'Roboto Mono', value: 'roboto-mono' },
  ]);
  const isCustomAccent = computed(() => selectedAccent.value === 'custom');
  const isCustomResolution = computed(() => selectedResolution.value === 'custom');
  const isCustomBackground = computed(() => selectedBackground.value === 'custom');
  const isSelfContained = computed(() => selectedContainer.value === 'self-contained');
  /** Edited values as the overlay link and saved settings use them. */
  const normalizedSettings = computed(() => normalizeEditedStreamerToolsSettings(settings));
  const normalizedCustomBackgroundOpacity = computed(
    () => normalizedSettings.value.customBackgroundOpacity
  );
  const normalizedCustomScalePercent = computed(() => normalizedSettings.value.customScalePercent);
  const normalizedCardOpacity = computed(() => normalizedSettings.value.cardOpacity);
  const normalizedBorderOpacity = computed(() => normalizedSettings.value.borderOpacity);
  const normalizedTrackOpacity = computed(() => normalizedSettings.value.trackOpacity);
  const isNonDefaultTextColor = computed(
    () => normalizedSettings.value.textColor !== DEFAULT_STREAMER_TOOLS_SETTINGS.textColor
  );
  const isNonDefaultCardColor = computed(() =>
    hasCustomColorGroup(normalizedSettings.value, 'card')
  );
  const isNonDefaultBorderColor = computed(() =>
    hasCustomColorGroup(normalizedSettings.value, 'border')
  );
  const isNonDefaultTrackColor = computed(() =>
    hasCustomColorGroup(normalizedSettings.value, 'track')
  );
  const isNonDefaultFont = computed(
    () => selectedFont.value !== DEFAULT_STREAMER_TOOLS_SETTINGS.font
  );
  const isLoggedIn = computed(() => Boolean($supabase.user.loggedIn && $supabase.user.id));
  const currentUserId = computed(() =>
    typeof $supabase.user.id === 'string' && $supabase.user.id.trim().length > 0
      ? $supabase.user.id
      : null
  );
  const modeVisibility = reactive(createProfileVisibility());
  const visibilityError = ref('');
  let modeVisibilityLoadId = 0;
  const loadModeVisibility = async () => {
    const requestId = ++modeVisibilityLoadId;
    Object.assign(modeVisibility, createProfileVisibility());
    visibilityError.value = '';
    const userId = currentUserId.value;
    if (!userId) return;
    const result = await loadCurrentProfileVisibility(
      () => fetchProfileVisibilityRows($supabase.client, userId),
      () =>
        isCurrentProfileVisibilityRequest(
          requestId,
          modeVisibilityLoadId,
          userId,
          currentUserId.value
        )
    );
    if (!result.current) return;
    if (!result.error) Object.assign(modeVisibility, result.visibility);
    else {
      visibilityError.value = t(
        'settings.profile_sharing.load_failed',
        'Unable to load sharing settings.'
      );
      logger.error('[StreamerToolsOverlay] Failed to load profile visibility:', {
        error: result.error,
        userId,
      });
    }
  };
  const isModePublic = computed(() => modeVisibility[selectedMode.value] === true);
  watch(currentUserId, () => void loadModeVisibility(), { immediate: true });
  const appOrigin = computed(() =>
    import.meta.client && typeof window !== 'undefined'
      ? window.location.origin
      : resolveConfiguredAppOrigin(runtimeConfig.public.appUrl)
  );
  const overlayPath = computed(() => {
    if (!currentUserId.value) return '';
    return `/overlay/kappa/${currentUserId.value}/${selectedMode.value}`;
  });
  const apiPath = computed(() => {
    if (!currentUserId.value) return '';
    return `/api/streamer/${currentUserId.value}/${selectedMode.value}/kappa`;
  });
  const overlayUrl = computed(() => {
    if (!overlayPath.value) return '';
    return buildOverlayUrl(`${appOrigin.value}${overlayPath.value}`, normalizedSettings.value);
  });
  const apiUrl = computed(() => {
    if (!apiPath.value) return '';
    return `${appOrigin.value}${apiPath.value}`;
  });
  const recommendedWidth = computed(() => {
    if (isSelfContained.value) return 600;
    if (selectedResolution.value === '1440p') return 2560;
    return 1920;
  });
  const recommendedHeight = computed(() => {
    if (isSelfContained.value) return 300;
    if (selectedResolution.value === '1440p') return 1440;
    return 1080;
  });
  const previewDimensionLabel = computed(() => {
    if (isSelfContained.value) return t('streamer_tools.preview_dim_self', 'Widget only');
    return `${recommendedWidth.value} × ${recommendedHeight.value}`;
  });
  const selfContainedPreviewHeight = computed(() =>
    calculateSelfContainedPreviewHeight(normalizedSettings.value)
  );
  const previewHelpText = computed(() => {
    if (isSelfContained.value) {
      return t(
        'streamer_tools.preview_help_self',
        'Shows the widget at its natural size. Position this source anywhere in your OBS/Streamlabs scene by dragging it.'
      );
    }
    return t(
      'streamer_tools.preview_help_canvas',
      'Shows how the overlay appears within a full-screen browser source. The checkered pattern represents transparency — it will not appear on stream.'
    );
  });
  const persistSettings = () => {
    persistedSettings.value = sanitizeStreamerToolsSettings(normalizedSettings.value);
  };
  let persistTimeout: ReturnType<typeof setTimeout> | null = null;
  const debouncedPersist = () => {
    if (persistTimeout) clearTimeout(persistTimeout);
    persistTimeout = setTimeout(() => {
      persistTimeout = null;
      persistSettings();
    }, 400);
  };
  const flushPersist = () => {
    if (!persistTimeout) return;
    clearTimeout(persistTimeout);
    persistTimeout = null;
    persistSettings();
  };
  const resetSettings = () => {
    Object.assign(settings, DEFAULT_STREAMER_TOOLS_SETTINGS);
    debouncedPersist();
  };
  // Each setting is its own watch source, so a save is scheduled only when a value changed.
  watch(Object.values(settingRefs), debouncedPersist);
  onBeforeUnmount(flushPersist);
  return {
    selectedMode,
    selectedMetric,
    selectedLayout,
    selectedAccent,
    selectedSize,
    selectedAlign,
    selectedBackground,
    selectedContainer,
    selectedResolution,
    intervalMs,
    customAccentColor,
    customBackgroundColor,
    customBackgroundOpacity,
    customScalePercent,
    showPercent,
    showRemaining,
    customLabel,
    selectedFont,
    showTitle,
    textColor,
    cardColor,
    cardOpacity,
    borderColor,
    borderOpacity,
    trackColor,
    trackOpacity,
    intervalOptions,
    metricOptions,
    layoutOptions,
    accentOptions,
    sizeOptions,
    resolutionOptions,
    alignOptions,
    backgroundOptions,
    containerOptions,
    fontOptions,
    isCustomAccent,
    isCustomResolution,
    isCustomBackground,
    isSelfContained,
    normalizedCustomBackgroundOpacity,
    normalizedCustomScalePercent,
    normalizedCardOpacity,
    normalizedBorderOpacity,
    normalizedTrackOpacity,
    isNonDefaultTextColor,
    isNonDefaultCardColor,
    isNonDefaultBorderColor,
    isNonDefaultTrackColor,
    isNonDefaultFont,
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
    resetSettings,
  };
}
/** The overlay editor state shared by the streamer tools panel and its appearance card. */
export type StreamerToolsOverlay = ReturnType<typeof useStreamerToolsOverlay>;
