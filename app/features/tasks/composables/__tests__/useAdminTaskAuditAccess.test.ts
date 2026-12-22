// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import { useAdminTaskAuditAccess } from '@/features/tasks/composables/useAdminTaskAuditAccess';
const user = reactive({ loggedIn: false, id: 'user' as string | null });
const hasInitiallyLoaded = ref(false);
const loadError = ref<string | null>(null);
const systemStore = reactive({ isAdmin: true, user_id: 'user' });
mockNuxtImport('useNuxtApp', () => () => ({ $supabase: { user } }));
vi.mock('@/stores/useSystemStore', () => ({
  useSystemStore: () => systemStore,
  useSystemStoreWithSupabase: () => ({ hasInitiallyLoaded, loadError }),
}));
it('requires a loaded admin role belonging to the current authenticated user', () => {
  const access = useAdminTaskAuditAccess();
  expect(access.value).toBe(false);
  user.loggedIn = true;
  expect(access.value).toBe(false);
  hasInitiallyLoaded.value = true;
  expect(access.value).toBe(true);
  loadError.value = 'failure';
  expect(access.value).toBe(false);
  loadError.value = null;
  user.id = null;
  expect(access.value).toBe(false);
  user.id = 'other';
  expect(access.value).toBe(false);
  user.id = 'user';
  systemStore.isAdmin = false;
  expect(access.value).toBe(false);
  systemStore.isAdmin = true;
  user.loggedIn = false;
  expect(access.value).toBe(false);
});
