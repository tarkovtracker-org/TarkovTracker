import { describe, expect, it } from 'vitest';
import {
  createMapPinElement,
  spaceExtractPin,
  dimOffFloorPin,
  getExtractGlyphKind,
  MAP_MARKER_GLYPH_COLOR_KEYS,
  MAP_MARKER_GLYPH_PATHS,
} from '@/features/maps/utils/markerGlyphs';
import type { MapExtract } from '@/types/tarkov';
const extract = (faction: MapExtract['faction'], name = 'Gate'): MapExtract => ({
  id: name,
  name,
  faction,
});
describe('markerGlyphs', () => {
  it('classifies extracts by who can use them', () => {
    expect(getExtractGlyphKind(extract('pmc'))).toBe('pmc');
    expect(getExtractGlyphKind(extract('scav'))).toBe('scav');
    expect(getExtractGlyphKind(extract('shared'))).toBe('shared');
    expect(getExtractGlyphKind(extract('shared', 'Scav Co-Op Exfil'))).toBe('coop');
    expect(getExtractGlyphKind(extract(null))).toBe('extract');
    expect(getExtractGlyphKind(extract(undefined))).toBe('extract');
  });
  it('gives every glyph path data, and every standard marker a customizable color', () => {
    Object.values(MAP_MARKER_GLYPH_PATHS).forEach((path) => expect(path).toMatch(/^M/));
    for (const kind of Object.keys(MAP_MARKER_GLYPH_PATHS) as Array<
      keyof typeof MAP_MARKER_GLYPH_COLOR_KEYS
    >) {
      if (['hazard', 'switch', 'lock'].includes(kind)) continue;
      expect(MAP_MARKER_GLYPH_COLOR_KEYS[kind]).toBeTruthy();
    }
  });
  it('builds a pin whose name is text-only and doubles as its accessible name', () => {
    const pin = createMapPinElement('transit', '#cf5959', 'Transit to <Reserve>');
    expect(pin.classList).toContain('map-pin');
    expect(pin.classList).toContain('map-pin--transit');
    expect(pin.getAttribute('role')).toBe('img');
    // The styled label already shows on hover, so there is no duplicate native tooltip.
    expect(pin.hasAttribute('title')).toBe(false);
    expect(pin.getAttribute('aria-label')).toBe('Transit to <Reserve>');
    expect(pin.style.getPropertyValue('--pin-color')).toBe('#cf5959');
    const head = pin.querySelector('.map-pin-head');
    expect(head?.querySelector('.map-pin-body')).not.toBeNull();
    expect(pin.querySelector('.map-pin-shadow')).not.toBeNull();
    expect(head?.querySelector('path')?.getAttribute('d')).toBe(MAP_MARKER_GLYPH_PATHS.transit);
    const label = pin.querySelector('.map-pin-label');
    expect(label?.textContent).toBe('Transit to <Reserve>');
    expect(label?.classList).toContain('border-dashed');
    expect(pin.querySelector('reserve')).toBeNull();
  });
  it('shows all names only for pins whose name is new information on this floor', () => {
    const SHOWS_WITH_ALL_NAMES = 'in-[.map-names-visible]:visible';
    const labelOf = (pin: HTMLElement) => pin.querySelector('.map-pin-label')!.classList;
    const extractPin = createMapPinElement('pmc', '#2ba86a', 'Crossroads');
    expect(labelOf(extractPin)).toContain(SHOWS_WITH_ALL_NAMES);
    // Every spawn pin reads "PMC Spawn", so repeating it adds clutter, not information.
    const spawnPin = createMapPinElement('spawn', '#2280c3', 'PMC Spawn');
    expect(labelOf(spawnPin)).not.toContain(SHOWS_WITH_ALL_NAMES);
    expect(labelOf(spawnPin)).toContain('group-hover/pin:visible');
    // Pins on other floors keep their names for hover and tap.
    dimOffFloorPin(extractPin);
    expect(labelOf(extractPin)).not.toContain(SHOWS_WITH_ALL_NAMES);
    expect(labelOf(extractPin)).toContain('group-[.is-open]/pin:visible');
  });
  it('leaves the objective clickable between the extract and its name until zoom separates them', () => {
    const pin = createMapPinElement('pmc', '#2ba86a', "Smugglers' Boat");
    expect(pin.querySelector<HTMLElement>('.map-pin-artwork')?.style.scale).toContain(
      '--map-extract-scale'
    );
    const point = { x: 100, y: 100 };
    expect(spaceExtractPin(pin, point, [point])).toBe(18);
    expect(pin.style.getPropertyValue('--extract-lift')).toBe('18px');
    expect(pin.style.getPropertyValue('--extract-drop')).toBe('18px');
    expect(spaceExtractPin(pin, point, [{ x: 101, y: 98 }])).toBe(20);
    expect(pin.style.getPropertyValue('--extract-drop')).toBe('16px');
    // The lifted 36px hit area would otherwise land on the objective above the boat.
    expect(spaceExtractPin(pin, point, [{ x: 100, y: 50 }, point])).toBe(68);
    expect(spaceExtractPin(pin, point, [{ x: 150, y: 100 }])).toBe(0);
    expect(pin.style.getPropertyValue('--extract-drop')).toBe('6px');
  });
  it('clears the full width and hover height of a lifted extract head', () => {
    const pin = createMapPinElement('pmc', '#2ba86a', 'Boat');
    const tip = { x: 100, y: 100 };
    expect(spaceExtractPin(pin, tip, [tip, { x: 126, y: 47 }])).toBe(71);
    expect(spaceExtractPin(pin, tip, [tip, { x: 133, y: 25 }])).toBe(93);
  });
  it('moves the name past lower objectives at its destination, then restores the default gap', () => {
    const pin = createMapPinElement('pmc', '#2ba86a', 'Boat');
    const tip = { x: 100, y: 100 };
    spaceExtractPin(pin, tip, [
      { x: 100, y: 151 },
      { x: 100, y: 117 },
    ]);
    expect(pin.style.getPropertyValue('--extract-drop')).toBe('69px');
    spaceExtractPin(pin, tip, []);
    expect(pin.style.getPropertyValue('--extract-drop')).toBe('6px');
  });
  it('ignores inherited property names when classifying factions', () => {
    const odd = { id: 'x', name: 'Odd', faction: 'toString' } as unknown as MapExtract;
    expect(getExtractGlyphKind(odd)).toBe('extract');
  });
});
