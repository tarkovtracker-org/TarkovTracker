import { isCoopExtract } from '@/features/maps/composables/useLeafletMapControls';
import { createMapIconSvg } from '@/features/maps/utils/mapIcons';
import type { MapExtract } from '@/types/tarkov';
import type { MapMarkerColorKey } from '@/utils/theme-colors';
/** Marker categories that render an icon chip on the map and in the legend. */
export type MapMarkerGlyphKind =
  'pmc' | 'scav' | 'shared' | 'coop' | 'transit' | 'extract' | 'boss' | 'spawn';
/** Pins of the opt-in map detail layers, which have fixed colors. */
export type MapTacticalGlyphKind = 'hazard' | 'switch' | 'lock';
export type MapPinGlyphKind = MapMarkerGlyphKind | MapTacticalGlyphKind;
/** Running through a doorway: the familiar extraction cue, without a faction restriction. */
const EXIT_GLYPH_PATH =
  'M13.34 8.17c-.93 0-1.69-.77-1.69-1.7a1.69 1.69 0 0 1 1.69-1.69c.94 0 1.7.76 1.7 1.69s-.76 1.7-1.7 1.7M10.3 19.93l-5.93-1.18l.34-1.7l4.15.85l1.35-6.86l-1.52.6v2.86H7v-3.96l4.4-1.87l.67-.08c.6 0 1.1.34 1.43.85l.86 1.35c.68 1.21 2.03 2.03 3.64 2.03v1.68c-1.86 0-3.56-.83-4.66-2.1l-.5 2.54l1.77 1.69V23h-1.69v-5.1l-1.78-1.69zM21 23h-2V3H6v13.11l-2-.42V1h17zM6 23H4v-3.22l2 .42z';
/**
 * 24x24 Material Design Icons path data (Apache-2.0, @iconify-json/mdi). Leaflet markers are
 * plain DOM, so the map and the legend share these paths instead of rendering UIcon per marker.
 */
