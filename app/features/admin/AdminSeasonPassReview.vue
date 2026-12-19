<script setup lang="ts">
  import { getOrRefreshSupabaseAccessToken } from '@/utils/supabaseAuth';
  type Review = { user_id: string; paid_at: string; cap_at: string };
  const { $supabase } = useNuxtApp();
  const { t, locale } = useI18n({ useScope: 'global' });
  const rows = ref<Review[]>([]);
  const selected = ref<Review | null>(null);
  const days = ref(30);
  const reason = ref('');
  const failed = ref(false);
  const loading = ref(true);
  const saving = ref(false);
  const toast = useToast();
  const dayValid = computed(
    () => Number.isInteger(days.value) && days.value >= 1 && days.value <= 365
  );
  const date = (iso: string) => new Date(iso).toLocaleDateString(locale.value);
  const newDate = computed(() =>
    selected.value && dayValid.value
      ? date(new Date(Date.parse(selected.value.cap_at) + days.value * 86400000).toISOString())
      : ''
  );
  async function request<T>(body: Record<string, unknown>) {
    const token = await getOrRefreshSupabaseAccessToken($supabase.client);
    if (!token) throw new Error('Missing admin session');
    return $fetch<T>('/api/admin/season-pass', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token },
      body,
    });
  }
  async function refresh() {
    loading.value = true;
    try {
      rows.value = await request<Review[]>({ action: 'list' });
      failed.value = false;
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
    }
  }
  function select(row: Review) {
    selected.value = row;
    days.value = 30;
    reason.value = '';
  }
  async function extend() {
    const row = selected.value;
    if (!row || saving.value) return;
    saving.value = true;
    try {
      await request({
        action: 'extend',
        user: row.user_id,
        previous: row.cap_at,
        days: days.value,
        reason: reason.value,
      });
      toast.add({ title: t('admin.pass_extended'), color: 'success' });
      selected.value = null;
      await refresh();
    } catch {
      toast.add({ title: t('admin.pass_extension_failed'), color: 'error' });
    } finally {
      saving.value = false;
    }
  }
  onMounted(refresh);
</script>
<template>
  <UCard class="space-y-3">
    <h2 class="mb-3 text-lg font-semibold">{{ t('admin.pass_review_title') }}</h2>
    <UAlert v-if="failed" color="error" :title="t('admin.pass_review_error')" />
    <template v-else-if="!loading">
      <UAlert
        v-if="rows.length"
        color="warning"
        :title="t('admin.pass_review_summary', { count: rows.length })"
      />
      <p v-else>{{ t('admin.pass_review_empty') }}</p>
      <div v-for="row in rows" :key="row.user_id" class="mt-3 space-y-2">
        <p class="font-mono text-sm break-all">{{ row.user_id }}</p>
        <p>
          {{ t('admin.pass_review_date', { paid: date(row.paid_at), limit: date(row.cap_at) }) }}
        </p>
        <UButton v-if="selected !== row" :disabled="saving" @click="select(row)">
          {{ t('admin.pass_extend') }}
        </UButton>
        <form v-else class="space-y-3" @submit.prevent="extend">
          <UFormField :label="t('admin.pass_extension_days')">
            <UInput v-model.number="days" type="number" min="1" max="365" step="1" required />
          </UFormField>
          <UFormField :label="t('admin.pass_extension_reason')">
            <UInput v-model="reason" maxlength="300" required class="w-full" />
          </UFormField>
          <div class="flex flex-wrap gap-2">
            <UButton
              type="button"
              color="neutral"
              variant="outline"
              :disabled="saving"
              @click="selected = null"
            >
              {{ t('common.cancel') }}
            </UButton>
            <UButton
              type="submit"
              :loading="saving"
              :disabled="!dayValid || reason.trim().length < 3"
            >
              {{ t('admin.pass_extend_confirm', { date: newDate }) }}
            </UButton>
          </div>
        </form>
      </div>
    </template>
  </UCard>
</template>
