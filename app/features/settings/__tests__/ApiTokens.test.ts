// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive } from 'vue';
const { mockCreateToken, mockDelete, mockEq, mockUpdate, mockUpdateSingle } = vi.hoisted(() => ({
  mockCreateToken: vi.fn(),
  mockDelete: vi.fn(),
  mockEq: vi.fn(),
  mockUpdate: vi.fn(),
  mockUpdateSingle: vi.fn(),
}));
const mockSupabaseUser = reactive({
  loggedIn: true,
  id: 'user-a',
});
const mockToast = {
  add: vi.fn(),
};
const pendingLoads = new Map<
  string,
  (value: {
    data: Array<{
      created_at: string;
      game_mode: 'pvp' | 'pve' | 'seasonal';
      is_active: boolean;
      last_used_at: string | null;
      note: string;
      permissions: string[];
      token_id: string;
      token_value: string | null;
      usage_count: number;
    }>;
    error: null;
  }) => void
>();
const pendingCreates = new Map<
  string,
  (value: { tokenId?: string; tokenValue?: string }) => void
>();
const mockFrom = vi.fn(() => {
  let deleteFilters: Record<string, string> = {};
  let currentUserId = '';
  const table = {
    delete: vi.fn(() => {
      deleteFilters = {};
      const chain = {
        eq: vi.fn((column: string, value: string) => {
          deleteFilters[column] = value;
          return chain;
        }),
        then: (
          onfulfilled: (value: unknown) => unknown,
          onrejected?: (reason: unknown) => unknown
        ) => Promise.resolve(mockDelete(deleteFilters)).then(onfulfilled, onrejected),
      };
      return chain;
    }),
    update: vi.fn((payload: Record<string, unknown>) => {
      mockUpdate(payload);
      return table;
    }),
    eq: vi.fn((column: string, value: string) => {
      mockEq(column, value);
      if (column === 'user_id') {
        currentUserId = value;
      }
      return table;
    }),
    order: vi.fn(
      () =>
        new Promise((resolve) => {
          pendingLoads.set(currentUserId, resolve);
        })
    ),
    select: vi.fn(() => table),
    single: vi.fn(() => mockUpdateSingle()),
  };
  return table;
});
const mockSupabaseClient = {
  from: mockFrom,
};
mockNuxtImport('useI18n', () => () => ({
  t: (key: string, params?: { name: string }) =>
    key.endsWith('.revoke_named') ? `${key} ${params?.name}` : key,
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: {
    user: mockSupabaseUser,
    client: mockSupabaseClient,
  },
}));
mockNuxtImport('useToast', () => () => mockToast);
vi.mock('@/composables/api/useEdgeFunctions', () => ({
  useEdgeFunctions: () => ({
    createToken: mockCreateToken,
  }),
}));
vi.mock('@/utils/logger', () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
  },
}));
const createWrapper = async () => {
  const { default: ApiTokens } = await import('@/features/settings/ApiTokens.vue');
  return mount(ApiTokens, {
    global: {
      stubs: {
        ApiTokenActivity: { template: '<div data-testid="activity-panel" />' },
        UAlert: {
          props: ['title', 'description'],
          template:
            '<div data-testid="alert"><span>{{ title }}</span><p>{{ description }}</p><slot /></div>',
        },
        UBadge: {
          template: '<span><slot /></span>',
        },
        UButton: {
          props: ['ariaLabel', 'disabled', 'loading', 'type'],
          emits: ['click'],
          template:
            '<button :type="type" :aria-label="ariaLabel" :disabled="disabled" :data-loading="loading" @click="$emit(\'click\')"><slot /></button>',
        },
        UCard: {
          template: '<div><slot /></div>',
        },
        UCheckbox: {
          props: ['modelValue'],
          emits: ['update:model-value'],
          template:
            '<input type="checkbox" :checked="modelValue" @change="$emit(\'update:model-value\', $event.target.checked)" />',
        },
        UFormField: {
          template: '<div><slot /></div>',
        },
        UIcon: true,
        UInput: {
          props: ['ariaLabel', 'modelValue'],
          emits: ['update:modelValue'],
          template:
            '<div><input :aria-label="ariaLabel" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" /><slot name="trailing" /></div>',
        },
        UModal: {
          props: ['open'],
          emits: ['update:open'],
          template:
            '<div v-if="open"><slot name="header" /><slot name="body" /><slot name="footer" :close="() => $emit(\'update:open\', false)" /></div>',
        },
        URadioGroup: {
          props: ['items', 'modelValue', 'valueKey'],
          emits: ['update:modelValue'],
          template:
            '<div><input v-for="item in items" :key="item[valueKey || \'value\']" type="radio" :checked="modelValue === item[valueKey || \'value\']" @change="$emit(\'update:modelValue\', item[valueKey || \'value\'])" /></div>',
        },
        UTooltip: {
          template: '<div><slot /></div>',
        },
      },
      mocks: {
        $t: (key: string) => key,
      },
    },
  });
};
const makeTokenRow = (
  userId: string,
  note: string,
  overrides: Partial<{
    created_at: string;
    game_mode: 'pvp' | 'pve' | 'seasonal';
    is_active: boolean;
    last_used_at: string | null;
    permissions: string[];
    token_id: string;
    token_value: string | null;
    usage_count: number;
  }> = {}
) => ({
  created_at: '2026-03-10T12:00:00.000Z',
  game_mode: 'pvp' as const,
  is_active: true,
  last_used_at: null,
  note,
  permissions: ['GP'],
  token_id: `${userId}-token`,
  token_value: `${userId}-value`,
  usage_count: 0,
  ...overrides,
});
const resolveLoad = (userId: string, note: string) => {
  pendingLoads.get(userId)?.({
    data: [makeTokenRow(userId, note)],
    error: null,
  });
};
const resolveLoadMany = (userId: string, rows: Array<ReturnType<typeof makeTokenRow>>) => {
  pendingLoads.get(userId)?.({
    data: rows,
    error: null,
  });
};
const resolveCreate = (userId: string, tokenValue: string) => {
  pendingCreates.get(userId)?.({
    tokenId: `${userId}-created-token`,
    tokenValue,
  });
  pendingCreates.delete(userId);
};
const clickButton = async (wrapper: Awaited<ReturnType<typeof createWrapper>>, label: string) => {
  const button = wrapper.findAll('button').find((candidate) => candidate.text() === label);
  expect(button).toBeTruthy();
  await button!.trigger('click');
};
describe('ApiTokens', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(globalThis.crypto.subtle, 'digest').mockResolvedValue(new Uint8Array(32).buffer);
    pendingLoads.clear();
    pendingCreates.clear();
    mockSupabaseUser.loggedIn = true;
    mockSupabaseUser.id = 'user-a';
    mockCreateToken.mockReset();
    mockEq.mockReset();
    mockUpdate.mockReset();
    mockUpdateSingle.mockReset();
    mockCreateToken.mockImplementation(
      () =>
        new Promise((resolve) => {
          pendingCreates.set(mockSupabaseUser.id, resolve);
        })
    );
    mockDelete.mockReset();
    mockDelete.mockResolvedValue({ error: null });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('copies a stored token with one success notification that omits the value', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue(undefined);
    await wrapper
      .get('button[aria-label="page.settings.card.apitokens.copy_token"]')
      .trigger('click');
    await flushPromises();
    expect(write).toHaveBeenCalledExactlyOnceWith('user-a-value');
    expect(mockToast.add.mock.calls).toEqual([
      [{ title: 'page.settings.card.apitokens.token_copied', color: 'success' }],
    ]);
  });
  it('masks stored and generated credentials and reports copy failure without the value', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    expect.soft(wrapper.get('code').attributes('data-clarity-mask')).toBe('true');
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    resolveCreate('user-a', 'generated-secret');
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    const field = wrapper
      .findAll('input')
      .find((input) => input.element.value === 'generated-secret');
    expect(field).toBeDefined();
    expect.soft(field?.element.closest('[data-clarity-mask="true"]')).toBeTruthy();
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    mockToast.add.mockClear();
    await wrapper
      .findAll('button[aria-label="page.settings.card.apitokens.copy_token"]')
      .at(-1)!
      .trigger('click');
    await flushPromises();
    expect(write).toHaveBeenCalledWith('generated-secret');
    expect(mockToast.add.mock.calls).toEqual([
      [{ title: 'page.settings.card.apitokens.copy_failed', color: 'error' }],
    ]);
  });
  it('ignores stale token loads after an account switch', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    expect(pendingLoads.has('user-a')).toBe(true);
    mockSupabaseUser.id = 'user-b';
    await flushPromises();
    expect(pendingLoads.has('user-b')).toBe(true);
    resolveLoad('user-b', 'Token B');
    await flushPromises();
    expect(wrapper.text()).toContain('Token B');
    expect(wrapper.text()).not.toContain('Token A');
    resolveLoad('user-a', 'Token A');
    await flushPromises();
    expect(wrapper.text()).toContain('Token B');
    expect(wrapper.text()).not.toContain('Token A');
  });
  it('toggles token activity, switches scope, and closes account activity when the account changes', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Token A');
    await flushPromises();
    const tokenButton = wrapper.get('button[aria-controls="api-activity-user-a-token"]');
    const accountButton = wrapper.get('button[aria-controls="api-token-activity"]');
    await tokenButton.trigger('click');
    expect(wrapper.find('#api-activity-user-a-token [data-testid="activity-panel"]').exists()).toBe(
      true
    );
    await tokenButton.trigger('click');
    expect(wrapper.find('[data-testid="activity-panel"]').exists()).toBe(false);
    await tokenButton.trigger('click');
    await accountButton.trigger('click');
    expect(tokenButton.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('#api-token-activity [data-testid="activity-panel"]').exists()).toBe(true);
    mockSupabaseUser.id = 'user-b';
    await flushPromises();
    expect(accountButton.attributes('aria-expanded')).toBe('false');
    expect(wrapper.find('[data-testid="activity-panel"]').exists()).toBe(false);
    wrapper.unmount();
  });
  it('ignores stale token creates after an account switch', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    expect(pendingCreates.has('user-a')).toBe(true);
    mockSupabaseUser.id = 'user-b';
    await flushPromises();
    expect(pendingLoads.has('user-b')).toBe(true);
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    expect(pendingCreates.has('user-b')).toBe(true);
    resolveCreate('user-b', 'user-b-created-value');
    await flushPromises();
    resolveLoad('user-b', 'Token B');
    await flushPromises();
    const successTitles = mockToast.add.mock.calls
      .map(([payload]) => payload.title)
      .filter((title) => title === 'page.settings.card.apitokens.create_token_success');
    expect(successTitles).toHaveLength(1);
    expect(wrapper.text()).toContain('Token B');
    expect(wrapper.text()).not.toContain('Token A');
    expect(
      wrapper
        .findAll('input')
        .some((input) => (input.element as HTMLInputElement).value === 'user-b-created-value')
    ).toBe(true);
    resolveCreate('user-a', 'user-a-created-value');
    await flushPromises();
    expect(
      wrapper
        .findAll('input')
        .some((input) => (input.element as HTMLInputElement).value === 'user-b-created-value')
    ).toBe(true);
    expect(
      wrapper
        .findAll('input')
        .some((input) => (input.element as HTMLInputElement).value === 'user-a-created-value')
    ).toBe(false);
    expect(wrapper.text()).toContain('Token B');
    expect(wrapper.text()).not.toContain('Token A');
    expect(
      mockToast.add.mock.calls.filter(
        ([payload]) => payload.title === 'page.settings.card.apitokens.create_token_success'
      )
    ).toHaveLength(1);
  });
  it('renames a token inline and trims the saved name', async () => {
    mockUpdateSingle.mockResolvedValueOnce({
      data: { token_id: 'user-a-token' },
      error: null,
    });
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    const editButton = wrapper.find(
      'button[aria-label="page.settings.card.apitokens.edit_name_aria"]'
    );
    expect(editButton.exists()).toBe(true);
    await editButton.trigger('click');
    const nameInput = wrapper.find('input[aria-label="page.settings.card.apitokens.edit_name"]');
    expect((nameInput.element as HTMLInputElement).value).toBe('Existing Token');
    const saveButton = wrapper.find('button[aria-label="page.settings.card.apitokens.save_name"]');
    expect(saveButton.attributes('disabled')).toBeDefined();
    await nameInput.setValue('  Renamed Token  ');
    expect(saveButton.attributes('disabled')).toBeUndefined();
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(mockUpdate).toHaveBeenCalledWith({ note: 'Renamed Token' });
    expect(mockEq).toHaveBeenCalledWith('token_id', 'user-a-token');
    expect(mockEq).toHaveBeenCalledWith('user_id', 'user-a');
    expect(wrapper.text()).toContain('Renamed Token');
    expect(wrapper.text()).not.toContain('Existing Token');
    expect(mockToast.add).toHaveBeenCalledWith({
      title: 'page.settings.card.apitokens.name_updated',
      color: 'success',
    });
  });
  it('allows clearing a token name back to the untitled fallback', async () => {
    mockUpdateSingle.mockResolvedValueOnce({
      data: { token_id: 'user-a-token' },
      error: null,
    });
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    await wrapper
      .find('button[aria-label="page.settings.card.apitokens.edit_name_aria"]')
      .trigger('click');
    await wrapper.find('input[aria-label="page.settings.card.apitokens.edit_name"]').setValue(' ');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(mockUpdate).toHaveBeenCalledWith({ note: null });
    expect(wrapper.text()).toContain('page.settings.card.apitokens.default_note');
  });
  it('keeps the name editor open when a rename fails', async () => {
    mockUpdateSingle.mockResolvedValueOnce({
      data: null,
      error: { message: 'Rename failed' },
    });
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    await wrapper
      .find('button[aria-label="page.settings.card.apitokens.edit_name_aria"]')
      .trigger('click');
    await wrapper
      .find('input[aria-label="page.settings.card.apitokens.edit_name"]')
      .setValue('Retry Token');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    expect(
      wrapper.find('input[aria-label="page.settings.card.apitokens.edit_name"]').exists()
    ).toBe(true);
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        description: 'Rename failed',
        title: 'page.settings.card.apitokens.name_update_error',
      })
    );
  });
  it('ignores a token rename response after an account switch', async () => {
    let resolveRename: ((value: { data: { token_id: string }; error: null }) => void) | undefined;
    mockUpdateSingle.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRename = resolve;
        })
    );
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Token A');
    await flushPromises();
    await wrapper
      .find('button[aria-label="page.settings.card.apitokens.edit_name_aria"]')
      .trigger('click');
    await wrapper
      .find('input[aria-label="page.settings.card.apitokens.edit_name"]')
      .setValue('Renamed Token A');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    mockSupabaseUser.id = 'user-b';
    await flushPromises();
    resolveRename?.({ data: { token_id: 'user-a-token' }, error: null });
    await flushPromises();
    expect(
      mockToast.add.mock.calls.filter(
        ([payload]) => payload.title === 'page.settings.card.apitokens.name_updated'
      )
    ).toHaveLength(0);
    expect(wrapper.text()).not.toContain('Renamed Token A');
  });
  it('applies a token rename to the current row after a concurrent list reload', async () => {
    let resolveRename: ((value: { data: { token_id: string }; error: null }) => void) | undefined;
    mockUpdateSingle.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveRename = resolve;
        })
    );
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoadMany('user-a', [
      makeTokenRow('user-a', 'Existing Token', { token_id: 'user-a-token' }),
      makeTokenRow('user-a', 'Other Token', { token_id: 'user-a-other-token' }),
    ]);
    await flushPromises();
    await wrapper
      .findAll('button[aria-label="page.settings.card.apitokens.edit_name_aria"]')[0]!
      .trigger('click');
    await wrapper
      .find('input[aria-label="page.settings.card.apitokens.edit_name"]')
      .setValue('Renamed Token');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    const revokeButtons = wrapper
      .findAll('button')
      .filter((button) => button.text() === 'page.settings.card.apitokens.revoke_button');
    expect(revokeButtons.map((button) => button.attributes('aria-label'))).toEqual([
      'page.settings.card.apitokens.revoke_named Existing Token',
      'page.settings.card.apitokens.revoke_named Other Token',
    ]);
    await revokeButtons[1]!.trigger('click');
    await flushPromises();
    resolveLoadMany('user-a', [
      makeTokenRow('user-a', 'Existing Token', { token_id: 'user-a-token' }),
    ]);
    await flushPromises();
    resolveRename?.({ data: { token_id: 'user-a-token' }, error: null });
    await flushPromises();
    expect(wrapper.text()).toContain('Renamed Token');
    expect(wrapper.text()).not.toContain('Existing Token');
  });
  it('shows an error instead of bypassing the function when token creation throws a statusless error', async () => {
    mockCreateToken.mockRejectedValueOnce(new Error('Internal server error'));
    const wrapper = await createWrapper();
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    await flushPromises();
    expect(mockCreateToken).toHaveBeenCalledTimes(1);
    expect(
      mockToast.add.mock.calls.filter(
        ([payload]) => payload.title === 'page.settings.card.apitokens.create_token_success'
      )
    ).toHaveLength(0);
    expect(
      mockToast.add.mock.calls.filter(
        ([payload]) => payload.title === 'page.settings.card.apitokens.create_token_error'
      )
    ).toHaveLength(1);
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          expect.objectContaining({
            label: 'error.copy_details',
          }),
        ]),
        description: 'Internal server error',
        title: 'page.settings.card.apitokens.create_token_error',
      })
    );
    expect(wrapper.text()).not.toContain('Direct Token');
  });
  it('shows an error instead of direct inserting when token-create is unavailable', async () => {
    mockCreateToken.mockRejectedValueOnce({ status: 404, data: { message: 'Not found' } });
    const wrapper = await createWrapper();
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    await flushPromises();
    expect(mockCreateToken).toHaveBeenCalledTimes(1);
    expect(
      mockToast.add.mock.calls.filter(
        ([payload]) => payload.title === 'page.settings.card.apitokens.create_token_success'
      )
    ).toHaveLength(0);
    expect(
      mockToast.add.mock.calls.filter(
        ([payload]) => payload.title === 'page.settings.card.apitokens.create_token_error'
      )
    ).toHaveLength(1);
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        actions: expect.arrayContaining([
          expect.objectContaining({
            label: 'error.copy_details',
          }),
        ]),
        description: 'HTTP 404 · Not found',
        title: 'page.settings.card.apitokens.create_token_error',
      })
    );
    expect(wrapper.text()).not.toContain('Fallback Token');
  });
  it('sends a SZN-prefixed token value for Seasonal token creation', async () => {
    mockCreateToken.mockResolvedValueOnce({ tokenId: 'user-a-seasonal-token' });
    const wrapper = await createWrapper();
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await wrapper.findAll('input[type="radio"]')[2]!.setValue();
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    await flushPromises();
    expect(mockCreateToken).toHaveBeenCalledWith(
      expect.objectContaining({
        gameMode: 'seasonal',
        tokenValue: expect.stringMatching(/^SZN_[0-9a-f]{18}$/),
      })
    );
  });
  it('revokes a token with an owner-scoped direct delete and reloads the list', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    pendingLoads.clear();
    await clickButton(wrapper, 'page.settings.card.apitokens.revoke_button');
    await flushPromises();
    expect(mockDelete).toHaveBeenCalledWith({ token_id: 'user-a-token', user_id: 'user-a' });
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'page.settings.card.apitokens.token_revoked' })
    );
    expect(pendingLoads.has('user-a')).toBe(true);
  });
  it('shows an error toast when the token delete fails', async () => {
    mockDelete.mockResolvedValueOnce({ error: { code: '42501', message: 'permission denied' } });
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.revoke_button');
    await flushPromises();
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'page.settings.card.apitokens.token_revoke_error' })
    );
    expect(
      mockToast.add.mock.calls.filter(
        ([payload]) => payload.title === 'page.settings.card.apitokens.token_revoked'
      )
    ).toHaveLength(0);
  });
  it('disables create and shows the token cap alert when the account has 3 active tokens', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoadMany('user-a', [
      makeTokenRow('user-a', 'Token 1', { token_id: 'user-a-token-1' }),
      makeTokenRow('user-a', 'Token 2', { token_id: 'user-a-token-2' }),
      makeTokenRow('user-a', 'Token 3', { token_id: 'user-a-token-3' }),
    ]);
    await flushPromises();
    const createButton = wrapper
      .findAll('button')
      .find((candidate) => candidate.text() === 'page.settings.card.apitokens.new_token_expand');
    expect(createButton).toBeTruthy();
    expect(createButton!.attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('page.settings.card.apitokens.token_cap_reached');
    expect(wrapper.text()).toContain('page.settings.card.apitokens.token_cap_reached_desc');
  });
  it('shows a warning toast when token-create returns 409 for the active token cap', async () => {
    mockCreateToken.mockRejectedValueOnce({
      status: 409,
      message: 'Token limit reached (3 active)',
    });
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    await flushPromises();
    expect(mockCreateToken).toHaveBeenCalledTimes(1);
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'page.settings.card.apitokens.token_cap_reached',
        description: 'page.settings.card.apitokens.token_cap_reached_desc',
        color: 'warning',
      })
    );
    expect(
      mockToast.add.mock.calls.filter(
        ([payload]) => payload.title === 'page.settings.card.apitokens.create_token_error'
      )
    ).toHaveLength(0);
  });
  it('falls back to hidden token values when the database lacks the token value column', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    const [firstTable] = mockFrom.mock.results.map((result) => result.value);
    expect(firstTable.select).toHaveBeenCalledWith(
      'token_id, note, permissions, game_mode, created_at, last_used_at, usage_count, is_active, token_value'
    );
    pendingLoads.get('user-a')?.({ data: null, error: { code: '42703' } } as never);
    await flushPromises();
    const secondTable = mockFrom.mock.results.at(-1)!.value;
    expect(secondTable).not.toBe(firstTable);
    expect(secondTable.select).toHaveBeenCalledWith(
      'token_id, note, permissions, game_mode, created_at, last_used_at, usage_count, is_active'
    );
    pendingLoads.get('user-a')?.({
      data: [
        {
          ...makeTokenRow('user-a', 'Legacy Token'),
          permissions: null,
          usage_count: null,
          is_active: null,
        },
      ],
      error: null,
    } as never);
    await flushPromises();
    expect(wrapper.text()).toContain('page.settings.card.apitokens.token_value_unavailable');
    expect(wrapper.text()).toContain('Legacy Token');
    expect(wrapper.get('code').text()).toBe('page.settings.card.apitokens.token_value_hidden');
    expect(wrapper.text()).not.toContain('page.settings.card.apitokens.list.revoked');
    expect(mockToast.add).not.toHaveBeenCalled();
  });
  it('shows the value of a new token created without stored token values', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    pendingLoads.get('user-a')?.({ data: null, error: { code: '42703' } } as never);
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    expect(mockCreateToken).toHaveBeenCalledWith({
      permissions: ['GP'],
      gameMode: 'pvp',
      note: null,
      tokenValue: undefined,
    });
    pendingCreates.get('user-a')?.({
      tokenId: 'user-a-new-token',
      tokenValue: 'PVP_server_value_1234',
    });
    await flushPromises();
    resolveLoadMany('user-a', [
      makeTokenRow('user-a', 'New Token', { token_id: 'user-a-new-token', token_value: null }),
    ]);
    await flushPromises();
    expect(wrapper.get('code').text()).toBe('PVP_serv...1234');
  });
  it('keeps the generated value when token creation returns no token details', async () => {
    mockCreateToken.mockResolvedValueOnce(null);
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    await flushPromises();
    const generated = mockCreateToken.mock.calls[0]![0].tokenValue as string;
    expect(generated).toMatch(/^PVP_[0-9a-f]{18}$/);
    expect(
      wrapper
        .findAll('input')
        .some((input) => (input.element as HTMLInputElement).value === generated)
    ).toBe(true);
  });
  it('reports a failed token load', async () => {
    const wrapper = await createWrapper();
    await flushPromises();
    pendingLoads.get('user-a')?.({
      data: null,
      error: { code: '500', message: 'Load failed' },
    } as never);
    await flushPromises();
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        description: '500 · Load failed',
        title: 'page.settings.card.apitokens.load_tokens_error',
      })
    );
    expect(wrapper.text()).toContain('page.settings.card.apitokens.no_tokens');
  });
  it('reports a token cap conflict signalled by a status code field', async () => {
    mockCreateToken.mockRejectedValueOnce({ statusCode: 409, message: 'Conflict' });
    const wrapper = await createWrapper();
    await flushPromises();
    resolveLoad('user-a', 'Existing Token');
    await flushPromises();
    pendingLoads.clear();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    await flushPromises();
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'page.settings.card.apitokens.token_cap_reached',
        color: 'warning',
      })
    );
    expect(pendingLoads.has('user-a')).toBe(true);
  });
  it('reports a token cap conflict signalled only by its message', async () => {
    mockCreateToken.mockRejectedValueOnce(new Error('Token limit reached (3 active)'));
    const wrapper = await createWrapper();
    await flushPromises();
    await clickButton(wrapper, 'page.settings.card.apitokens.new_token_expand');
    await clickButton(wrapper, 'page.settings.card.apitokens.submit_new_token');
    await flushPromises();
    expect(mockToast.add).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'page.settings.card.apitokens.token_cap_reached',
        color: 'warning',
      })
    );
  });
});