export const MAP_MARKER_GLYPH_PATHS: Record<MapPinGlyphKind, string> = {
  pmc: 'M12 1L3 5v6c0 5.55 3.84 10.74 9 12c5.16-1.26 9-6.45 9-12V5zm0 4a3 3 0 0 1 3 3a3 3 0 0 1-3 3a3 3 0 0 1-3-3a3 3 0 0 1 3-3m5.13 12A9.7 9.7 0 0 1 12 20.92A9.7 9.7 0 0 1 6.87 17c-.34-.5-.63-1-.87-1.53c0-1.65 2.71-3 6-3s6 1.32 6 3c-.24.53-.53 1.03-.87 1.53',
  scav: 'M12 2a9 9 0 0 0-9 9a8.99 8.99 0 0 0 4 7.47V22h2v-3h2v3h2v-3h2v3h2v-3.54c2.47-1.65 4-4.46 4-7.46a9 9 0 0 0-9-9m-4 9a2 2 0 0 1 2 2a2 2 0 0 1-2 2a2 2 0 0 1-2-2a2 2 0 0 1 2-2m8 0a2 2 0 0 1 2 2a2 2 0 0 1-2 2a2 2 0 0 1-2-2a2 2 0 0 1 2-2m-4 3l1.5 3h-3z',
  shared: EXIT_GLYPH_PATH,
  coop: 'M11 6h3l3.29-3.3a1 1 0 0 1 1.42 0l2.58 2.59a1 1 0 0 1 0 1.41L19 9h-8v2a1 1 0 0 1-1 1a1 1 0 0 1-1-1V8a2 2 0 0 1 2-2m-6 5v4l-2.29 2.29a1 1 0 0 0 0 1.41l2.58 2.59a1 1 0 0 0 1.42 0L11 17h4a1 1 0 0 0 1-1v-1h1a1 1 0 0 0 1-1v-1h1a1 1 0 0 0 1-1v-1h-7v1a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V9Z',
  transit:
    'M16.5 15.5H22V17h-5.5v1.75l-2.5-2.5l2.5-2.5zm3 4.25V18l2.5 2.5l-2.5 2.5v-1.75H14v-1.5zM9.5 5.5a2 2 0 0 1-2-2a2 2 0 0 1 2-2a2 2 0 0 1 2 2a2 2 0 0 1-2 2M5.75 8.9L4 9.65V13H2V8.3l5.25-2.15Q7.625 6 8 6c.7 0 1.35.35 1.7.95l.95 1.6C11.55 10 13.15 11 15 11v2c-2.2 0-4.15-1-5.45-2.6l-.6 3L11 15.45V23H9v-6l-2.15-2l-1.75 8H3z',
  extract: EXIT_GLYPH_PATH,
  boss: 'M15.8 18.5l6 1.6l-.4 1.9l-9.4-2.5L2.6 22l-.5-1.9l6-1.6L2 16.9l.5-1.9l9.4 2.5l9.4-2.5l.5 1.9zM18 8c0 1.8-.8 3.3-2 4.4V15h-2v-2h-1v2h-2v-2h-1v2H8v-2.6C6.8 11.3 6 9.8 6 8a6 6 0 0 1 6-6a6 6 0 0 1 6 6m-7-.5c0-.8-.7-1.5-1.5-1.5S8 6.7 8 7.5S8.7 9 9.5 9S11 8.3 11 7.5m2 3.5l-1-2l-1 2zm3-3.5c0-.8-.7-1.5-1.5-1.5S13 6.7 13 7.5S13.7 9 14.5 9S16 8.3 16 7.5',
  // mdi:account-group - a squad spawns together at one location
  spawn:
    'M12 5.5A3.5 3.5 0 0 1 15.5 9a3.5 3.5 0 0 1-3.5 3.5A3.5 3.5 0 0 1 8.5 9A3.5 3.5 0 0 1 12 5.5M5 8c.56 0 1.08.15 1.53.42c-.15 1.43.27 2.85 1.13 3.96C7.16 13.34 6.16 14 5 14a3 3 0 0 1-3-3a3 3 0 0 1 3-3m14 0a3 3 0 0 1 3 3a3 3 0 0 1-3 3c-1.16 0-2.16-.66-2.66-1.62a5.54 5.54 0 0 0 1.13-3.96c.45-.27.97-.42 1.53-.42M5.5 18.25c0-2.07 2.91-3.75 6.5-3.75s6.5 1.68 6.5 3.75V20h-13zM0 20v-1.5c0-1.39 1.89-2.56 4.45-2.9c-.59.68-.95 1.62-.95 2.65V20zm24 0h-3.5v-1.75c0-1.03-.36-1.97-.95-2.65c2.56.34 4.45 1.51 4.45 2.9z',
  // mdi:alert
  hazard: 'M13 14h-2V9h2m0 9h-2v-2h2M1 21h22L12 2z',
  // mdi:toggle-switch
  switch:
    'M17 7H7a5 5 0 0 0-5 5a5 5 0 0 0 5 5h10a5 5 0 0 0 5-5a5 5 0 0 0-5-5m0 8a3 3 0 0 1-3-3a3 3 0 0 1 3-3a3 3 0 0 1 3 3a3 3 0 0 1-3 3',
  // mdi:lock
  lock: 'M12 17a2 2 0 0 0 2-2a2 2 0 0 0-2-2a2 2 0 0 0-2 2a2 2 0 0 0 2 2m6-9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2h1V6a5 5 0 0 1 5-5a5 5 0 0 1 5 5v2zm-6-5a3 3 0 0 0-3 3v2h6V6a3 3 0 0 0-3-3',
};
/** The user-customizable color that fills each glyph chip. */
export const MAP_MARKER_GLYPH_COLOR_KEYS: Record<MapMarkerGlyphKind, MapMarkerColorKey> = {
  pmc: 'PMC_EXTRACT',
  scav: 'SCAV_EXTRACT',
  shared: 'SHARED_EXTRACT',
  coop: 'COOP_EXTRACT',
  transit: 'TRANSIT',
  extract: 'DEFAULT_EXTRACT',
  boss: 'BOSS_SPAWN',
  spawn: 'PMC_SPAWN',
};
/** Classify an extract by who can use it in mode; unknown factions keep the generic exit glyph. */
export function getExtractGlyphKind(
  extract: MapExtract,
  mode = 'pvp'
): Exclude<MapMarkerGlyphKind, 'transit' | 'boss' | 'spawn'> {
  if (extract.faction === 'shared') return isCoopExtract(extract, mode) ? 'coop' : 'shared';
  return extract.faction === 'pmc' || extract.faction === 'scav' ? extract.faction : 'extract';
}
// Pins are plain Leaflet DOM, so their Tailwind utilities live here (Tailwind scans this file).
// The pin is a teardrop: a 30px square with three rounded corners, turned 45deg so the square
// corner points down. Its tip (36px below the top of the head box) is the marker position. A
// highlight, inner shading, a white border with a dark outer ring and a drop shadow keep it
// readable on light and dark map areas; a small ground shadow sits under the tip. Beside the head,
// a side row holds always-visible extract requirement icons. The name label sits centered under the
// tip, so it stays in one place however many icons a pin has. The label
// is hidden until the pin is hovered, tapped open (`is-open`), or the map shows all names
// (`map-names-visible` on an ancestor). Showing all names labels only pins whose name tells the
// player something new on the selected floor: spawn pins all read the same, and other floors' pins
// would crowd this one, so those keep their names for hover and tap.
/** Shared look of the pin body on the map and in the Layers rows. */
export const MAP_PIN_BODY_SKIN_CLASS =
  'rounded-[50%_50%_50%_0] border-white bg-(--pin-color) bg-[radial-gradient(circle_at_50%_22%,rgba(255,255,255,0.6),rgba(255,255,255,0)_62%)] shadow-[inset_0_-4px_6px_rgba(0,0,0,0.35),0_0_0_1px_rgba(0,0,0,0.6)] -rotate-45';
