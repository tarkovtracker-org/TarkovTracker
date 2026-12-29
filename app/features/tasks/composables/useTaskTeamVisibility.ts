import { usePreferencesStore } from '@/stores/usePreferences';
import { useTeamStore } from '@/stores/useTeamStore';
import { isSelfHiddenInTeamView } from '@/types/taskFilter';
/**
 * Which team members the task views show. One person is a personal view, several are combined, so
 * the saved user view follows from who is shown instead of being a separate choice.
 */
export function useTaskTeamVisibility() {
  const preferencesStore = usePreferencesStore();
  const teamStore = useTeamStore();
  const teammates = computed<string[]>(() => teamStore.teammates || []);
  const members = computed(() => ['self', ...teammates.value]);
  const isMemberHidden = (id: string): boolean =>
    id === 'self' ? isSelfHiddenInTeamView(preferencesStore) : preferencesStore.teamIsHidden(id);
  const shownIds = computed(() => {
    const userView = preferencesStore.getTaskUserView;
    if (userView !== 'all') return members.value.filter((id) => id === userView);
    const shown = members.value.filter((id) => !isMemberHidden(id));
    return shown.length > 0 ? shown : ['self'];
  });
  const isShown = (id: string) => shownIds.value.includes(id);
  const isLastShown = (id: string) => shownIds.value.length === 1 && isShown(id);
  const isEveryoneShown = computed(() => shownIds.value.length === members.value.length);
  const setMemberHidden = (id: string, hidden: boolean) => {
    if ((preferencesStore.teamHide?.[id] === true) !== hidden) preferencesStore.toggleHidden(id);
  };
  const showTogether = (ids: string[]) => {
    for (const id of members.value) setMemberHidden(id, !ids.includes(id));
    preferencesStore.setQuestTeamHideAll(false);
    preferencesStore.setTaskUserView('all');
  };
  /** Other teammates keep their saved visibility, unless a blanket hide has to give way. */
  const showOnly = (id: string) => {
    if (id !== 'self' && preferencesStore.taskTeamAllHidden) {
      for (const teammate of teammates.value) setMemberHidden(teammate, teammate !== id);
      preferencesStore.setQuestTeamHideAll(false);
    }
    setMemberHidden(id, false);
    preferencesStore.setTaskUserView(id);
  };
  const toggleMember = (id: string) => {
    if (isLastShown(id)) return;
    const next = members.value.filter((member) => (member === id) !== isShown(member));
    if (next.length === 1) showOnly(next[0]!);
    else showTogether(next);
  };
  const showEveryone = () => showTogether(members.value);
  return {
    teammates,
    members,
    shownIds,
    isMemberHidden,
    isShown,
    isLastShown,
    isEveryoneShown,
    toggleMember,
    showOnly,
    showEveryone,
  };
}
