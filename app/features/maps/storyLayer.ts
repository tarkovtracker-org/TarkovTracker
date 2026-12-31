import { useStorage } from '@vueuse/core';
import { storyMapProgress } from '@/features/storyline/mapProgress';
import { MAP_MARKER_COLORS } from '@/utils/theme-colors';
import type { InjectionKey, Ref, ComputedRef } from '#imports';
import type { StorylineNormalizedChapterView } from '@/composables/useStorylineChapters';
import type { MapMark, MapMarkLocation } from '@/features/maps/utils/marksHash';
import type { StoryMapStatus } from '@/features/storyline/mapProgress';
import type { StoryObjective } from '@/types/tarkov';
import type { TaskSecondaryView } from '@/types/taskFilter';
export type StoryPoint = {
  chapter: string;
  chapterId: string;
  objectiveId: string;
  description: string;
  status: Exclude<StoryMapStatus, 'excluded'>;
  count: number;
  mapNames: string[];
};
export type StoryMark = MapMark & { id: string; story: StoryPoint };
export const storyLayerKey: InjectionKey<{
  enabled: Ref<boolean>;
  marks: ComputedRef<StoryMark[]>;
  total: ComputedRef<number>;
}> = Symbol('story-map');
type StoryRow = ReturnType<typeof storyMapProgress>[number];
type ShownStoryRow = StoryRow & { status: StoryPoint['status'] };
type LocationGroup = NonNullable<StoryObjective['possibleLocations']>[number];
type LocationPosition = NonNullable<LocationGroup['positions']>[number];
const isFinitePosition = (p: LocationPosition | null | undefined): p is LocationPosition =>
  p ? [p.x, p.y, p.z].every(Number.isFinite) : false;
const groupPositions = (group: LocationGroup) =>
  group.map?.id ? (group.positions ?? []).filter(isFinitePosition) : [];
const mapName = (names: Map<string, string>, id: string) => {
  const name = names.get(id);
  return name ? [name] : [];
};
function locationsForMap(
  groups: NonNullable<StoryObjective['possibleLocations']>,
  mapId: string,
  names: Map<string, string>
) {
  const valid = groups
    .map((group) => ({ id: group.map?.id ?? '', positions: groupPositions(group) }))
    .filter((group) => group.positions.length);
  const possibleLocations: NonNullable<MapMark['possibleLocations']> = valid
    .filter((group) => group.id === mapId)
    .flatMap((group) => group.positions.map((p) => ({ map: { id: mapId }, positions: [p] })));
  return {
    possibleLocations,
    count: valid.reduce((sum, group) => sum + group.positions.length, 0),
    mapNames: new Set(valid.flatMap((group) => mapName(names, group.id))),
  };
}
const storyColors = {
  available: undefined,
  locked: MAP_MARKER_COLORS.PINNED_OBJECTIVE,
  uncertain: MAP_MARKER_COLORS.PINNED_OBJECTIVE,
  completed: MAP_MARKER_COLORS.PMC_EXTRACT,
};
export const storyGlyph = { available: '✦', locked: '◆', uncertain: '?', completed: '✓' };
export function storyStatusMatches(status: StoryPoint['status'], view: TaskSecondaryView) {
  if (view === 'all') return true;
  return status === 'uncertain' ? view === 'locked' : status === view;
}
/** Completed pins need a recorded pickup; chapter completion alone does not place one. */
const hasShownStatus = (row: StoryRow): row is ShownStoryRow =>
  row.status !== 'excluded' && (row.status !== 'completed' || Boolean(row.objective.complete));
const matchesStorySearch = ({ chapter, objective }: StoryRow, query: string) =>
  !query || `${chapter.name} ${objective.description}`.toLocaleLowerCase().includes(query);
const toStoryMarks = (
  { chapter, objective, status }: ShownStoryRow,
  mapId: string,
  names: Map<string, string>
): StoryMark[] => {
  const { possibleLocations, count, mapNames } = locationsForMap(
    objective.possibleLocations ?? [],
    mapId,
    names
  );
  if (!possibleLocations.length) return [];
  const story: StoryPoint = {
    chapter: chapter.name,
    chapterId: chapter.id,
    objectiveId: objective.id,
    description: objective.description,
    status,
    count,
    mapNames: [...mapNames],
  };
  return [
    {
      id: 'story:' + chapter.id + ':' + objective.id,
      story,
      type: 'findQuestItem',
      users: ['self'],
      color: storyColors[status],
      zones: [],
      possibleLocations,
    },
  ];
};
export function storyMarks(
  rows: ReturnType<typeof storyMapProgress>,
  mapId: string,
  search: string,
  maps: readonly { id: string; name: string }[] = []
): StoryMark[] {
  const names = new Map(maps.map((m) => [m.id, m.name]));
  const query = search.trim().toLocaleLowerCase();
  return rows
    .filter(hasShownStatus)
    .filter((row) => matchesStorySearch(row, query))
    .flatMap((row) => toStoryMarks(row, mapId, names));
}
const firstPosition = (location: MapMarkLocation | undefined) => location?.positions?.[0];
/** The local spawn for the `cursor`-th "Find a step" selection; repeated selections cycle. */
export function storySpawnAt(locations: MapMarkLocation[] = [], cursor: number) {
  const index = cursor % Math.max(locations.length, 1);
  const position = firstPosition(locations[index]);
  return position?.y === undefined
    ? undefined
    : { index, position: { ...position, y: position.y } };
}
/**
 * Story pins for the selected raid map. They follow the effective Tasks status (including the
 * search override) and the debounced search. The toggle affects only story pins; it starts off and
 * remembers the user's choice.
 */
export function useStoryMapLayer(options: {
  chapters: Ref<StorylineNormalizedChapterView[]>;
  mapId: Ref<string | null>;
  search: Ref<string>;
  view: Ref<TaskSecondaryView>;
  maps: Ref<readonly { id: string; name: string }[]>;
  baseMarks: Ref<MapMark[]>;
}) {
  // Off until switched on: storyline steps are extra markers most players do not plan a raid around.
  const enabled = useStorage('map_show_storyline', false);
  const progress = computed(() => storyMapProgress(options.chapters.value));
  const candidates = computed(() =>
    options.mapId.value
      ? storyMarks(progress.value, options.mapId.value, options.search.value, options.maps.value)
      : []
  );
  const marks = computed(() =>
    candidates.value.filter((mark) => storyStatusMatches(mark.story.status, options.view.value))
  );
  const combinedMarks = computed<MapMark[]>(() =>
    enabled.value && marks.value.length
      ? [...options.baseMarks.value, ...marks.value]
      : options.baseMarks.value
  );
  return { enabled, marks, total: computed(() => candidates.value.length), combinedMarks };
}
