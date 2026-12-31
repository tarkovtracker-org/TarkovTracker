import { afterEach, describe, expect, it } from 'vitest';
import { nextTick, ref } from 'vue';
import { MAP_PANELS_ROOMY_WIDTH, useMapPanels } from '@/features/maps/composables/useMapPanels';
const ROOMY = MAP_PANELS_ROOMY_WIDTH;
const SMALL = MAP_PANELS_ROOMY_WIDTH - 1;
const setup = (width: number, hasQuests = true) => {
  const surface = ref(width);
  return { surface, panels: useMapPanels(surface, () => hasQuests) };
};
describe('useMapPanels', () => {
  afterEach(() => localStorage.clear());
  it('shows layers on a roomy map and remembers the chosen view', async () => {
    const { panels } = setup(ROOMY);
    expect(panels.railView.value).toBe('layers');
    panels.toggleRailView('quests');
    await nextTick();
    expect(setup(ROOMY).panels.railView.value).toBe('quests');
    panels.toggleRailView('quests');
    await nextTick();
    expect(setup(ROOMY).panels.railView.value).toBeNull();
  });
  it('falls back to layers when the map has no quests to list', async () => {
    setup(ROOMY).panels.setRailView('quests');
    await nextTick();
    expect(setup(ROOMY, false).panels.railView.value).toBe('layers');
  });
  it('keeps a small map uncovered, shows one panel at a time and does not save it', async () => {
    const { surface, panels } = setup(SMALL);
    expect(panels.railView.value).toBeNull();
    panels.toggleRailView('quests');
    expect(panels.railView.value).toBe('quests');
    panels.setOptionsOpen(true);
    expect(panels.railView.value).toBeNull();
    panels.toggleRailView('layers');
    expect(panels.isOptionsOpen.value).toBe(false);
    panels.closeCoveringPanels();
    expect(panels.railView.value).toBeNull();
    surface.value = ROOMY;
    await nextTick();
    expect(panels.railView.value).toBe('layers');
  });
  it('leaves panels open on a roomy map when a place is shown', () => {
    const { panels } = setup(ROOMY);
    panels.setOptionsOpen(true);
    panels.closeCoveringPanels();
    expect(panels.railView.value).toBe('layers');
    expect(panels.isOptionsOpen.value).toBe(true);
  });
  it('uncovers the map when it becomes too small for both panels', async () => {
    const { surface, panels } = setup(SMALL);
    panels.toggleRailView('layers');
    surface.value = ROOMY;
    await nextTick();
    panels.setOptionsOpen(true);
    surface.value = SMALL;
    await nextTick();
    expect(panels.railView.value).toBeNull();
    expect(panels.isOptionsOpen.value).toBe(false);
  });
  it('keeps the options open while the map itself is hidden', async () => {
    const { surface, panels } = setup(ROOMY);
    panels.setOptionsOpen(true);
    surface.value = 0;
    await nextTick();
    surface.value = ROOMY;
    await nextTick();
    expect(panels.isOptionsOpen.value).toBe(true);
  });
  it('keeps a small map as it was while it is hidden, without counting that as shrinking', async () => {
    const { surface, panels } = setup(SMALL);
    panels.setOptionsOpen(true);
    for (const width of [0, SMALL]) {
      surface.value = width;
      await nextTick();
      expect(panels.isOptionsOpen.value).toBe(true);
    }
    panels.toggleRailView('quests');
    surface.value = 0;
    await nextTick();
    expect(panels.railView.value).toBe('quests');
  });
  it('uncovers a roomy map that comes back small', async () => {
    const { surface, panels } = setup(ROOMY);
    panels.setOptionsOpen(true);
    surface.value = 0;
    surface.value = SMALL;
    await nextTick();
    expect(panels.isOptionsOpen.value).toBe(false);
  });
  it('honors a layers panel the user closed before the rail existed', () => {
    localStorage.setItem('map_layers_panel_open', 'false');
    expect(setup(ROOMY).panels.railView.value).toBeNull();
  });
});
