import { MAX_SKILL_LEVEL } from '@/utils/constants';
import { logger } from '@/utils/logger';
import type { SkillLevelReward, Task, TaskObjective } from '@/types/tarkov';
export const normalizeSkillToken = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};
/**
 * Turns a game skill identifier such as `AimDrills` into a display name (`Aim Drills`).
 * Uppercase runs stay together, so acronyms like `DMR` and `SMG` are not spaced out.
 */
export const formatSkillName = (skillName: string): string =>
  skillName
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z](?!s\b)[a-z])/g, '$1 $2');
/**
 * Returns the lowest required level the current level does not meet yet, or null when every
 * requirement is met. Expects `requiredLevels` sorted ascending.
 */
export const getNextRequiredLevel = (requiredLevels: number[], level: number): number | null =>
  requiredLevels.find((requiredLevel) => level < requiredLevel) ?? null;
const SKILL_LEVEL_TEXT_PATTERN = /^\d*\.?\d{0,2}$/;
/** Keys that move the caret, delete, or leave a level input without typing a character. */
const SKILL_LEVEL_EDITING_KEYS = new Set([
  'Backspace',
  'Delete',
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
  'Home',
  'End',
  'PageUp',
  'PageDown',
  'Tab',
  'Enter',
]);
/** Sign and exponent keys a level input drops without warning about the level limit. */
const SKILL_LEVEL_BLOCKED_KEYS = new Set(['-', '+', 'e']);
type SkillLevelKeystroke = Pick<KeyboardEvent, 'ctrlKey' | 'key' | 'metaKey'>;
type SkillLevelInputState = Pick<HTMLInputElement, 'selectionEnd' | 'selectionStart' | 'value'>;
/** `allow` lets the key through, `block` drops it, and `warn` drops it with the level limit warning. */
type SkillLevelKeystrokeOutcome = 'allow' | 'block' | 'warn';
const isPassthroughKeystroke = ({ ctrlKey, key, metaKey }: SkillLevelKeystroke): boolean =>
  ctrlKey || metaKey || SKILL_LEVEL_EDITING_KEYS.has(key);
const typeIntoSkillLevelInput = (input: SkillLevelInputState, key: string): string => {
  const { value } = input;
  const selectionStart = input.selectionStart ?? 0;
  const selectionEnd = input.selectionEnd ?? value.length;
  return value.slice(0, selectionStart) + key + value.slice(selectionEnd);
};
/** Digits with at most two decimals that parse to a level no higher than the maximum. */
const isTypableSkillLevel = (text: string): boolean => {
  const level = parseFloat(text);
  return SKILL_LEVEL_TEXT_PATTERN.test(text) && !Number.isNaN(level) && level <= MAX_SKILL_LEVEL;
};
const classifyTypedKey = (
  input: SkillLevelInputState | null,
  key: string
): SkillLevelKeystrokeOutcome =>
  !input || isTypableSkillLevel(typeIntoSkillLevelInput(input, key)) ? 'allow' : 'warn';
/**
 * Decides a keydown in a skill level input from the value it would produce. Shortcuts and editing
 * keys pass, and a keystroke outside a level input is never blocked.
 */
export const classifySkillLevelKeystroke = (
  keystroke: SkillLevelKeystroke,
  input: SkillLevelInputState | null
): SkillLevelKeystrokeOutcome => {
  if (isPassthroughKeystroke(keystroke)) return 'allow';
  if (SKILL_LEVEL_BLOCKED_KEYS.has(keystroke.key)) return 'block';
  return classifyTypedKey(input, keystroke.key);
};
export const getCanonicalSkillKey = (
  skillName: string | null | undefined,
  skillId?: string | null
): string | null => {
  return normalizeSkillToken(skillId) ?? normalizeSkillToken(skillName);
};
export type SkillObjectiveDetails = {
  skillKey: string;
  skillName: string;
  skillId?: string;
  requiredLevel: number;
  imageLink?: string;
};
export const readSkillObjective = (objective: TaskObjective): SkillObjectiveDetails | null => {
  const { skillLevel } = objective;
  const skillName = normalizeSkillToken(skillLevel?.name);
  if (objective.type !== 'skill' || !skillLevel || !skillName) return null;
  const skillId = skillLevel.skill?.id;
  const skillKey = getCanonicalSkillKey(skillName, skillId);
  if (!skillKey) return null;
  return {
    skillKey,
    skillName,
    skillId,
    requiredLevel: skillLevel.level || 0,
    imageLink: skillLevel.skill?.imageLink,
  };
};
const getSkillRewardKey = (reward: SkillLevelReward | undefined): string | null =>
  getCanonicalSkillKey(reward?.name, reward?.skill?.id);
