import {
  reconcileTaskIdList,
  resolveTaskId,
} from '@tarkovtracker/progress-contracts/taskIdAliases';
import { getActivePinia } from 'pinia';
import { taskAliasesForMode } from '@/stores/tarkov/taskIdentityProgress';
import { useMetadataStore } from '@/stores/useMetadata';
const taskPreferenceCatalog = () => {
  const pinia = getActivePinia();
  if (!pinia?.state.value[useMetadataStore.$id]) return;
  const { currentGameMode, tasksCoreGameMode, taskIdAliases, taskById } = useMetadataStore(pinia);
  // The requested mode changes before the new catalog arrives.
  if (tasksCoreGameMode !== currentGameMode) return;
  const aliases = taskAliasesForMode(taskIdAliases, tasksCoreGameMode);
  if (aliases) return { aliases, taskById };
};
/** Resolve the IDs displayed by the current catalog, leaving saved preferences untouched. */
export const projectTaskPreferences = (ids: string[]): string[] => {
  if (ids.length === 0) return ids;
  const catalog = taskPreferenceCatalog();
  if (!catalog) return ids;
  const { aliases, taskById } = catalog;
  // A cached catalog can still display a retired ID after a live response supplied the ledger.
  const retiredIds = new Map(Object.entries(aliases.tasks).map(([retired, id]) => [id, retired]));
  return reconcileTaskIdList(ids, aliases).map((id) => {
    const retired = retiredIds.get(id);
    return retired && taskById.has(retired) && !taskById.has(id) ? retired : id;
  });
};
const resolveTaskPreference = () => {
  const aliases = taskPreferenceCatalog()?.aliases;
  return (id: string) => (aliases ? resolveTaskId(id, aliases) : id);
};
export const toggleTaskPreference = (saved: string[], taskId: string): string[] => {
  const resolveId = resolveTaskPreference();
  const target = resolveId(taskId);
  const remaining = saved.filter((id) => resolveId(id) !== target);
  return remaining.length < saved.length ? remaining : [...saved, target];
};
export const removeTaskPreferences = (saved: string[], taskIds: readonly string[]): string[] => {
  const resolveId = resolveTaskPreference();
  const targets = new Set(taskIds.map(resolveId));
  return saved.filter((id) => !targets.has(resolveId(id)));
};
export const hideOtherMapTasks = (
  saved: string[],
  visibleTaskId: string,
  mapTaskIds: readonly string[]
): string[] => {
  const resolveId = resolveTaskPreference();
  const visible = resolveId(visibleTaskId);
  const hidden = saved.filter((id) => resolveId(id) !== visible);
  const additions = new Set(mapTaskIds.map(resolveId));
  additions.delete(visible);
  for (const id of hidden) additions.delete(resolveId(id));
  return [...new Set([...hidden, ...additions])];
};
