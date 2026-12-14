import type { ApiTaskUpdateEntry } from '@tarkovtracker/progress-contracts/apiTaskUpdates';
export interface TaskObjectiveProgress {
  count?: number;
  complete?: boolean;
  timestamp?: number;
}
export interface TaskCompletion {
  complete?: boolean;
  failed?: boolean;
  active?: boolean;
  timestamp?: number;
  manual?: boolean;
  /** Original EFT notification time, independent of the task's sync timestamp. */
  eftCompletedAt?: number;
}
/**
 * In-game availability confirmation for a task's server-side start gates, stored separately from
 * task status so confirming or clearing it can never rewrite a completion. `requirements` is the
 * exact normalized gate signature; an empty string is a clear. It is honoured only while not older
 * than the task's status timestamp, so a later reset/complete/fail on any device supersedes it.
 */
export interface TaskAvailabilityConfirmation {
  requirements: string;
  timestamp: number;
}
export interface HideoutPart {
  count?: number;
  complete?: boolean;
  timestamp?: number;
}
export interface HideoutModuleProgress {
  complete?: boolean;
  timestamp?: number;
}
export type ApiTaskUpdate = ApiTaskUpdateEntry;
export interface ApiUpdateMeta {
  id: string;
  at: number;
  source: 'api';
  tasks?: ApiTaskUpdate[];
  taskCount?: number;
}
export interface TraderProgress {
  level: number;
  reputation: number;
  automaticLoyalty?: boolean;
  resumeOnEligibility?: boolean;
  loyaltyUpdatedAt?: number;
  reputationCheckpoint?: {
    completedTaskIds: string[];
    excludedHistoricalTaskIds?: string[];
    timestamp: number;
    /** Wall time for comparing EFT notifications. The timestamp orders saved edits. */
    observedAt?: number;
    manual?: boolean;
    questRewardTracking?: 'paused' | 'new-only';
    resumedTracking?: { at: number; completedTaskIds: string[] };
  };
}
export const MANUAL_ACTIVITY_TYPES = ['task', 'hideout', 'item', 'system'] as const;
export type ManualActivityType = (typeof MANUAL_ACTIVITY_TYPES)[number];
export const MANUAL_ACTIVITY_ACTIONS = [
  'active',
  'complete',
  'uncomplete',
  'fail',
  'reset_failed',
  'upgrade',
  'needed',
  'sync',
  'available',
] as const;
export type ManualActivityAction = (typeof MANUAL_ACTIVITY_ACTIONS)[number];
/**
 * A user-initiated activity-log entry persisted inside the synced per-mode
 * progress blob, alongside `apiUpdateHistory`. `title` and `details` hold
 * already-translated display text captured when the action happened.
 */
export interface ManualActivityEntry {
  id: string;
  timestamp: number;
  type: ManualActivityType;
  action: ManualActivityAction;
  title: string;
  details?: string;
}
export interface UserProgressData {
  level: number;
  pmcFaction: 'USEC' | 'BEAR';
  displayName: string | null;
  taskObjectives: { [objectiveId: string]: TaskObjectiveProgress };
  taskCompletions: { [taskId: string]: TaskCompletion };
  taskAvailability?: { [taskId: string]: TaskAvailabilityConfirmation };
  hideoutParts: { [objectiveId: string]: HideoutPart };
  hideoutModules: { [hideoutId: string]: HideoutModuleProgress };
  traders: { [traderId: string]: TraderProgress };
  achievements?: Record<string, { complete: boolean; timestamp: number }>;
  skills: { [skillName: string]: number };
  prestigeLevel: number;
  /** Epoch ms when the current prestige run started; 0 or absent means not set. */
  prestigeStartedAt?: number;
  progressEpoch?: number;
  skillOffsets: { [skillName: string]: number };
  storyChapters: {
    [chapterId: string]: {
      complete?: boolean;
      timestamp?: number;
      objectives?: { [objectiveId: string]: { complete?: boolean; timestamp?: number } };
    };
  };
  lastApiUpdate?: ApiUpdateMeta;
  apiUpdateHistory?: ApiUpdateMeta[];
  manualActivityHistory?: ManualActivityEntry[];
  manualActivityEpoch?: number;
}
