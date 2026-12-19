import Stripe from 'stripe';
import { createI18n } from 'vue-i18n';
import english from '@/locales/en.json';
import { createLogger } from '@/server/utils/logger';
const logger = createLogger('StripeCheckout');
const { t } = createI18n<[typeof english], 'en', false>({
  legacy: false,
  locale: 'en',
  messages: { en: english },
}).global;
const refundDisclosure = t('page.supporter.checkout_refund_disclosure', {
  terms_label: t('page.supporter.payment_terms_link'),
  terms_url: 'https://tarkovtracker.org/terms-of-service#refunds',
});
export async function createSupporterCheckout(
  stripe: Stripe,
  params: Stripe.Checkout.SessionCreateParams,
  options?: Stripe.RequestOptions
) {
  try {
    return await stripe.checkout.sessions.create(
      { ...params, custom_text: { submit: { message: refundDisclosure } } },
      options
    );
  } catch (error) {
    // A retry can straddle deployment. Reuse a pre-disclosure session under the exact same key
    // and original inputs, never a new key that could create a second chargeable session.
    if (!options?.idempotencyKey || !(error instanceof Stripe.errors.StripeIdempotencyError)) {
      throw error;
    }
    const session = await stripe.checkout.sessions.create(params, options);
    logger.warn('[Stripe Checkout] Reused a session without the updated refund disclosure');
    return session;
  }
}
