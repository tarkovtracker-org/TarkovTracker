---
version: alpha
name: TarkovTracker
description: Agent-facing design contract for the TarkovTracker Nuxt 4 SPA.
colors:
  canvas: '#090909'
  shell: '#161616'
  panel: '#1d1d1d'
  raised: '#262626'
  text: '#e6e6e6'
  text-secondary: '#b7bcc2'
  text-muted: '#9da2aa'
  primary: '#9a8866'
  primary-strong: '#a99366'
  secondary: '#525252'
  success: '#009365'
  warning: '#bc9200'
  error: '#b13346'
  info: '#197cb3'
  pvp: '#c9bfaa'
  pve: '#5a99b0'
typography:
  body:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace'
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: 0
  heading:
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace'
    fontSize: 20px
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: 0
rounded:
  sm: 4px
  md: 8px
  lg: 12px
spacing:
  xs: 4px
  sm: 8px
  md: 16px
  lg: 24px
  xl: 32px
components:
  page:
    backgroundColor: '{colors.canvas}'
    textColor: '{colors.text}'
    typography: '{typography.body}'
  shell:
    backgroundColor: '{colors.shell}'
    textColor: '{colors.text}'
  panel:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.text-secondary}'
    rounded: '{rounded.md}'
    padding: '{spacing.md}'
  card:
    backgroundColor: '{colors.raised}'
    textColor: '{colors.text-secondary}'
    rounded: '{rounded.md}'
    padding: '{spacing.md}'
  button-primary:
    backgroundColor: '{colors.primary}'
    textColor: '{colors.canvas}'
    rounded: '{rounded.md}'
    padding: '{spacing.sm}'
  button-primary-hover:
    backgroundColor: '{colors.primary-strong}'
    textColor: '{colors.canvas}'
  button-neutral:
    backgroundColor: '{colors.raised}'
    textColor: '{colors.text-secondary}'
    rounded: '{rounded.md}'
    padding: '{spacing.sm}'
  caption:
    backgroundColor: '{colors.panel}'
    textColor: '{colors.text-muted}'
    typography: '{typography.body}'
  badge-secondary:
    backgroundColor: '{colors.secondary}'
    textColor: '#ffffff'
    rounded: '{rounded.sm}'
    padding: '{spacing.xs}'
  status-success:
    backgroundColor: '{colors.success}'
    textColor: '{colors.canvas}'
    rounded: '{rounded.sm}'
  status-warning:
    backgroundColor: '{colors.warning}'
    textColor: '{colors.canvas}'
    rounded: '{rounded.sm}'
  status-error:
    backgroundColor: '{colors.error}'
    textColor: '{colors.text}'
    rounded: '{rounded.sm}'
  status-info:
    backgroundColor: '{colors.info}'
    textColor: '#ffffff'
    rounded: '{rounded.sm}'
  mode-pvp:
    backgroundColor: '{colors.pvp}'
    textColor: '{colors.canvas}'
    rounded: '{rounded.sm}'
  mode-pve:
    backgroundColor: '{colors.pve}'
    textColor: '{colors.canvas}'
    rounded: '{rounded.sm}'
---

# TarkovTracker Design

## Overview

TarkovTracker is a dense, client-only tracking application for Escape from Tarkov players. The
interface should feel tactical, quiet, and fast to scan: dark application chrome, compact panels,
strong task/item hierarchy, and sparing tan or teal emphasis for actions and state.

This file is agent-facing documentation. The runtime source of truth for CSS tokens is
`app/assets/css/tailwind.css`, with Nuxt UI color registration in `nuxt.config.ts` and component
slot defaults in `app/app.config.ts`.

## Colors

Use the Tailwind v4 theme tokens already defined in `app/assets/css/tailwind.css`. Do not put hex
colors in Vue templates.

The color system uses a two-layer architecture: HSL values in `@theme static` provide browser
fallbacks, while OKLCH overrides in an `@supports (color: oklch(...))` block provide the
perceptually tuned production colors. Modern browsers use the OKLCH values, which produce better
uniformity across hues (equal chroma steps look equal) and more natural desaturation at low
lightness. The front matter hex values represent the rendered OKLCH output, not the HSL fallbacks.

Primary actions use the golden-tan `primary` palette. `secondary` is a neutral grey for
low-emphasis controls; it is not an accent hue.
Surfaces follow the `surface` ladder: page canvas at `surface-950`, shell chrome at `surface-900`,
content panels at `surface-850` or `surface-900`, raised controls at `surface-800`, hover states at
`surface-700`. Dividers and borders use `border-line`.

Surface token mapping:

- `canvas` -> `surface-950`
- `shell` -> `surface-900`
- `panel` -> `surface-850` for content panels, or `surface-900` where matching existing shell
  panels
- `raised` -> `surface-800`
- hover states -> `surface-700`
- dividers -> `border-line`

State colors are semantic: `success`, `warning`, `error`, and `info`. Game-mode colors should use
`pvp` and `pve`, not ad hoc tan or blue classes.

### Naming colors

A color name says what the color is for, not what it looks like. Two names may share a value when
their meanings differ, so either one can change without affecting the other.

- `link` is for text links; it shares its value with `info`.
- `completed` is task completion state; it shares its values with `success`.
- `lightkeeper` and `kappa` are game concepts. Use their own tokens, never `warning` or a generic
  hue, even where the values look close.
