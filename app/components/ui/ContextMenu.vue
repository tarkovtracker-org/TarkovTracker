<template>
  <Teleport to="body">
    <Transition
      enter-active-class="transition-opacity duration-150"
      enter-from-class="opacity-0"
      enter-to-class="opacity-100"
      leave-active-class="transition-opacity duration-100"
      leave-from-class="opacity-100"
      leave-to-class="opacity-0"
    >
      <div
        v-if="visible"
        ref="menuRef"
        role="menu"
        tabindex="-1"
        class="context-menu border-surface-700 bg-surface-900 fixed z-(--z-popover) min-w-45 overflow-hidden rounded-lg border shadow-xl"
        :style="{ top: `${y}px`, left: `${x}px` }"
        @click.stop
        @keydown="handleMenuKeydown"
      >
        <slot :close="close" />
      </div>
    </Transition>
  </Teleport>
</template>
<script setup lang="ts">
  import { onClickOutside } from '@vueuse/core';
  const visible = ref(false);
  const x = ref(0);
  const y = ref(0);
  const menuRef = ref<HTMLElement>();
  const triggerRef = ref<HTMLElement | null>(null);
  const getMenuItems = (): HTMLElement[] => {
    if (!menuRef.value) return [];
    const candidates = Array.from(
      menuRef.value.querySelectorAll('[role="menuitem"], button, a, [tabindex]')
    ) as HTMLElement[];
    return candidates.filter(
      (el) =>
        !el.hasAttribute('disabled') && !(el as HTMLButtonElement).disabled && el.tabIndex >= 0
    );
  };
  const focusFirstItem = () => {
    nextTick(() => {
      const items = getMenuItems();
      if (items.length > 0) {
        items[0]?.focus();
      } else {
        menuRef.value?.focus();
      }
    });
  };
  const close = () => {
    visible.value = false;
  };
  const closeMenu = () => {
    close();
    nextTick(() => {
      triggerRef.value?.focus();
    });
  };
  /** Index of the item each navigation key focuses, from the current index and item count. */
  const MENU_FOCUS_TARGETS = new Map<string, (currentIndex: number, count: number) => number>([
    ['ArrowDown', (currentIndex, count) => (currentIndex < count - 1 ? currentIndex + 1 : 0)],
    ['ArrowUp', (currentIndex, count) => (currentIndex > 0 ? currentIndex - 1 : count - 1)],
    ['Home', () => 0],
    ['End', (_currentIndex, count) => count - 1],
  ]);
  const moveMenuFocus = (event: KeyboardEvent) => {
    const items = getMenuItems();
    const resolveTarget = MENU_FOCUS_TARGETS.get(event.key);
    if (!items.length || !resolveTarget) return;
    event.preventDefault();
    const currentIndex = items.findIndex((item) => item === document.activeElement);
    items[resolveTarget(currentIndex, items.length)]?.focus();
  };
  const handleMenuKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      return;
    }
    moveMenuFocus(event);
  };
  const MENU_VIEWPORT_PADDING = 8;
  /** Moves a menu coordinate back inside the viewport when the menu overflows its far edge. */
  const fitMenuCoordinate = (
    coordinate: number,
    menuExtent: { end: number; size: number },
    viewportSize: number
  ) => {
    const padding = MENU_VIEWPORT_PADDING;
    const shifted =
      menuExtent.end > viewportSize - padding
        ? Math.max(padding, viewportSize - menuExtent.size - padding)
        : coordinate;
    return Math.max(shifted, padding);
  };
  const keepMenuInViewport = () => {
    if (!menuRef.value) return;
    const rect = menuRef.value.getBoundingClientRect();
    x.value = fitMenuCoordinate(x.value, { end: rect.right, size: rect.width }, window.innerWidth);
    y.value = fitMenuCoordinate(
      y.value,
      { end: rect.bottom, size: rect.height },
      window.innerHeight
    );
  };
  const open = (event: MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget instanceof HTMLElement) {
      triggerRef.value = event.currentTarget;
    } else if (event.target instanceof HTMLElement) {
      triggerRef.value = event.target;
    } else {
      triggerRef.value = null;
    }
    x.value = event.clientX;
    y.value = event.clientY;
    visible.value = true;
    nextTick(keepMenuInViewport);
  };
  watch(visible, (isVisible) => {
    if (isVisible) {
      focusFirstItem();
    }
  });
  onClickOutside(menuRef, closeMenu);
  const handleGlobalKeydown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && visible.value) {
      event.preventDefault();
      closeMenu();
    }
  };
  onMounted(() => {
    document.addEventListener('keydown', handleGlobalKeydown);
  });
  onUnmounted(() => {
    document.removeEventListener('keydown', handleGlobalKeydown);
  });
  defineExpose({ open, close });
</script>
