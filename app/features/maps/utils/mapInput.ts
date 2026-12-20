export const MAP_WHEEL_MODIFIERS = ['shift', 'ctrl', 'alt'] as const;
export const MAP_WHEEL_BINDINGS = ['off', 'scroll', ...MAP_WHEEL_MODIFIERS] as const;
export const MAP_SCROLL_HINT_MODES = ['once', 'always', 'off'] as const;
type WheelBinding = (typeof MAP_WHEEL_BINDINGS)[number];
export interface MapInputPreferences {
  wheelZoom: WheelBinding;
  wheelFloor: Exclude<WheelBinding, 'scroll'>;
  doubleClickZoom: boolean;
  scrollHint: (typeof MAP_SCROLL_HINT_MODES)[number];
}
export const DEFAULT_MAP_INPUT: Readonly<MapInputPreferences> = {
  wheelZoom: 'shift',
  wheelFloor: 'ctrl',
  doubleClickZoom: true,
  scrollHint: 'once',
};
const isWheelModifier = (value: unknown): value is (typeof MAP_WHEEL_MODIFIERS)[number] =>
  MAP_WHEEL_MODIFIERS.some((modifier) => modifier === value);
export function normalizeMapInput(
  saved?: Partial<MapInputPreferences> | null
): MapInputPreferences {
  const { wheelZoom, wheelFloor, doubleClickZoom, scrollHint } = saved ?? {};
  const zoom =
    MAP_WHEEL_BINDINGS.find((binding) => binding === wheelZoom) ?? DEFAULT_MAP_INPUT.wheelZoom;
  const floor =
    wheelFloor === 'off' || isWheelModifier(wheelFloor) ? wheelFloor : DEFAULT_MAP_INPUT.wheelFloor;
  return {
    wheelZoom: zoom,
    wheelFloor: zoom === floor ? 'off' : floor,
    doubleClickZoom: doubleClickZoom !== false,
    scrollHint:
      MAP_SCROLL_HINT_MODES.find((mode) => mode === scrollHint) ?? DEFAULT_MAP_INPUT.scrollHint,
  };
}
const MODIFIER_KEYS = { shift: 'shiftKey', ctrl: 'ctrlKey', alt: 'altKey' } as const;
type WheelInput = Pick<WheelEvent, 'shiftKey' | 'ctrlKey' | 'altKey' | 'metaKey' | 'deltaY'>;
export const isPlainMapWheel = (event: WheelInput): boolean =>
  !event.metaKey && !MAP_WHEEL_MODIFIERS.some((modifier) => event[MODIFIER_KEYS[modifier]]);
function matchesWheelBinding(event: WheelInput, binding: WheelBinding): boolean {
  if (binding === 'off') return false;
  return binding === 'scroll' ? isPlainMapWheel(event) : event[MODIFIER_KEYS[binding]];
}
/** Zoom wins when both configured modifiers are held. Leave unused inputs to the browser. */
export function getWheelAction(
  event: WheelInput,
  hasMultipleFloors: boolean,
  preferences: MapInputPreferences
): 'zoom' | 'floor' | undefined {
  if (event.deltaY === 0 || event.metaKey) return undefined;
  if (matchesWheelBinding(event, preferences.wheelZoom)) return 'zoom';
  return hasMultipleFloors && matchesWheelBinding(event, preferences.wheelFloor)
    ? 'floor'
    : undefined;
}
