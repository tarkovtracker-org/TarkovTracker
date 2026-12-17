<template>
  <div
    class="group relative cursor-default"
    :class="[containerClasses, { 'h-full w-full': size !== 'small' }]"
    @contextmenu="handleContextMenu"
  >
    <!-- Simple image display mode (for ItemImage compatibility) -->
    <div v-if="simpleMode" :class="simpleTileClasses">
      <NuxtImg
        v-if="showSimpleImage"
        :src="computedImageSrc"
        :alt="imageAlt"
        :width="imageSize"
        :height="imageSize"
        :densities="simpleImage.densities"
        :sizes="simpleImage.sizes"
        :class="simpleImage.class"
        loading="lazy"
        @error="handleImgError"
      />
      <div
        v-else
        :class="[
          'bg-surface-800 flex h-full w-full items-center justify-center rounded',
          imageClasses,
        ]"
      >
        <UIcon name="i-mdi-loading" class="text-surface-400 h-6 w-6 animate-spin" />
      </div>
    </div>
    <!-- Full item display mode (for TarkovItem compatibility) -->
    <div v-else class="relative flex h-full w-full items-center justify-start">
      <div class="mr-2 flex shrink-0 items-center justify-center">
        <NuxtImg
          :width="imageSize"
          :height="imageSize"
          :src="computedImageSrc"
          :alt="imageAlt"
          :sizes="`${imageSize}px`"
          :class="imageClasses"
          class="rounded"
          @error="handleImgError"
        />
      </div>
      <!-- Counter controls for multi-item objectives -->
      <div v-if="showCounter" class="mr-2">
        <ItemCountControls
          :current-count="currentCount"
          :needed-count="neededCount"
          @decrease="emit('decrease')"
          @increase="emit('increase')"
          @toggle="emit('toggle')"
        />
      </div>
      <!-- Simple count display for single items -->
      <div v-else-if="props.count" class="text-surface-300 mr-2 text-sm font-medium">
        {{ formatNumber(props.count) }}
      </div>
      <div
        v-if="props.itemName"
        class="light:text-surface-50 flex items-center justify-center text-center text-sm leading-tight font-bold text-white"
      >
        {{ props.itemName }}
      </div>
      <!-- Hover action buttons - covers entire row -->
      <GameItemHoverActions
        v-if="showHoverActions"
        :dev-link="safeDevLink"
        :wiki-link="safeWikiLink"
        :item-name="props.itemName"
        @copy="copyItemName"
      />
    </div>
    <!-- Context Menu -->
    <GameItemContextMenu
      v-if="contextMenuOpened"
      ref="contextMenu"
      :task-wiki-link="safeTaskWikiLink"
      :wiki-link="safeWikiLink"
      :dev-link="safeDevLink"
      :item-name="props.itemName"
      @copy="copyItemName"
    />
  </div>
