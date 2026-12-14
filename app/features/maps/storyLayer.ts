import type { InjectionKey, Ref, ComputedRef } from '#imports';
import type { MapMark } from '@/features/maps/utils/marksHash';
import type { StoryMapStatus, storyMapProgress } from '@/features/storyline/mapProgress';
import type { StoryObjective } from '@/types/tarkov';
export type StoryMode = 'available' | 'planning' | 'off';
export type StoryPoint = {
  chapter: string;
  chapterId: string;
  objectiveId: string;
  description: string;
  status: Exclude<StoryMapStatus, 'completed' | 'excluded'>;
  count: number;
  mapNames: string[];
};
export type StoryMark = MapMark & { id: string; story: StoryPoint };
export const storyLayerKey: InjectionKey<{
  mode: Ref<StoryMode>;
  marks: ComputedRef<StoryMark[]>;
  total: ComputedRef<number>;
}> = Symbol('story-map');
function locationsForMap(
  groups: NonNullable<StoryObjective['possibleLocations']>,
  mapId: string,
  names: Map<string, string>
) {
  const possibleLocations: NonNullable<MapMark['possibleLocations']> = [];
  let count = 0;
  const mapNames = new Set<string>();
  for (const group of groups) {
    if (!group.map?.id) continue;
    const valid = group.positions?.filter((p) => p && [p.x, p.y, p.z].every(Number.isFinite));
    if (!valid?.length) continue;
    const name = names.get(group.map.id);
    if (name) mapNames.add(name);
    count += valid.length;
    if (group.map.id !== mapId) continue;
    for (const p of valid) possibleLocations.push({ map: { id: mapId }, positions: [p] });
  }
  return { possibleLocations, count, mapNames };
}
export function storyMarks(
  rows: ReturnType<typeof storyMapProgress>,
  mapId: string,
  search: string,
  maps: readonly { id: string; name: string }[] = []
): StoryMark[] {
  const names = new Map(maps.map((m) => [m.id, m.name]));
  const query = search.trim().toLocaleLowerCase();
  const marks: StoryMark[] = [];
  for (const { chapter, objective, status } of rows) {
    if (status === 'completed' || status === 'excluded' || !objective.possibleLocations?.length)
      continue;
    if (query && !(chapter.name + ' ' + objective.description).toLocaleLowerCase().includes(query))
      continue;
    const { possibleLocations, count, mapNames } = locationsForMap(
      objective.possibleLocations,
      mapId,
      names
    );
    if (!possibleLocations.length) continue;
    const story: StoryPoint = {
      chapter: chapter.name,
      chapterId: chapter.id,
      objectiveId: objective.id,
      description: objective.description,
      status,
      count,
      mapNames: [...mapNames],
    };
    marks.push({
      id: 'story:' + chapter.id + ':' + objective.id,
      story,
      type: 'findQuestItem',
      color: status === 'available' ? '#fbbf24' : '#c4b5fd',
      zones: [],
      possibleLocations,
    });
  }
  return marks;
}