/** Shared look of the white glyph inside a pin body. */
export const MAP_PIN_GLYPH_SKIN_CLASS = 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.55)]';
const PIN_CLASS = 'map-pin group/pin relative size-0 cursor-pointer';
const PIN_SHADOW_CLASS =
  'map-pin-shadow pointer-events-none absolute -top-0.75 -left-2 h-1.5 w-4 rounded-full bg-black/55 blur-[1.5px]';
const PIN_HEAD_CLASS =
  'map-pin-head absolute -top-9 -left-3.75 h-9 w-7.5 origin-bottom drop-shadow-[0_3px_3px_rgba(0,0,0,0.6)] transition-transform duration-150 group-hover/pin:scale-115 group-[.is-open]/pin:scale-115';
const PIN_BODY_CLASS = `map-pin-body absolute top-0 left-0 size-7.5 border-2 ${MAP_PIN_BODY_SKIN_CLASS}`;
const PIN_GLYPH_CLASS = `absolute top-1.5 left-1.5 size-4.5 ${MAP_PIN_GLYPH_SKIN_CLASS}`;
const PIN_SIDE_CLASS = 'map-pin-side absolute -top-1.5 left-5.5 flex items-center';
const PIN_LABEL_CLASS =
  'map-pin-label absolute left-0 invisible -translate-x-1/2 rounded-full border-(--pin-color) bg-surface-900 leading-none font-semibold whitespace-nowrap text-surface-100 shadow-md group-hover/pin:visible group-[.is-open]/pin:visible';
const EXTRACT_KINDS = new Set<MapPinGlyphKind>(['pmc', 'scav', 'shared', 'coop', 'extract']);
type ScreenPoint = { x: number; y: number };
// Reserve space for a 26px objective chip including hover growth and a small gap.
const CHIP_CLEARANCE = 18;
// The 30 × 36 hit area grows to 115% around its bottom center on hover.
const HEAD = { halfWidth: 18, height: 42 };
/** Hidden names keep their layout so a hover cannot reveal a label over another objective. */
export function extractLabelSize(pin: HTMLElement) {
  const label = pin.querySelector<HTMLElement>('.map-pin-label');
  return { halfWidth: (label?.offsetWidth || 30) / 2, height: label?.offsetHeight || 17 };
}
/** Walk out from the tip until the entire destination rectangle clears the next chip. */
function clearObjectives(
  tip: ScreenPoint,
  objectives: ScreenPoint[],
  box: typeof HEAD,
  direction: -1 | 1,
  gap: number
): number {
  const distances = objectives
    .filter((point) => Math.abs(point.x - tip.x) < box.halfWidth + CHIP_CLEARANCE)
    .map((point) => direction * (point.y - tip.y))
    .sort((a, b) => a - b);
  for (const distance of distances) {
    if (distance >= gap + box.height + CHIP_CLEARANCE) break;
    gap = Math.max(gap, distance + CHIP_CLEARANCE);
  }
  return gap;
}
export function spaceExtractPin(
  pin: HTMLElement,
  tip: ScreenPoint,
  objectives: ScreenPoint[],
  label = extractLabelSize(pin)
): number {
  const lift = clearObjectives(tip, objectives, HEAD, -1, 0);
  const drop = clearObjectives(tip, objectives, label, 1, 6);
  pin.style.setProperty('--extract-lift', `${lift}px`);
  pin.style.setProperty('--extract-drop', `${drop}px`);
  return lift;
}
function pinScale(kind: MapPinGlyphKind): string {
  if (EXTRACT_KINDS.has(kind)) return 'var(--map-extract-scale, 0.68)';
  return kind === 'lock' ? 'var(--map-lock-scale, 0.65)' : 'var(--map-pin-scale, 0.8)';
}
/** Shows the label while the map shows all names. */
const ALL_NAMES_LABEL_CLASS = 'in-[.map-names-visible]:visible';
/** Pins with repeated names, or too many to label at once: names only show on hover and tap. */
const HOVER_ONLY_NAME_KINDS: ReadonlySet<MapPinGlyphKind> = new Set([
  'spawn',
  'hazard',
  'switch',
  'lock',
]);
/**
 * A pin whose marker is on another floor fades and desaturates so the selected floor reads first;
 * its floor arrow stays fully opaque. Hovering or opening the pin restores it.
 */