</template>
<script setup lang="ts">
  import GameItemContextMenu from '@/components/ui/GameItemContextMenu.vue';
  import GameItemHoverActions from '@/components/ui/GameItemHoverActions.vue';
  import { useWikiLink } from '@/composables/useWikiLink';
  import ItemCountControls from '@/features/neededitems/ItemCountControls.vue';
  import { toTrustedGameLinkUrl } from '@/utils/externalUrl';
  import { useLocaleNumberFormatter } from '@/utils/formatters';
  import { logger } from '@/utils/logger';
  import { buildItemPageUrl } from '@/utils/tarkovUrls';
  interface Props {
    // Basic item identification
    itemId?: string;
    itemName?: string | null;
    // Image sources (multiple options for flexibility)
    src?: string;
    iconLink?: string;
    image512pxLink?: string;
    // External links
    devLink?: string | null;
    wikiLink?: string | null;
    // Task context (for showing task options in context menu)
    taskId?: string | null;
    taskName?: string | null;
    taskWikiLink?: string | null;
    // Display options
    count?: number | null;
    size?: 'xs' | 'small' | 'medium' | 'large';
    simpleMode?: boolean;
    showActions?: boolean;
    isVisible?: boolean;
    backgroundColor?: string;
    // Click handling
    // Counter controls
    showCounter?: boolean;
    currentCount?: number;
    neededCount?: number;
    // Fill parent container (for simpleMode)
    fill?: boolean;
    // Legacy compatibility
    imageItem?: {
      iconLink?: string;
      image512pxLink?: string;
      backgroundColor?: string;
    };
    copyValue?: string | null;
  }
  const props = withDefaults(defineProps<Props>(), {
    itemId: '',
    itemName: null,
    src: '',
    iconLink: '',
    image512pxLink: '',
    devLink: null,
    wikiLink: null,
    taskId: null,
    taskName: null,
    taskWikiLink: null,
    count: null,
    size: 'medium',
    simpleMode: false,
    showActions: true,
    isVisible: true,
    backgroundColor: '',
    showCounter: false,
    currentCount: 0,
    neededCount: 1,
    fill: false,
    imageItem: undefined,
    copyValue: null,
  });
  const emit = defineEmits<{
    increase: [];
    decrease: [];
    toggle: [];
  }>();
  const { copyToClipboard } = useCopyToClipboard();
  const { toWikiUrl } = useWikiLink();
  const itemPageUrl = computed(() => (props.itemId ? buildItemPageUrl(props.itemId) : undefined));
  const safeDevLink = computed(() => toTrustedGameLinkUrl(props.devLink) ?? itemPageUrl.value);
  const safeWikiLink = computed(() => toWikiUrl(props.wikiLink));
  const safeTaskWikiLink = computed(() => toWikiUrl(props.taskWikiLink));
  const formatNumber = useLocaleNumberFormatter();
  const BACKGROUND_CLASS_MAP = {
    violet: 'bg-rarity-violet',
    grey: 'bg-rarity-grey',
    yellow: 'bg-rarity-yellow',
    orange: 'bg-rarity-orange',
    green: 'bg-rarity-green',
    red: 'bg-rarity-red',
    black: 'bg-rarity-black',
    blue: 'bg-rarity-blue',
    default: 'bg-rarity-default',
  } as const;
  type BackgroundKey = keyof typeof BACKGROUND_CLASS_MAP;
  const contextMenu = ref<InstanceType<typeof GameItemContextMenu>>();
  const contextMenuOpened = ref(false);
  // Compute image source based on available props
  const computedImageSrc = computed(() => {
    if (props.src) return props.src;
    if (props.iconLink) return props.iconLink;
    if (props.imageItem?.iconLink) return props.imageItem.iconLink;
    if (props.image512pxLink) return props.image512pxLink;
    if (props.imageItem?.image512pxLink) return props.imageItem.image512pxLink;
    if (props.itemId) return `https://assets.tarkov.dev/${props.itemId}-icon.webp`;
    return '';
  });
  // Compute display properties based on size
  const imageSize = computed(() => {
    switch (props.size) {
      case 'xs':
        return 32;
      case 'small':
        return 64;
      case 'large':
        return 104;
      case 'medium':
      default:
        return 84;
    }
  });
  const containerClasses = computed(() => {
    if (props.simpleMode) {
      return 'block';
    }
    return '';
  });
  const imageContainerClasses = computed(() => {
    const classes = ['block', 'relative', 'overflow-hidden'];
    if (props.fill) {
      classes.push('h-full', 'w-full');
    } else {
      classes.push('shrink-0');
      if (props.size === 'xs') {
        classes.push('h-8 w-8'); // 32px - compact inline display
      } else if (props.size === 'small') {
        classes.push('h-12 w-12 md:h-16 md:w-16'); // 48px -> 64px
      } else if (props.size === 'large') {
        classes.push('h-20 w-20 md:h-28 md:w-28'); // 80px -> 112px
      } else {
        classes.push('h-16 w-16 md:h-24 md:w-24'); // 64px -> 96px
      }
    }
    return classes;
  });
  const imageClasses = computed(() => {
    const classes: string[] = ['rounded'];
    classes.push(resolvedBackgroundClass.value);
    return classes;
  });
  const resolvedBackgroundClass = computed(() => {
    const bgColor = (
      props.backgroundColor ||
      props.imageItem?.backgroundColor ||
      'default'
    ).toLowerCase() as BackgroundKey;
    const backgroundClass: string = BACKGROUND_CLASS_MAP[bgColor] ?? BACKGROUND_CLASS_MAP.default;
    // In `fill` mode, treat a transparent/default background as grey to preserve visible contrast when
    // the tile is expanded/filled. This is an intentional visual design decision to avoid invisible fills.
    if (backgroundClass === BACKGROUND_CLASS_MAP.default && props.fill) {
      return BACKGROUND_CLASS_MAP.grey;
    }
    return backgroundClass;
  });
  const imageTileClasses = computed(() => {
    const baseImageClasses = imageClasses.value;
    const backgroundClass = resolvedBackgroundClass.value;
    const classes: string[] = baseImageClasses.slice();
    if (backgroundClass !== BACKGROUND_CLASS_MAP.default) {
      classes.push('ring-1', 'ring-white/5', 'shadow-inner');
    }
    return classes;
  });
  const imageElementClasses = ['rounded'];
  const imageAlt = computed(() => props.itemName || 'Item');
  const simpleTileClasses = computed(() => [
    'relative overflow-hidden',
    imageContainerClasses.value,
    imageTileClasses.value,
    props.fill ? 'flex items-center justify-center p-2 sm:p-3' : '',
  ]);
  const showSimpleImage = computed(() => props.isVisible && Boolean(computedImageSrc.value));
  // A filled tile scales the image to its box; a fixed tile requests the exact rendered size.
  const simpleImage = computed(() =>
    props.fill
      ? {
          densities: 'x1 x2',
          sizes: undefined,
          class: ['max-h-full max-w-full object-contain', imageElementClasses],
        }
      : {
          densities: undefined,
          sizes: `${imageSize.value}px`,
          class: ['h-full w-full object-contain', imageElementClasses],
        }
  );
  const showHoverActions = computed(
    () => props.showActions && Boolean(safeDevLink.value || safeWikiLink.value)
  );
  // Image error handling
  const handleImgError = () => {
    // Log error for debugging if needed
    logger.warn(`[GameItem] Failed to load image for item: ${props.itemId || 'unknown'}`);
  };
  // Action methods
  const copyItemName = async () => {
    const textToCopy = props.copyValue || props.itemName;
    if (textToCopy) {
      await copyToClipboard(textToCopy);
    }
  };
  const handleContextMenu = (event: MouseEvent) => {
    if (safeDevLink.value || safeWikiLink.value || props.itemName || safeTaskWikiLink.value) {
      event.preventDefault();
      event.stopPropagation();
      contextMenuOpened.value = true;
      nextTick(() => {
        contextMenu.value?.open(event);
      });
    }
  };
</script>
