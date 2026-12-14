import type { InjectionKey, Ref, ComputedRef } from '#imports';
import type { MapMark } from '@/features/maps/utils/marksHash';
import type { storyMapProgress } from '@/features/storyline/mapProgress';
export type StoryMode = 'available' | 'planning' | 'off';
export type StoryPoint = {
  chapter: string;
  chapterId: string;
  objectiveId: string;
  description: string;
  status: 'available' | 'locked' | 'uncertain';
  count: number;
  mapNames: string[];
};
export type StoryMark = MapMark & { id: string; story: StoryPoint };
export const storyLayerKey: InjectionKey<{
  mode: Ref<StoryMode>;
  marks: ComputedRef<StoryMark[]>;
  total: ComputedRef<number>;
}> = Symbol('story-map');
export function storyMarks(
  rows: ReturnType<typeof storyMapProgress>,
  mapId: string,
  search: string,
  maps: readonly { id: string; name: string }[]
): StoryMark[] {
  const query = search.trim().toLocaleLowerCase();
  const marks: StoryMark[] = [];
  for (const { chapter, objective, status } of rows) {
    if (status === 'completed' || status === 'excluded' || !objective.possibleLocations?.length)
      continue;
    if (query && !(chapter.name + ' ' + objective.description).toLocaleLowerCase().includes(query))
      continue;
    const possibleLocations: NonNullable<MapMark['possibleLocations']> = [];
    let count = 0;
    const mapNames = new Set<string>();
    for (const group of objective.possibleLocations) {
      if (!group.map?.id) continue;
      for (const p of group.positions ?? []) {
        if (!p || ![p.x, p.y, p.z].every(Number.isFinite) || (p.x === 0 && p.z === 0)) continue;
        const name = maps.find((map) => map.id === group.map?.id)?.name;
        if (name) mapNames.add(name);
        count++;
        if (group.map.id === mapId) possibleLocations.push({ map: { id: mapId }, positions: [p] });
      }
    }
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