- `supporter` is for supporter recognition: `300` for text, `500` for fills and outlines.
- `warning` covers cautions such as found-in-raid and required keys. Do not reach for raw `amber-*`.

Focus rings and outlines use solid `primary-400`, which the light theme remaps to a deep tan;
`primary-500` does not reach 3:1 on light surfaces. For runtime light/dark token remapping and
contrast invariants, see `docs/systems/frontend.md#lightdark-theme-system`.

Use `text-surface-400` as the muted text floor on dark panels, cards, and inputs (`surface-900`,
`surface-850`, `surface-800`); `text-surface-500` falls below 4.5:1 on those surfaces.

Status count badges use `app/utils/statusTones.ts`; white info/success numerals use deeper fills
that meet AA in both HSL and OKLCH palettes.

`GenericCard` headers put the icon or image in a flat tinted tile (the highlight color at 16%, with
a `300` icon) set into the card's top-left corner, its bottom edge sitting on a full-width divider.
Hideout avatar panels keep gradients from the `SemanticColor` mapping in
`app/utils/cardHighlights.ts`. Keep these classes literal so Tailwind can discover them.

Note: Nuxt UI maps its semantic `info` color directly to the `info` (blue) palette in
`app.config.ts` so `<UButton color="info">`, `<UBadge color="info">`, `<UAlert color="info">`, and
Tailwind `info-*` utilities stay visually consistent and meet WCAG AA contrast in both dark and
light themes. That palette is for status fills and icons: text links use `text-link` with
`hover:text-link-hover`.

## Typography

The app uses a monospace stack for both interface and display text, with `font-ui` reserved for
explicit proportional-UI surfaces such as the navigation drawer, app-bar popovers and operator
profiles. Keep text compact
and readable: use `text-xs` (12px) as the minimum size for interactive labels, badges, counts, and
card metadata. Let `app/app.config.ts` govern `UBadge` and `UButton` sizes instead of adding inline
`text-[10px]` or `text-[11px]` overrides. Reserve large headings for page-level hierarchy; controls,
cards, drawers, and dense task surfaces should use tighter text sizes.

User-facing copy belongs in `app/locales/en.json` unless it is an existing technical identifier,
data value, or intentionally non-localized game content.

## Layout

Prefer functional density over marketing-style spacing. Use predictable Tailwind spacing such as
`gap-4`, `p-4`, and `space-y-4`, then tighten locally only when an existing component pattern does.

Pages should use full-width shell bands or constrained content layouts. Avoid nested cards and avoid
turning whole page sections into decorative floating cards.

## Elevation & Depth

Depth is subtle. Prefer borders, surface contrast, and Nuxt UI shadows already configured in
`app/app.config.ts`. Avoid decorative gradients, glows, or blurred background shapes unless an
existing shell pattern already uses them.

For hairline borders and subtle hover/pressed tints, use the theme-aware utilities in
`app/assets/css/tailwind.css` (`border-line-subtle`, `border-line`, `border-line-strong`,
`bg-state-hover`, `bg-state-pressed`) rather than `border-white/*` or `bg-white/*`, so borders and
hover states remain legible in both dark and warm-paper light (`[data-theme='light']`) themes.

Use the semantic z-index scale defined in `app/assets/css/tailwind.css` (`--z-sticky: 20`,
`--z-appbar: 30`, `--z-drawer-backdrop: 40`, `--z-drawer: 50`, `--z-modal-overlay: 60`,
`--z-modal: 61`, `--z-popover: 70`, `--z-tooltip: 80`, `--z-toast: 90`, `--z-spotlight: 100`)
instead of arbitrary values like `z-[9999]`. Keep Leaflet and Vue Flow surfaces inside `isolate`
wrappers so their internal pane z-indexes never bleed over global overlays.

## Shapes

Use the established radius scale: `rounded-sm` for tight controls, `rounded-md` for cards and
panels, and `rounded-lg` only where Nuxt UI or an existing pattern already does.

## Components

Use Nuxt UI components first for standard controls: `UButton`, `UInput`, `UAlert`, `USelectMenu`,
`UDropdownMenu`, and related primitives. Prefer shared local components like `GenericCard`,
`AppTooltip`, and existing feature cards before creating new visual primitives. Page titles use
`PageHeader` (one `h1`, optional description and actions) at the top of the page content column;
the app bar does not repeat the page title.

Use the shared switch colors for binary preferences. Green (`bg-switch-on`) means on, muted red
(`bg-switch-off`) means off, and gray (`bg-switch-disabled`) means unavailable or saving. Keep the thumb
position or an equivalent non-color cue visible. Let `USwitch` inherit its default color. The navigation
drawer's Winter theme row is the exception: it stays neutral and spells out On or Off.

For icon-only actions, use an icon and an accessible label. Do not use text-only rounded rectangles
when a standard icon button is clearer.

Action button order: always place cancel, back, dismiss, or secondary actions on the **left** and
confirm, accept, continue, or primary submit actions on the **right**.

## Do's and Don'ts

Do keep UI changes consistent with the current dark surface ladder, tan primary action color, neutral grey
`secondary` controls, and compact app ergonomics.

Do run `pnpm run design:lint` after editing this file and `pnpm run format:check` before leaving
code (the pre-commit hook already formats staged files; use `pnpm run format` only if bypassing hooks).

Don't generate Tailwind config from this file unless the repository intentionally switches
`DESIGN.md` from documentation to build input.

Don't edit Crowdin-managed locale files for ordinary UI copy. Update `app/locales/en.json` only.
