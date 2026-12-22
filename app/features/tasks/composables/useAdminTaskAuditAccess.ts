import { useSystemStore, useSystemStoreWithSupabase } from '@/stores/useSystemStore';
/** Client-side UX gate for public catalog diagnostics; no private data or privileged action. */
export const useAdminTaskAuditAccess = () => {
  const systemStore = useSystemStore();
  const { hasInitiallyLoaded, loadError } = useSystemStoreWithSupabase();
  const { $supabase } = useNuxtApp();
  const activeUserId = computed(() => ($supabase.user.loggedIn ? $supabase.user.id : null));
  const loadedAdmin = computed(
    () => hasInitiallyLoaded.value && !loadError.value && systemStore.isAdmin
  );
  return computed(
    () =>
      Boolean(activeUserId.value) && loadedAdmin.value && systemStore.user_id === activeUserId.value
  );
};
