<template>
  <span class="block text-xs leading-4 font-medium wrap-anywhere normal-case">
    {{
      t(
        'game_settings.season_identity',
        {
          season: t('profile.season_short', { season: ACTIVE_SEASON_NUMBER }, 'S{season}'),
          name: t(ACTIVE_SEASON_UI.nameKey, ACTIVE_SEASON_UI.name),
        },
        '{season} · {name}'
      )
    }}
  </span>
</template>
<script setup lang="ts">
  import { ACTIVE_SEASON_NUMBER, ACTIVE_SEASON_UI } from '@/utils/constants';
  const { t } = useI18n({ useScope: 'global' });
</script>
