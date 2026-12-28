import L from 'leaflet';
import { describe, expect, it } from 'vitest';
/**
 * Leaflet 1.9.4 writes string content to `innerHTML` (CVE-2025-69993), so a name from game data
 * could inject markup. `patches/@types__leaflet@1.9.23.patch` leaves only DOM elements in the
 * types. Each `@ts-expect-error` below fails `pnpm run typecheck` if a string is accepted again.
 */
const label: string = '<i class="injected"></i>';
const getLabel = () => label;
const element = () => document.createElement('div');
const marker = () => L.marker([0, 0]);
const contentOf = (overlay?: L.DivOverlay) => overlay!.getContent();
const stringCalls: Record<string, () => unknown> = {
  // @ts-expect-error -- popup content must be an element
  bindPopup: () => contentOf(marker().bindPopup(label).getPopup()),
  // @ts-expect-error -- a popup callback must return an element
  'bindPopup callback': () => contentOf(marker().bindPopup(getLabel).getPopup()),
  setPopupContent: () =>
    // @ts-expect-error -- replacement popup content must be an element
    contentOf(marker().bindPopup(element()).setPopupContent(label).getPopup()),
  // @ts-expect-error -- tooltip content must be an element
  bindTooltip: () => contentOf(marker().bindTooltip(label).getTooltip()),
  setTooltipContent: () =>
    // @ts-expect-error -- replacement tooltip content must be an element
    contentOf(marker().bindTooltip(element()).setTooltipContent(label).getTooltip()),
  // @ts-expect-error -- content set on a standalone popup must be an element
  setContent: () => contentOf(L.popup().setContent(label)),
  // @ts-expect-error -- the popup content option must be an element
  'content option': () => L.popup({ content: label }).options.content,
};
describe('Leaflet content types', () => {
  it.each(Object.entries(stringCalls))('still passes a string through %s unchanged', (_, call) => {
    const content = call();
    expect(typeof content === 'function' ? content() : content).toBe(label);
  });
  it('still parses a string marker icon as HTML', () => {
    // @ts-expect-error -- marker icon HTML must be an element
    const icon = L.divIcon({ html: label });
    expect(icon.createIcon().querySelector('.injected')).not.toBeNull();
  });
  it('keeps text in an element as text', () => {
    const html = element();
    html.textContent = label;
    const icon = L.divIcon({ html }).createIcon();
    expect(icon.querySelector('.injected')).toBeNull();
    expect(icon.textContent).toBe(label);
  });
});
