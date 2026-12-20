import { sanitizeProfileCustomization, type ProfileCustomization } from '@/utils/profileAppearance';
import type { SupabaseClient } from '@supabase/supabase-js';
type PublishedAppearance = { appearance: ProfileCustomization; tarkovUid: number | null };
type State = 'idle' | 'loading' | 'saving' | 'error';
const toSafeUid = (uid: unknown) =>
  typeof uid === 'number' && Number.isSafeInteger(uid) && uid > 0 ? uid : null;
export const usePublishedProfileAppearance = (
  client: SupabaseClient,
  owner: Readonly<Ref<string | null>>,
  seedDraft: (appearance: ProfileCustomization) => void
) => {
  const published = shallowRef<PublishedAppearance | null>(null);
  const state = ref<State>('idle');
  let generation = 0;
  const isCurrent = (request: number, ownerId: string) =>
    request === generation && owner.value === ownerId;
  const load = async (ownerId: string, request: number) => {
    try {
      const { data, error } = await client
        .from('user_profile_appearance')
        .select('appearance,tarkov_uid')
        .eq('user_id', ownerId)
        .maybeSingle();
      if (error) throw error;
      if (!isCurrent(request, ownerId)) return;
      if (data) {
        const appearance = sanitizeProfileCustomization(data.appearance);
        published.value = { appearance, tarkovUid: toSafeUid(data.tarkov_uid) };
        seedDraft(appearance);
      }
      state.value = 'idle';
    } catch {
      if (isCurrent(request, ownerId)) state.value = 'error';
    }
  };
  watch(
    owner,
    (ownerId) => {
      const request = ++generation;
      published.value = null;
      state.value = ownerId ? 'loading' : 'idle';
      if (ownerId) void load(ownerId, request);
    },
    { immediate: true, flush: 'sync' }
  );
  const write = async (snapshot: PublishedAppearance | null) => {
    const ownerId = owner.value;
    if (!ownerId || state.value === 'saving' || state.value === 'loading') return;
    const request = ++generation;
    state.value = 'saving';
    try {
      const table = client.from('user_profile_appearance');
      const { error } = await (snapshot
        ? table.upsert({
            user_id: ownerId,
            appearance: snapshot.appearance,
            tarkov_uid: snapshot.tarkovUid,
          })
        : table.delete().eq('user_id', ownerId));
      if (error) throw error;
      if (!isCurrent(request, ownerId)) return;
      published.value = snapshot;
      state.value = 'idle';
    } catch {
      if (isCurrent(request, ownerId)) state.value = 'error';
    }
  };
  const publish = (appearance: ProfileCustomization, uid: number | null) =>
    write({ appearance: sanitizeProfileCustomization(appearance), tarkovUid: toSafeUid(uid) });
  return { published, state, publish, unpublish: () => write(null) };
};
