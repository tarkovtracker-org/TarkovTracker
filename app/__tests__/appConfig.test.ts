// @vitest-environment happy-dom
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
/**
 * Regression guards for theme-critical app config that has no component-level
 * assertion surface. The checkbox indicator contrast is decided here, not in a
 * component: light-mode success uses a dark tick on a pale plate, while other
 * colors inherit the inverted foreground on their dark plates.
 */
describe('app config theme guards', () => {
  let colors: Record<string, string>;
  let badge: {
    variants: { size: Record<string, { base: string }> };
    compoundVariants: { color?: string; variant?: string; class: string }[];
  };
  let button: {
    compoundVariants: { color?: string; variant?: string; class: string }[];
  };
  let checkbox: {
    slots: Record<string, string>;
    compoundVariants: { color?: string; class: Record<string, string> }[];
  };
  type MenuTheme = {
    compoundVariants: { color?: string; variant?: string[]; class: string }[];
  };
  let select: MenuTheme;
  let selectMenu: MenuTheme;
  let uiRaw: Record<string, unknown>;
  beforeAll(async () => {
    vi.stubGlobal('defineAppConfig', (config: Record<string, unknown>) => config);
    const { default: appConfig } = await import('@/app.config');
    uiRaw = appConfig.ui as Record<string, unknown>;
    const ui = appConfig.ui as {
      colors: typeof colors;
      badge: typeof badge;
      button: typeof button;
      checkbox: typeof checkbox;
      select: typeof select;
      selectMenu: typeof selectMenu;
    };
    colors = ui.colors;
    badge = ui.badge;
    button = ui.button;
    checkbox = ui.checkbox;
    select = ui.select;
    selectMenu = ui.selectMenu;
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });
  it('maps semantic info directly to the info palette and defines AA info button/badge variants', () => {
    expect(colors.info).toBe('info');
    expect(colors).not.toHaveProperty('accent');
    const infoSoftButton = button.compoundVariants.find(
      (entry) => entry.color === 'info' && entry.variant === 'soft'
    );
    const infoSubtleBadge = badge.compoundVariants.find(
      (entry) => entry.color === 'info' && entry.variant === 'subtle'
    );
    expect(infoSoftButton?.class).toContain('text-info-300');
    expect(infoSubtleBadge?.class).toContain('text-info-300');
    expect(badge.variants.size.xs?.base).toContain('text-xs');
    expect(badge.variants.size.sm?.base).toContain('text-xs');
  });
  it('keeps the dropdown focus ring on primary-400 and info links on the link colour', () => {
    for (const menu of [select, selectMenu]) {
      expect(menu.compoundVariants).toContainEqual({
        color: 'primary',
        variant: ['outline', 'subtle'],
        class: 'focus-visible:ring-primary-400',
      });
    }
    const infoLink = button.compoundVariants.find(
      (entry) => entry.color === 'info' && entry.variant === 'link'
    );
    expect(infoLink?.class).toContain('text-link hover:text-link-hover');
  });
  it('pairs the pale success indicator with a dark tick in light mode', () => {
    const successOverride = checkbox.compoundVariants.find((entry) => entry.color === 'success');
    expect(successOverride?.class.indicator).toContain('light:bg-success-100');
    expect(successOverride?.class.icon).toBe('light:text-surface-50');
  });
  it('keeps other colors on their own plates with inherited inverted ticks', () => {
    // Force explicit review when another color gains a plate or foreground override.
    expect(checkbox.compoundVariants.map((entry) => entry.color)).toEqual(['success']);
    // A global dark tick makes the info checkbox's checked state only 1.52:1 in light mode.
    expect(checkbox.slots.icon).toBe('h-4 w-4');
  });
  it('uses valid Nuxt UI v4 slot names without legacy v2/v3 popper or trigger keys', () => {
    const popover = uiRaw.popover as Record<string, unknown>;
    const select = uiRaw.select as { popper?: unknown; slots: Record<string, string> };
    const dropdownMenu = uiRaw.dropdownMenu as { slots: Record<string, string> };
    const modal = uiRaw.modal as { slots: Record<string, string> };
    expect(uiRaw.header).toBeUndefined();
    expect(popover.popper).toBeUndefined();
    expect(select.popper).toBeUndefined();
    expect(select.slots.input).toBeUndefined();
    expect(select.slots.options).toBeUndefined();
    expect(select.slots.content).toContain('z-(--z-popover)');
    expect(dropdownMenu.slots.trigger).toBeUndefined();
    expect(modal.slots.content).toContain('z-(--z-modal)');
    expect(modal.slots.content).not.toContain('pointer-events-none');
    expect(modal.slots.wrapper).not.toContain('max-w-md');
  });
  it('defines global defaults for toast, toaster, card, tabs, kbd, skeleton, and formField', () => {
    const toast = uiRaw.toast as { slots: Record<string, string> };
    const toaster = uiRaw.toaster as { slots: Record<string, string> };
    const card = uiRaw.card as {
      slots: Record<string, string>;
      variants: { variant: Record<string, { root: string }> };
    };
    const tabs = uiRaw.tabs as { slots: Record<string, string> };
    const kbd = uiRaw.kbd as { base: string };
    const skeleton = uiRaw.skeleton as { base: string };
    const formField = uiRaw.formField as { slots: Record<string, string> };
    expect(toast.slots.root).toContain('bg-surface-900');
    expect(toaster.slots.viewport).toContain('z-(--z-toast)');
    expect(card.variants.variant.outline?.root).toContain('bg-surface-850');
    expect(tabs.slots.list).toContain('bg-surface-900');
    expect(kbd.base).toContain('bg-surface-800');
    expect(skeleton.base).toContain('animate-pulse');
    expect(formField.slots.label).toContain('text-surface-100');
  });
  it('uses the shared switch palette and neutralizes both disabled states', () => {
    const switchConfig = uiRaw.switch as {
      slots: Record<string, string>;
      defaultVariants: { color: string };
      variants: {
        color: Record<string, { base: string }>;
        disabled: { true: { base: string } };
      };
    };
    const { defaultVariants, slots, variants } = switchConfig;
    expect(slots.base).toContain('data-[state=unchecked]:bg-switch-off');
    expect(variants.color[defaultVariants.color]?.base).toContain(
      'data-[state=checked]:bg-switch-on'
    );
    expect(variants.disabled.true.base).toContain('data-[state=checked]:bg-switch-disabled');
    expect(variants.disabled.true.base).toContain('data-[state=unchecked]:bg-switch-disabled');
  });
});
