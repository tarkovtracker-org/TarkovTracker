// @vitest-environment happy-dom
import { mockNuxtImport } from '@nuxt/test-utils/runtime';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { reactive, ref } from 'vue';
import AdminAuditLog from '@/features/admin/AdminAuditLog.vue';
const access = reactive({ isAdmin: true, loaded: true });
const currentAdmin = reactive({
  displayName: 'Current Admin' as string | null,
  email: 'me@example.com' as string | null,
  id: 'admin-me',
  loggedIn: true,
});
type AuditRows = { data: unknown[] | null; error: unknown };
const auditRequest = {
  select: vi.fn(() => auditRequest),
  order: vi.fn(() => auditRequest),
  limit: vi.fn(async (): Promise<AuditRows> => ({ data: [], error: null })),
};
const fromTable = vi.fn(() => auditRequest);
vi.mock('@/stores/useSystemStore', () => ({
  useSystemStoreWithSupabase: () => {
    const loadedFlag = ref(access.loaded);
    return {
      hasInitiallyLoaded: loadedFlag,
      systemStore: {
        get isAdmin() {
          return access.isAdmin;
        },
      },
    };
  },
}));
mockNuxtImport('useNuxtApp', () => () => ({
  $supabase: { client: { from: fromTable }, user: currentAdmin },
}));
mockNuxtImport('useI18n', () => () => ({ locale: ref('en'), t: (key: string) => key }));
const stubs = {
  GenericCard: {
    template: '<section><slot name="title-right" /><slot name="content" /></section>',
  },
  UAlert: {
    props: ['title', 'description'],
    template: '<div role="alert" :data-description="description">{{ title }}</div>',
  },
  UBadge: { props: ['color'], template: '<span class="badge" :data-color="color"><slot /></span>' },
  UButton: { emits: ['click'], template: '<button @click="$emit(\'click\')"><slot /></button>' },
  UIcon: { props: ['name'], template: '<i :data-icon="name" />' },
};
const mountLog = async () => {
  const wrapper = mount(AdminAuditLog, { global: { stubs } });
  await flushPromises();
  return wrapper;
};
const respondWith = (rows: AuditRows) => auditRequest.limit.mockResolvedValueOnce(rows);
const alertOf = (wrapper: Awaited<ReturnType<typeof mountLog>>) => {
  const alert = wrapper.get('[role="alert"]');
  return { title: alert.text(), description: alert.attributes('data-description') };
};
const entry = (overrides: Record<string, unknown>) => ({
  id: 'log-1',
  admin_user_id: 'admin-other',
  action: 'role_change',
  details: null,
  ip_address: null,
  created_at: '2026-02-20T10:00:00.000Z',
  ...overrides,
});
describe('AdminAuditLog', () => {
  beforeEach(() => {
    access.isAdmin = true;
    access.loaded = true;
    Object.assign(currentAdmin, {
      displayName: 'Current Admin',
      email: 'me@example.com',
      loggedIn: true,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  it('asks guests to sign in without querying the audit log', async () => {
    currentAdmin.loggedIn = false;
    const wrapper = await mountLog();
    expect(alertOf(wrapper)).toEqual({ title: 'admin.audit_log_login_required' });
    expect(fromTable).not.toHaveBeenCalled();
    expect(wrapper.find('[data-icon="i-mdi-loading"]').exists()).toBe(false);
  });
  it('requires an admin once the system store has loaded', async () => {
    access.isAdmin = false;
    const wrapper = await mountLog();
    expect(alertOf(wrapper)).toEqual({ title: 'admin.audit_log_admin_required' });
    expect(fromTable).not.toHaveBeenCalled();
  });
  it('requires an admin when the system store does not load in time', async () => {
    vi.useFakeTimers();
    access.loaded = false;
    const wrapper = mount(AdminAuditLog, { global: { stubs } });
    await flushPromises();
    expect(wrapper.find('[data-icon="i-mdi-loading"]').exists()).toBe(true);
    await vi.advanceTimersByTimeAsync(4000);
    await flushPromises();
    expect(alertOf(wrapper)).toEqual({ title: 'admin.audit_log_admin_required' });
    expect(fromTable).not.toHaveBeenCalled();
  });
  it('loads the latest fifty audit entries', async () => {
    await mountLog();
    expect(fromTable).toHaveBeenCalledExactlyOnceWith('admin_audit_log');
    expect(auditRequest.select).toHaveBeenCalledExactlyOnceWith('*');
    expect(auditRequest.order).toHaveBeenCalledExactlyOnceWith('created_at', { ascending: false });
    expect(auditRequest.limit).toHaveBeenCalledExactlyOnceWith(50);
  });
  it.each([
    [
      { code: '42P01' },
      {
        title: 'admin.audit_log_table_not_found',
        description: 'admin.audit_log_table_not_found_description',
      },
    ],
    [{ code: '42501' }, { title: 'admin.audit_log_admin_required' }],
    [Object.assign(new Error('Query exploded'), { code: 'XX000' }), { title: 'Query exploded' }],
    [{ code: 'XX000', message: 'Plain object' }, { title: 'admin.audit_log_fetch_failed' }],
  ])('reports the %o query error', async (error, expected) => {
    respondWith({ data: null, error });
    const wrapper = await mountLog();
    expect(alertOf(wrapper)).toEqual(expected);
    expect(wrapper.find('[data-icon="i-mdi-loading"]').exists()).toBe(false);
  });
  it('reports a rejected request', async () => {
    auditRequest.limit.mockRejectedValueOnce(new Error('Network down'));
    expect(alertOf(await mountLog())).toEqual({ title: 'Network down' });
    auditRequest.limit.mockRejectedValueOnce('offline');
    expect(alertOf(await mountLog())).toEqual({ title: 'admin.audit_log_fetch_failed' });
  });
  it('shows the empty state when the audit log returns no rows', async () => {
    respondWith({ data: null, error: null });
    const wrapper = await mountLog();
    expect(wrapper.text()).toContain('admin.no_actions_recorded');
    expect(wrapper.find('[role="alert"]').exists()).toBe(false);
  });
  it('names admins from the current account or the recorded details', async () => {
    respondWith({
      data: [
        entry({ id: 'me', admin_user_id: 'admin-me' }),
        entry({ id: 'named', details: { adminDisplayName: 'Named', adminEmail: 'n@x.io' } }),
        entry({ id: 'emailed', details: { adminDisplayName: 7, adminEmail: 'e@x.io' } }),
        entry({ id: 'blank', details: { adminDisplayName: '', adminEmail: '' } }),
        entry({ id: 'bare', details: null }),
      ],
      error: null,
    });
    const wrapper = await mountLog();
    const adminBadges = () =>
      wrapper.findAll('.badge[data-color="neutral"]').map((badge) => badge.text());
    expect(adminBadges()).toEqual([
      'Current Admin',
      'Named',
      'e@x.io',
      'admin-other',
      'admin-other',
    ]);
    currentAdmin.displayName = '';
    await flushPromises();
    expect(adminBadges()[0]).toBe('me@example.com');
    currentAdmin.email = null;
    await flushPromises();
    expect(adminBadges()[0]).toBe('admin-me');
  });
  it('picks action icons and colors and prints entry details', async () => {
    respondWith({
      data: [
        entry({ id: 'a', action: 'supporter_grant', details: { months: 1 } }),
        entry({ id: 'b', action: 'cache_purge' }),
        entry({ id: 'c', action: 'role_change' }),
      ],
      error: null,
    });
    const wrapper = await mountLog();
    const actionBadges = wrapper
      .findAll('.badge:not([data-color="neutral"])')
      .map((badge) => [badge.attributes('data-color'), badge.get('i').attributes('data-icon')]);
    expect(actionBadges).toEqual([
      ['success', 'i-mdi-credit-card-check'],
      ['warning', 'i-mdi-cached'],
      ['info', 'i-mdi-shield-account'],
    ]);
    expect(wrapper.findAll('pre').map((pre) => pre.text())).toEqual(['{\n  "months": 1\n}']);
  });
  it('reloads the audit log when refreshed', async () => {
    const wrapper = await mountLog();
    respondWith({ data: [entry({})], error: null });
    await wrapper.get('button').trigger('click');
    await flushPromises();
    expect(auditRequest.limit).toHaveBeenCalledTimes(2);
    expect(wrapper.findAll('.badge[data-color="neutral"]')).toHaveLength(1);
  });
});