export const getNamedSkillRewardKey = (reward: SkillLevelReward): string | null =>
  reward?.name ? getSkillRewardKey(reward) : null;
export const buildSkillKeyAliases = (tasks: Task[]): Map<string, string> => {
  const aliases = new Map<string, string>();
  tasks.forEach((task) => {
    task.objectives?.forEach((objective) => {
      const skill = readSkillObjective(objective);
      if (!skill) return;
      aliases.set(skill.skillKey, skill.skillKey);
      aliases.set(skill.skillName, skill.skillKey);
      if (skill.skillId) {
        aliases.set(skill.skillId, skill.skillKey);
      }
    });
    task.finishRewards?.skillLevelReward?.forEach((reward) => {
      const skillKey = getNamedSkillRewardKey(reward);
      if (!skillKey) return;
      const { name: skillName, skill } = reward;
      const skillId = skill?.id;
      aliases.set(skillKey, skillKey);
      aliases.set(skillName, skillKey);
      if (skillId) {
        aliases.set(skillId, skillKey);
      }
    });
  });
  return aliases;
};
export const resolveSkillKey = (
  skillName: string,
  aliases: ReadonlyMap<string, string>
): string => {
  const normalizedSkillName = normalizeSkillToken(skillName);
  if (!normalizedSkillName) return skillName;
  return aliases.get(normalizedSkillName) ?? normalizedSkillName;
};
export type CollapsedSkillOffset = {
  offset: number;
  sourceKey: string;
  isCanonical: boolean;
};
const normalizeSkillOffset = (skillKey: string, rawOffset: number): number => {
  if (Number.isFinite(rawOffset)) return Number(rawOffset.toFixed(2));
  logger.warn(
    `[collapseSkillOffsets] Non-finite offset "${rawOffset}" for key "${skillKey}" — defaulting to 0`
  );
  return 0;
};
/**
 * A canonical key beats its aliases; between entries of the same kind, the larger absolute
 * offset wins and the earlier entry keeps a tie.
 */
const outranksCollapsedOffset = (
  candidate: CollapsedSkillOffset,
  existing: CollapsedSkillOffset | undefined
): boolean => {
  if (!existing) return true;
  if (candidate.isCanonical !== existing.isCanonical) return candidate.isCanonical;
  return Math.abs(candidate.offset) > Math.abs(existing.offset);
};
export const collapseSkillOffsets = (
  offsets: Record<string, number> | null | undefined,
  resolveSkillKey: (skillKey: string) => string
): Map<string, CollapsedSkillOffset> => {
  const collapsed = new Map<string, CollapsedSkillOffset>();
  for (const [skillKey, rawOffset] of Object.entries(offsets ?? {})) {
    const resolvedSkillKey = resolveSkillKey(skillKey);
    const candidate: CollapsedSkillOffset = {
      offset: normalizeSkillOffset(skillKey, rawOffset),
      sourceKey: skillKey,
      isCanonical: resolvedSkillKey === skillKey,
    };
    if (outranksCollapsedOffset(candidate, collapsed.get(resolvedSkillKey))) {
      collapsed.set(resolvedSkillKey, candidate);
    }
  }
  return collapsed;
};
export function sumQuestSkillRewards(
  tasks: Task[],
  isTaskSuccessful: (taskId: string) => boolean
): Record<string, number> {
  const totals: Record<string, number> = {};
  tasks
    .filter((task) => isTaskSuccessful(task.id))
    .forEach((task) => {
      const rewards = task.finishRewards?.skillLevelReward || [];
      rewards.forEach((reward) => {
        const skillKey = getSkillRewardKey(reward);
        if (!skillKey) return;
        totals[skillKey] = (totals[skillKey] || 0) + (reward.level || 0);
      });
    });
  return totals;
}
