<template>
  <div
    class="bg-surface-850 border-line overflow-hidden rounded-lg border shadow-md"
    :class="{ 'h-full': props.fillHeight, [props.cardClass]: true }"
  >
    <div class="m-0 h-full p-0">
      <div class="flex h-full flex-col">
        <!-- Header Section -->
        <header v-if="hasHeader" class="relative w-full">
          <!-- Slot for custom header content -->
          <slot name="header">
            <!-- Default header with icon and title -->
            <div
              v-if="hasDefaultHeader"
              class="flex flex-wrap items-center justify-between gap-y-2 pb-2 text-xl"
              :class="headerClasses"
            >
              <!-- Left side content (icon and title) -->
              <div class="flex min-w-0 items-center gap-3">
                <!-- Icon or Image -->
                <span
                  v-if="hasHeaderMedia"
                  :class="highlightClasses"
                  class="inline-block shrink-0 rounded-br-lg px-3 py-1 shadow-lg"
                >
                  <NuxtImg
                    v-if="props.avatar"
                    :src="props.avatar"
                    :alt="avatarAlt"
                    :width="avatarHeight"
                    :height="avatarHeight"
                    class="block pt-0"
                    :class="avatarClass"
                  />
                  <UIcon v-else :name="iconName" :class="iconColorClass" class="h-6 w-6" />
                </span>
                <!-- Title -->
                <span
                  v-if="props.title"
                  class="inline-block min-w-0 px-2 text-left leading-6 break-words"
                  :class="titleClasses"
                >
                  {{ props.title }}
                </span>
              </div>
              <!-- Right side content -->
              <div
                v-if="showTitleRight()"
                class="flex max-w-full flex-wrap items-center gap-2 px-4 text-right"
              >
                <slot name="title-right">
                  <span v-if="props.subtitle" class="text-surface-300 text-xs">
                    {{ props.subtitle }}
                  </span>
                </slot>
              </div>
            </div>
          </slot>
          <!-- Divider (only if there's content below) -->
          <div v-if="showHeaderDivider" class="border-surface-700 mx-4 border-b"></div>
        </header>
        <!-- Content Section -->
        <section v-if="hasContent" class="mt-2 w-full grow" :class="contentClasses">
          <slot name="content"></slot>
        </section>
        <!-- Footer Section -->
        <footer v-if="hasFooter" class="mt-auto w-full pb-1" :class="footerClasses">
          <slot name="footer"></slot>
        </footer>
      </div>
    </div>
  </div>
</template>
<script setup lang="ts">
  import { CARD_HIGHLIGHT_GRADIENTS } from '@/utils/cardHighlights';
  import type { SemanticColor } from '@/types/theme';
  interface Props {
    // Header props
    title?: string;
    subtitle?: string;
    icon?: string;
    avatar?: string;
    iconColor?: SemanticColor | 'white';
    titleClasses?: string;
    headerClasses?: string;
    // Styling props
    highlightColor?: SemanticColor;
    fillHeight?: boolean;
    showDivider?: boolean;
    // Layout props
    contentClasses?: string;
    footerClasses?: string;
    cardClass?: string;
    // Avatar props
    avatarHeight?: number;
    avatarClass?: string;
  }
  const props = withDefaults(defineProps<Props>(), {
    title: '',
    subtitle: '',
    icon: '',
    avatar: '',
    iconColor: 'white',
    titleClasses: '',
    headerClasses: '',
    highlightColor: 'accent',
    fillHeight: true,
    showDivider: true,
    contentClasses: '',
    footerClasses: '',
    cardClass: '',
    avatarHeight: 50,
    avatarClass: '',
  });
  // Compute slot existence
  const slots = useSlots();
  const hasHeader = computed(() => !!(slots.header || props.title || props.icon || props.avatar));
  const hasContent = computed(() => !!slots.content);
  const hasFooter = computed(() => !!slots.footer);
  const hasDefaultHeader = computed(() => Boolean(props.title || props.icon));
  const hasHeaderMedia = computed(() => Boolean(props.icon || props.avatar));
  const avatarAlt = computed(() => props.title || '');
  const iconName = computed(() =>
    props.icon?.startsWith('mdi-') ? `i-${props.icon}` : props.icon
  );
  // Slot presence is not reactive, so check it on every render rather than caching it.
  const showTitleRight = () => Boolean(slots['title-right'] || props.subtitle);
  const showHeaderDivider = computed(
    () => props.showDivider && (hasContent.value || hasFooter.value)
  );
  const highlightClasses = computed(() => {
    const colorKey = props.highlightColor;
    const selectedClass = CARD_HIGHLIGHT_GRADIENTS[colorKey] || CARD_HIGHLIGHT_GRADIENTS.accent;
    return { [selectedClass]: true };
  });
  const ICON_COLOR_CLASSES: Record<SemanticColor, string> = {
    primary: 'text-primary-400',
    secondary: 'text-secondary-400',
    success: 'text-success-400',
    warning: 'text-warning-400',
    error: 'text-error-400',
    info: 'text-info-400',
    surface: 'text-surface-200',
    pvp: 'text-pvp-400',
    pve: 'text-pve-400',
    kappa: 'text-kappa-400',
    lightkeeper: 'text-lightkeeper-400',
    locked: 'text-locked-400',
    accent: 'text-accent-400',
  };
  const iconColorClass = computed(() => {
    if (props.iconColor === 'white' || props.iconColor === props.highlightColor) {
      return 'text-white';
    }
    return ICON_COLOR_CLASSES[props.iconColor] || 'text-white';
  });
</script>
