export interface TaskListCardRect {
  bottom: number;
  taskId: string;
  top: number;
}
export interface TaskListScrollAnchor {
  /** Card top relative to the anchor line (below any fixed header) at capture time. */
  offsetTop: number;
  /** Rendered card order at capture time, so fallbacks follow what was seen. */
  taskIds: string[];
  taskId: string;
}
/**
 * Pick the first card still crossing the anchor line: the topmost card partly
 * visible below the fixed header. Cards scrolled wholly above the line (or
 * collapsed to zero height) are skipped, in any layout (list or grid).
 */
export function captureTaskListScrollAnchor(
  rects: readonly TaskListCardRect[],
  anchorLine: number
): TaskListScrollAnchor | null {
  for (const rect of rects) {
    if (!Number.isFinite(rect.top) || !Number.isFinite(rect.bottom)) continue;
    if (rect.bottom > anchorLine) {
      return {
        offsetTop: rect.top - anchorLine,
        taskId: rect.taskId,
        taskIds: rects.map((entry) => entry.taskId),
      };
    }
  }
  return null;
}
/**
 * Resolve which task to restore to the anchor position: the anchor itself when
 * it survives, otherwise its nearest surviving neighbour in the previous
 * order — the next task after it first (the card that slides into its place
 * when it is completed), then the nearest before it. Null when none survive.
 * Callers pass only the rendered candidates as `nextTaskIds`, so a survivor
 * reordered outside the rendered slice is skipped for the next fallback.
 */
export function resolveTaskListScrollAnchorTaskId(
  anchorTaskId: string,
  previousTaskIds: readonly string[],
  nextTaskIds: readonly string[]
): string | null {
  const nextTaskIdSet = new Set(nextTaskIds);
  if (nextTaskIdSet.has(anchorTaskId)) return anchorTaskId;
  const anchorIndex = previousTaskIds.indexOf(anchorTaskId);
  if (anchorIndex < 0) return null;
  const neighbours = [
    ...previousTaskIds.slice(anchorIndex + 1),
    ...previousTaskIds.slice(0, anchorIndex).reverse(),
  ];
  return neighbours.find((taskId) => nextTaskIdSet.has(taskId)) ?? null;
}
/**
 * A filtered-list change preserves the loaded batches only when the deliberate
 * context (view, status, user, map, trader, sort, search, filters, mode) is
 * unchanged since the previous list. Both keys must be present: without a
 * supplied context the change is treated as deliberate and resets paging.
 */
export function shouldPreserveLoadedTasks(
  previousContextKey: string | undefined,
  nextContextKey: string | undefined
): boolean {
  return previousContextKey !== undefined && previousContextKey === nextContextKey;
}
/**
 * Keep every loaded batch across a progress-caused change, clamped to the new
 * list length so a shrunk list still fills its last batch from below. At
 * least one batch stays loaded (the shallow-list case), and an empty list
 * loads nothing.
 */
export function resolvePreservedVisibleTaskCount(
  currentVisibleTaskCount: number,
  batchSize: number,
  nextTaskCount: number
): number {
  if (nextTaskCount <= 0) return 0;
  const loaded = Math.max(currentVisibleTaskCount, batchSize, 0);
  return Math.min(loaded, nextTaskCount);
}
