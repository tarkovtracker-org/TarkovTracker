// @vitest-environment happy-dom
import { afterEach, expect, it } from 'vitest';
import { ref } from 'vue';
import {
  DEFAULT_PROFILE_CUSTOMIZATION,
  useProfileCustomization,
} from '@/features/profile/profileCustomization';
import { STORAGE_KEYS } from '@/utils/storageKeys';
const keyA = `${STORAGE_KEYS.profileCustomization}:a`;
const keyB = `${STORAGE_KEYS.profileCustomization}:b`;
afterEach(() => {
  localStorage.removeItem(keyA);
  localStorage.removeItem(keyB);
});
it('applies a same-tick update to the newly selected account’s saved appearance', () => {
  const a = { ...DEFAULT_PROFILE_CUSTOMIZATION, accent: 'usec', banner: 'tour', bio: 'A' };
  const b = {
    ...DEFAULT_PROFILE_CUSTOMIZATION,
    accent: 'bear',
    banner: 'blue_fire',
    bio: 'B',
    tags: ['solo'],
  };
  localStorage.setItem(keyA, JSON.stringify(a));
  localStorage.setItem(keyB, JSON.stringify(b));
  const ownerKey = ref('a');
  const { customization, update } = useProfileCustomization(ownerKey);
  expect(customization.value).toEqual(a);
  ownerKey.value = 'b';
  update({ accent: 'labs' });
  const expected = { ...b, accent: 'labs' };
  expect(customization.value).toEqual(expected);
  expect(JSON.parse(localStorage.getItem(keyB) ?? 'null')).toEqual(expected);
  expect(localStorage.getItem(keyA)).toBe(JSON.stringify(a));
});
