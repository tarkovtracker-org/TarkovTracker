import { describe, expect, it } from 'vitest';
import {
  GITHUB_IMAGE_DOMAINS,
  isPrimaryAppHostname,
  isPagesPreviewHostname,
  resolveClientLogSinkUrl,
  resolveLeaderboardBaseUrl,
  resolveProgressDiagnosticSinkUrl,
  resolveCanonicalSiteUrl,
  resolvePublicAppUrl,
  resolveSupabaseRuntimeConfig,
  shouldEnableAnalyticsIntegrations,
  shouldUseOfflineSupabaseFallback,
  TARKOV_IMAGE_DOMAINS,
  YOUTUBE_IMAGE_DOMAINS,
} from '@/utils/runtimeConfig';
describe('resolveSupabaseRuntimeConfig', () => {
  it('resolves shared Supabase env values', () => {
    const config = resolveSupabaseRuntimeConfig({
      SUPABASE_ANON_KEY: ' shared-anon-key ',
      SUPABASE_URL: ' https://shared.supabase.co ',
    });
    expect(config.privateUrl).toBe('https://shared.supabase.co');
    expect(config.privateAnonKey).toBe('shared-anon-key');
    expect(config.publicUrl).toBe('https://shared.supabase.co');
    expect(config.publicAnonKey).toBe('shared-anon-key');
  });
  it('rejects partial credentials', () => {
    expect(() =>
      resolveSupabaseRuntimeConfig({
        SUPABASE_ANON_KEY: 'shared-anon-key',
      })
    ).toThrow('[Config] Incomplete Supabase credentials: SUPABASE_*');
  });
  it('allows both shared credentials to be absent for offline development', () => {
    expect(resolveSupabaseRuntimeConfig({})).toEqual({
      privateAnonKey: '',
      privateUrl: '',
      publicAnonKey: '',
      publicUrl: '',
    });
  });
  it('includes Tarkov asset hosts alongside GitHub image hosts', () => {
    expect([...GITHUB_IMAGE_DOMAINS, ...TARKOV_IMAGE_DOMAINS, ...YOUTUBE_IMAGE_DOMAINS]).toEqual(
      expect.arrayContaining([
        'assets.tarkov.dev',
        'avatars.githubusercontent.com',
        'github.com',
        'i.ytimg.com',
      ])
    );
  });
});
describe('resolveLeaderboardBaseUrl', () => {
  const production = {
    CF_PAGES: '1',
    CF_PAGES_BRANCH: 'main',
    APP_URL: 'https://tarkovtracker.org',
  };
  it('uses the public data origin for the production Pages build', () => {
    expect(resolveLeaderboardBaseUrl(production)).toBe(
      'https://leaderboards-data.tarkovtracker.org'
    );
  });
  it('keeps the production origin disabled on preview and local builds', () => {
    expect(
      resolveLeaderboardBaseUrl({
        ...production,
        CF_PAGES_BRANCH: 'preview-pilot',
      })
    ).toBe('');
    expect(resolveLeaderboardBaseUrl({ ...production, CF_PAGES: undefined })).toBe('');
    expect(
      resolveLeaderboardBaseUrl({
        ...production,
        APP_URL: 'https://preview.pages.dev',
      })
    ).toBe('');
  });
  it('honors an explicit feed override, including an empty one', () => {
    expect(
      resolveLeaderboardBaseUrl({
        NUXT_PUBLIC_LEADERBOARD_BASE_URL: ' https://preview.example.com ',
      })
    ).toBe('https://preview.example.com');
    expect(
      resolveLeaderboardBaseUrl({
        ...production,
        NUXT_PUBLIC_LEADERBOARD_BASE_URL: '',
      })
    ).toBe('');
  });
});
describe('resolveClientLogSinkUrl', () => {
  it('disables browser log forwarding unless a sink is explicitly configured', () => {
    expect(resolveClientLogSinkUrl({})).toBe('');
    expect(resolveClientLogSinkUrl({ NUXT_PUBLIC_CLIENT_LOG_SINK_URL: '  ' })).toBe('');
    expect(resolveClientLogSinkUrl({ NUXT_PUBLIC_CLIENT_LOG_SINK_URL: ' /api/logs/client ' })).toBe(
      '/api/logs/client'
    );
  });
});
describe('resolveProgressDiagnosticSinkUrl', () => {
  it('requires its own opt-in without coupling general log forwarding', () => {
    expect(resolveProgressDiagnosticSinkUrl({})).toBe('');
    expect(resolveProgressDiagnosticSinkUrl({ NUXT_PUBLIC_CLIENT_LOG_SINK_URL: '/general' })).toBe(
      ''
    );
    const env = { NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL: ' /api/logs/client ' };
    expect(resolveProgressDiagnosticSinkUrl(env)).toBe('/api/logs/client');
    expect(resolveClientLogSinkUrl(env)).toBe('');
    expect(
      resolveProgressDiagnosticSinkUrl({ NUXT_PUBLIC_PROGRESS_DIAGNOSTIC_SINK_URL: '  ' })
    ).toBe('');
  });
});
describe('resolvePublicAppUrl', () => {
  it('resolves APP_URL', () => {
    expect(
      resolvePublicAppUrl({
        APP_URL: 'https://platform.example.com',
      })
    ).toBe('https://platform.example.com');
  });
  it('falls back to the current Cloudflare Pages deployment url', () => {
    expect(
      resolvePublicAppUrl({
        CF_PAGES_URL: 'deploy-preview.pages.dev',
      })
    ).toBe('https://deploy-preview.pages.dev');
  });
  it('falls back to localhost when no deployment url exists', () => {
    expect(resolvePublicAppUrl({})).toBe('http://localhost:3000');
  });
});
describe('resolveCanonicalSiteUrl', () => {
  it('uses the production origin when a production build has only the local fallback', () => {
    expect(resolveCanonicalSiteUrl('http://localhost:3000')).toBe('https://tarkovtracker.org');
  });
  it('preserves deployed origins and removes trailing slashes', () => {
    expect(resolveCanonicalSiteUrl('https://preview.pages.dev/')).toBe('https://preview.pages.dev');
  });
});
describe('shouldUseOfflineSupabaseFallback', () => {
  it('allows offline fallback outside production', () => {
    expect(
      shouldUseOfflineSupabaseFallback({
        hostname: 'tarkovtracker.org',
        isProduction: false,
      })
    ).toBe(true);
  });
  it('allows offline fallback on Cloudflare preview hosts', () => {
    expect(
      shouldUseOfflineSupabaseFallback({
        hostname: 'feature-branch.tarkovtrackernuxt.pages.dev',
        isProduction: true,
      })
    ).toBe(true);
    expect(isPagesPreviewHostname('feature-branch.tarkovtrackernuxt.pages.dev')).toBe(true);
  });
  it('keeps production strict on primary hosts', () => {
    expect(
      shouldUseOfflineSupabaseFallback({
        hostname: 'tarkovtracker.org',
        isProduction: true,
      })
    ).toBe(false);
  });
});
describe('shouldEnableAnalyticsIntegrations', () => {
  it('disables analytics outside production', () => {
    expect(
      shouldEnableAnalyticsIntegrations({
        appUrl: 'https://tarkovtracker.org',
        hostname: 'tarkovtracker.org',
        isProduction: false,
      })
    ).toBe(false);
  });
  it('disables analytics on preview hosts', () => {
    expect(
      shouldEnableAnalyticsIntegrations({
        appUrl: 'https://feature-branch.tarkovtrackernuxt.pages.dev',
        hostname: 'feature-branch.tarkovtrackernuxt.pages.dev',
        isProduction: true,
      })
    ).toBe(false);
    expect(isPagesPreviewHostname('feature-branch.tarkovtrackernuxt.pages.dev')).toBe(true);
  });
  it('uses appUrl when hostname is unavailable', () => {
    expect(
      shouldEnableAnalyticsIntegrations({
        appUrl: 'https://tarkovtracker.org',
        isProduction: true,
      })
    ).toBe(true);
    expect(
      shouldEnableAnalyticsIntegrations({
        appUrl: 'https://preview.tarkovtrackernuxt.pages.dev',
        isProduction: true,
      })
    ).toBe(false);
  });
  it('disables analytics on non-primary production hosts', () => {
    expect(
      shouldEnableAnalyticsIntegrations({
        appUrl: 'https://preview.example.com',
        hostname: 'preview.example.com',
        isProduction: true,
      })
    ).toBe(false);
  });
  it('enables analytics on primary production hosts', () => {
    expect(
      shouldEnableAnalyticsIntegrations({
        appUrl: 'https://tarkovtracker.org',
        hostname: 'www.tarkovtracker.org',
        isProduction: true,
      })
    ).toBe(true);
    expect(isPrimaryAppHostname('tarkovtracker.org')).toBe(true);
    expect(isPrimaryAppHostname('www.tarkovtracker.org')).toBe(true);
  });
  it('normalizes bare hostnames with ports before checking primary hosts', () => {
    expect(
      shouldEnableAnalyticsIntegrations({
        hostname: 'tarkovtracker.org:443',
        isProduction: true,
      })
    ).toBe(true);
    expect(isPrimaryAppHostname('www.tarkovtracker.org:443')).toBe(true);
  });
});
