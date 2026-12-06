export type ActionButtonState = 'locked' | 'complete' | 'hotwheels' | 'available' | 'none';
type TaskActionOptions = {
  isOurFaction: boolean;
  isFailed: boolean;
  isLocked: boolean;
  /** Evaluated only for locked tasks. */
  canMarkAvailable: () => boolean;
  isComplete: boolean;
  showHotWheelsFail: boolean;
};
const TASK_ACTION_RULES: Array<{
  matches: (options: TaskActionOptions) => boolean;
  state: ActionButtonState;
}> = [
  { matches: ({ isOurFaction }) => !isOurFaction, state: 'none' },
  { matches: ({ isFailed }) => isFailed, state: 'complete' },
  {
    matches: ({ isLocked, canMarkAvailable }) => isLocked && canMarkAvailable(),
    state: 'locked',
  },
  { matches: ({ isLocked }) => isLocked, state: 'none' },
  { matches: ({ isComplete }) => isComplete, state: 'complete' },
  {
    matches: ({ showHotWheelsFail }) => showHotWheelsFail,
    state: 'hotwheels',
  },
];
export const resolveTaskActionButtonState = (options: TaskActionOptions): ActionButtonState =>
  TASK_ACTION_RULES.find(({ matches }) => matches(options))?.state ?? 'available';
