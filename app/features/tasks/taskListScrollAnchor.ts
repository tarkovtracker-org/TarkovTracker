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
    if (rect.bottom > rect.top && rect.bottom > anchorLine) {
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
 * Callers pass only the currently rendered, positive-height candidates as
 * `nextTaskIds`, so a survivor that is not rendered is skipped for the next
 * fallback.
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
 * Clamp the saved offset when restoring a replacement card: a tall removed
 * card can sit mostly above the anchor line (large negative offset), and
 * applying that to a shorter replacement would hide it wholly above the
 * header. For a non-positive offset the extent visible below the line is
 * `targetCardHeight + offsetTop`, so keep at least `min(48, height)` of the
 * replacement below the line (all of it when the card is 48px or shorter):
 * the offset must stay at or above `min(48, height) - height`. The anchor
 * card itself, non-negative offsets, and non-positive heights are unchanged.
 */
export function clampTaskListScrollAnchorOffsetForCard(
  anchorOffsetTop: number,
  targetCardHeight: number,
  isReplacementCard: boolean
): number {
  if (!isReplacementCard || anchorOffsetTop >= 0) return anchorOffsetTop;
  if (!Number.isFinite(targetCardHeight) || targetCardHeight <= 0) return anchorOffsetTop;
  return Math.max(anchorOffsetTop, Math.min(48, targetCardHeight) - targetCardHeight);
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
