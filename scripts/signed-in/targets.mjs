export const APP_ORIGIN = 'http://127.0.0.1:3104';
export const SUPABASE_ORIGIN = 'http://127.0.0.1:55421';
export function assertLocalSupabase() {
  if (process.env.SUPABASE_URL !== SUPABASE_ORIGIN) {
    throw new Error('Signed-in tests require the disposable loopback Supabase stack.');
  }
}
