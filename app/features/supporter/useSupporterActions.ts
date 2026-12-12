import { useSupporter } from '@/composables/useSupporter';
import { logger } from '@/utils/logger';
export type SupporterAuthState = 'pending' | 'signed_in' | 'signed_out';
export const SUPPORTER_LOGIN_LINK = '/login?redirect=/supporter';
type SupporterAction = 'checkout' | 'portal';
type CheckoutParams = Parameters<ReturnType<typeof useSupporter>['createCheckout']>[0];
/**
 * Resolves the signed-in state once the Supabase client is ready. The supporter page calls this
 * once and passes the result down so each card does not repeat the auth lookup.
 */
export function useSupporterAuth() {
  const { $supabase } = useNuxtApp();
  const auth = ref<SupporterAuthState>('pending');
  onMounted(async () => {
    try {
      await $supabase.ready();
      const { data } = await $supabase.client.auth.getUser();
      auth.value = data?.user?.id ? 'signed_in' : 'signed_out';
    } catch (err) {
      logger.error('Supporter page: failed to load auth user', err);
      auth.value = 'signed_out';
    }
  });
  return auth;
}
/** Shared Stripe Checkout and Customer Portal redirects with one loading and error state. */
export function useSupporterActions() {
  const { t } = useI18n({ useScope: 'global' });
  const {
    createCheckout,
    createSeasonPassCheckout,
    openBillingPortal,
    error: requestError,
  } = useSupporter();
  const pendingAction = ref<SupporterAction | null>(null);
  const actionError = ref<{ title: string; description: string } | null>(null);
  const describeFailure = (action: SupporterAction, err?: unknown) => {
    if (err instanceof Error && err.message) return err.message;
    return requestError.value || t(`page.supporter.${action}_error_generic`);
  };
  async function redirect(action: SupporterAction, request: () => Promise<string | null>) {
    if (pendingAction.value) return;
    pendingAction.value = action;
    actionError.value = null;
    let failure: unknown;
    try {
      const url = await request();
      if (url) return void (window.location.href = url);
    } catch (err) {
      logger.error(`Supporter ${action} redirect failed`, err);
      failure = err;
    } finally {
      pendingAction.value = null;
    }
    actionError.value = {
      title: t(`page.supporter.${action}_error_title`),
      description: describeFailure(action, failure),
    };
  }
  return {
    pendingAction: readonly(pendingAction),
    actionError,
    startCheckout: (params: CheckoutParams) => redirect('checkout', () => createCheckout(params)),
    startSeasonPassCheckout: () => redirect('checkout', createSeasonPassCheckout),
    openPortal: () => redirect('portal', () => openBillingPortal(window.location.href)),
  };
}
