/**
 * Skill Calculation Composable
 *
 * Provides reactive skill level calculations based on:
 * 1. Completed task rewards (skillLevelReward from finishRewards)
 * 2. User manual offsets for passive in-game skill gains
 *
 * @module composables/useSkillCalculation
 */
import { useMetadataStore } from '@/stores/useMetadata';
import { usePreferencesStore } from '@/stores/usePreferences';
import { useTarkovStore } from '@/stores/useTarkov';
import { MAX_SKILL_LEVEL, sortSkillsByGameOrder } from '@/utils/constants';
import { logger } from '@/utils/logger';
import {
  buildSkillKeyAliases,
  collapseSkillOffsets,
  getNamedSkillRewardKey,
  readSkillObjective,
  resolveSkillKey as resolveSkillAliasKey,
  sumQuestSkillRewards,
  type CollapsedSkillOffset,
} from '@/utils/skillHelpers';
import type { Task } from '@/types/tarkov';
interface SkillMetadata {
  key: string;
  id?: string;
  name: string;
  requiredByTasks: string[];
  requiredLevels: number[];
  rewardedByTasks: string[];
  imageLink?: string;
}
/** One quest objective or reward that names a skill, in task order. */
type SkillReference = {
  imageLink?: string;
  requiredLevel: number;
  skillId?: string;
  skillKey: string;
  skillName: string;
  source: 'objective' | 'reward';
  taskName: string;
};
const readObjectiveSkillReferences = (task: Task, taskName: string): SkillReference[] =>
  (task.objectives ?? []).flatMap((objective) => {
    const skill = readSkillObjective(objective);
    if (!skill) return [];
    const { imageLink, requiredLevel, skillId, skillKey, skillName } = skill;
    return [
      { imageLink, requiredLevel, skillId, skillKey, skillName, source: 'objective', taskName },
    ];
  });
const readRewardSkillReferences = (task: Task, taskName: string): SkillReference[] =>
  (task.finishRewards?.skillLevelReward ?? []).flatMap((reward) => {
    const skillKey = getNamedSkillRewardKey(reward);
    if (!skillKey) return [];
    const { name: skillName, skill } = reward;
    return [
      {
        imageLink: skill?.imageLink,
        requiredLevel: 0,
        skillId: skill?.id,
        skillKey,
        skillName,
        source: 'reward',
        taskName,
      },
    ];
  });
const readTaskSkillReferences = (task: Task): SkillReference[] => {
  const taskName = task.name;
  if (!taskName) return [];
  return [
    ...readObjectiveSkillReferences(task, taskName),
    ...readRewardSkillReferences(task, taskName),
  ];
};
const groupSkillReferences = (references: SkillReference[]): SkillReference[][] => {
  const groups = new Map<string, SkillReference[]>();
  for (const reference of references) {
    const group = groups.get(reference.skillKey);
    if (group) group.push(reference);
    else groups.set(reference.skillKey, [reference]);
  }
  return [...groups.values()];
};
/** The first reference that has the detail wins; otherwise the first reference's value stays. */
const pickSkillDetail = (
  references: [SkillReference, ...SkillReference[]],
  detail: 'imageLink' | 'skillId'
): string | undefined =>
  references.find((reference) => reference[detail])?.[detail] ?? references[0][detail];
const taskNamesFrom = (references: SkillReference[], source: SkillReference['source']) =>
  references
    .filter((reference) => reference.source === source)
    .map((reference) => reference.taskName);
const collectRequiredLevels = (references: SkillReference[]): number[] =>
  [...new Set(references.map((reference) => reference.requiredLevel))]
    .filter((level) => level > 0)
    .sort((a, b) => a - b);
const buildSkillMetadata = (references: SkillReference[]): SkillMetadata => {
  const group = references as [SkillReference, ...SkillReference[]];
  return {
    key: group[0].skillKey,
    id: pickSkillDetail(group, 'skillId'),
    name: group[0].skillName,
    requiredByTasks: taskNamesFrom(group, 'objective'),
    requiredLevels: collectRequiredLevels(group),
    rewardedByTasks: taskNamesFrom(group, 'reward'),
    imageLink: pickSkillDetail(group, 'imageLink'),
  };
};
const compareSkillPriority = (a: SkillMetadata, b: SkillMetadata): number => {
  const aRequired = a.requiredByTasks.length > 0;
  const bRequired = b.requiredByTasks.length > 0;
  if (aRequired !== bRequired) return bRequired ? 1 : -1;
  return a.name.localeCompare(b.name);
};
const needsSkillOffsetMigration = (
  skillKey: string,
  resolvedSkillKey: string,
  migrated: Map<string, CollapsedSkillOffset>
): boolean =>
  resolvedSkillKey !== skillKey || migrated.get(resolvedSkillKey)?.sourceKey !== skillKey;