const OFF_FLOOR_CLASSES = [
  'opacity-55',
  'saturate-50',
  'group-hover/pin:opacity-100',
  'group-hover/pin:saturate-100',
  'group-[.is-open]/pin:opacity-100',
  'group-[.is-open]/pin:saturate-100',
];
/** Leaflet's marker wrapper: lift a hovered or opened pin and its name above its neighbours. */
export const MAP_PIN_ICON_CLASS = 'hover:z-100000! has-[.is-open]:z-100000!';
/**
 * Build a map pin: a colored teardrop with a glyph whose tip sits exactly on the marker position,
 * and a name label beside it. The accessible name is always the label.
 */
export function createMapPinElement(
  kind: MapPinGlyphKind,
  color: string,
  label: string
): HTMLElement {
  const pin = document.createElement('div');
  pin.className = `${PIN_CLASS} map-pin--${kind}`;
  pin.style.setProperty('--pin-color', color);
  pin.setAttribute('role', 'img');
  pin.setAttribute('aria-label', label);
  const shadow = document.createElement('span');
  shadow.className = PIN_SHADOW_CLASS;
  const head = document.createElement('span');
  head.className = PIN_HEAD_CLASS;
  const body = document.createElement('span');
  body.className = PIN_BODY_CLASS;
  // Scale only the artwork around its tip. The outer head remains a 30 × 36 px hit target.
  const artwork = document.createElement('span');
  artwork.className =
    'map-pin-artwork absolute inset-0 origin-bottom transition-transform duration-150 motion-reduce:transition-none';
  const scale = pinScale(kind);
  const extract = EXTRACT_KINDS.has(kind);
  if (extract) {
    head.classList.add('-translate-y-(--extract-lift)');
    shadow.classList.add('-translate-y-(--extract-lift)');
  }
  artwork.style.scale = scale;
  shadow.style.scale = scale;
  const glyph = createMapIconSvg(MAP_MARKER_GLYPH_PATHS[kind], PIN_GLYPH_CLASS);
  if (kind === 'lock') glyph.classList.add('scale-115');
  const face = document.createElement('span');
  face.className = 'map-pin-face absolute inset-0';
  face.append(body, glyph);
  artwork.append(face);
  head.append(artwork);
  const side = document.createElement('span');
  side.className = PIN_SIDE_CLASS;
  const text = document.createElement('span');
  text.className = [
    PIN_LABEL_CLASS,
    extract
      ? 'top-[var(--extract-drop,6px)] border px-1.5 py-0.5 text-[11px]'
      : 'top-1.5 border-2 px-2 py-1 text-xs',
    HOVER_ONLY_NAME_KINDS.has(kind) ? '' : ALL_NAMES_LABEL_CLASS,
    kind === 'transit' ? 'border-dashed' : '',
  ]
    .filter(Boolean)
    .join(' ');
  text.textContent = label;
  artwork.append(side);
  pin.append(shadow, head, text);
  return pin;
}
/** Fade a pin's body, shadow and requirement icons; added indicators such as the floor arrow
 * keep full contrast. Its name shows on hover and tap only. */
export function dimOffFloorPin(pin: HTMLElement): void {
  pin.classList.add('map-pin--off-floor');
  pin.querySelector('.map-pin-label')?.classList.remove(ALL_NAMES_LABEL_CLASS);
  pin
    .querySelectorAll('.map-pin-face, .map-pin-shadow, .map-extract-requirements')
    .forEach((part) => part.classList.add(...OFF_FLOOR_CLASSES));
}