export function useSkillCalculation() {
  const tarkovStore = useTarkovStore();
  const metadataStore = useMetadataStore();
  const preferencesStore = usePreferencesStore();
  let migratingSkillOffsets = false;
  const isTaskSuccessful = (taskId: string) =>
    tarkovStore.isTaskComplete(taskId) && !tarkovStore.isTaskFailed(taskId);
  const allGameSkills = computed<SkillMetadata[]>(() => {
    const references = metadataStore.tasks.flatMap(readTaskSkillReferences);
    const skills = groupSkillReferences(references).map(buildSkillMetadata);
    if (preferencesStore.getSkillSortMode === 'ingame') {
      return sortSkillsByGameOrder(skills);
    }
    return skills.sort(compareSkillPriority);
  });
  const skillKeyAliases = computed(() => {
    return buildSkillKeyAliases(metadataStore.tasks);
  });
  const resolveSkillKey = (skillKeyOrName: string): string => {
    return resolveSkillAliasKey(skillKeyOrName, skillKeyAliases.value);
  };
  const calculatedQuestSkills = computed(() =>
    sumQuestSkillRewards(metadataStore.tasks, isTaskSuccessful)
  );
  const totalSkills = computed(() => {
    const result: { [skillName: string]: number } = {};
    const offsets = tarkovStore.getAllSkillOffsets();
    Object.entries(calculatedQuestSkills.value).forEach(([skillName, level]) => {
      result[skillName] = level;
    });
    const collapsedOffsets = collapseSkillOffsets(offsets, resolveSkillKey);
    collapsedOffsets.forEach((entry, skillName) => {
      result[skillName] = (result[skillName] || 0) + entry.offset;
    });
    return result;
  });
  const getSkillLevel = (skillName: string): number => {
    const resolvedSkillKey = resolveSkillKey(skillName);
    return totalSkills.value[resolvedSkillKey] || 0;
  };
  const getQuestSkillLevel = (skillName: string): number => {
    const resolvedSkillKey = resolveSkillKey(skillName);
    return calculatedQuestSkills.value[resolvedSkillKey] || 0;
  };
  const getSkillOffset = (skillName: string): number => {
    const resolvedSkillKey = resolveSkillKey(skillName);
    return tarkovStore.getSkillOffset(resolvedSkillKey);
  };
  const setSkillOffset = (skillName: string, offset: number) => {
    const resolvedSkillKey = resolveSkillKey(skillName);
    tarkovStore.setSkillOffset(resolvedSkillKey, offset);
  };
  const setTotalSkillLevel = (skillName: string, totalLevel: number): boolean => {
    if (typeof totalLevel !== 'number' || !Number.isFinite(totalLevel)) {
      logger.error(
        `[useSkillCalculation] Invalid totalLevel "${totalLevel}" for skill "${skillName}"`
      );
      return false;
    }
    const validatedLevel = Math.min(MAX_SKILL_LEVEL, Math.max(0, totalLevel));
    const normalizedLevel = Number(validatedLevel.toFixed(2));
    const resolvedSkillKey = resolveSkillKey(skillName);
    const questLevel = calculatedQuestSkills.value[resolvedSkillKey] || 0;
    const offset = Number((normalizedLevel - questLevel).toFixed(2));
    tarkovStore.setSkillOffset(resolvedSkillKey, offset);
    return true;
  };
  const resetSkillOffset = (skillName: string) => {
    const resolvedSkillKey = resolveSkillKey(skillName);
    if (resolvedSkillKey !== skillName && tarkovStore.getSkillOffset(skillName) !== 0) {
      tarkovStore.resetSkillOffset(skillName);
    }
    tarkovStore.resetSkillOffset(resolvedSkillKey);
  };
  const restoreSkillOffsets = (snapshot: Record<string, number>) => {
    try {
      Object.entries(snapshot).forEach(([key, value]) => {
        tarkovStore.setSkillOffset(key, value);
      });
    } catch (rollbackError) {
      logger.error('[useSkillCalculation] Rollback also failed:', rollbackError);
    }
  };
  /** Clears every stored key, then writes the collapsed offsets; restores the stored ones on failure. */
  const writeMigratedSkillOffsets = (
    offsets: Record<string, number>,
    migrated: Map<string, CollapsedSkillOffset>
  ): boolean => {
    const snapshot = { ...offsets };
    try {
      Object.keys(offsets).forEach((skillKey) => {
        tarkovStore.resetSkillOffset(skillKey);
      });
      migrated.forEach((entry, skillKey) => {
        tarkovStore.setSkillOffset(skillKey, entry.offset);
      });
      return true;
    } catch (error) {
      logger.error('[useSkillCalculation] Skill offset migration failed, restoring:', error);
      restoreSkillOffsets(snapshot);
      return false;
    }
  };
  const migrateLegacySkillOffsets = (): boolean => {
    if (migratingSkillOffsets) return false;
    const offsets = tarkovStore.getAllSkillOffsets();
    const skillKeys = Object.keys(offsets);
    if (!skillKeys.length) return false;
    const migrated = collapseSkillOffsets(offsets, resolveSkillKey);
    const hasChanges = skillKeys.some((skillKey) =>
      needsSkillOffsetMigration(skillKey, resolveSkillKey(skillKey), migrated)
    );
    if (!hasChanges) return false;
    migratingSkillOffsets = true;
    try {
      return writeMigratedSkillOffsets(offsets, migrated);
    } finally {
      migratingSkillOffsets = false;
    }
  };
  const allSkillNames = computed(() => {
    const names = new Set<string>();
    allGameSkills.value.forEach((skill) => names.add(skill.name));
    const skillNameByKey = new Map(allGameSkills.value.map((skill) => [skill.key, skill.name]));
    Object.keys(tarkovStore.getAllSkillOffsets()).forEach((name) => {
      const resolvedSkillKey = resolveSkillKey(name);
      names.add(skillNameByKey.get(resolvedSkillKey) ?? name);
    });
    return Array.from(names).sort();
  });
  const getSkillMetadata = (skillName: string) => {
    const resolvedSkillKey = resolveSkillKey(skillName);
    return allGameSkills.value.find((skill) => skill.key === resolvedSkillKey) || null;
  };
  return {
    calculatedQuestSkills,
    totalSkills,
    allSkillNames,
    allGameSkills,
    getSkillLevel,
    getQuestSkillLevel,
    getSkillOffset,
    getSkillMetadata,
    setSkillOffset,
    setTotalSkillLevel,
    resetSkillOffset,
    migrateLegacySkillOffsets,
  };
}
