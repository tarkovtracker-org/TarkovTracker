<template>
  <template v-if="$supabase.user.loggedIn && $supabase.user.id">
    <ProfileSharingCard />
    <DiscordLinkCard />
  </template>
  <LoginRequiredAlert
    v-else
    :title="$t('settings.account_login')"
    redirect-path="/settings#account"
  />
  <!-- Keep cleanup listeners and post-deletion dialogs alive across sign-out. -->
  <DeviceDataCard />
  <AccountDeletionCard />
</template>
<script setup lang="ts">
  import LoginRequiredAlert from '@/components/ui/LoginRequiredAlert.vue';
  import AccountDeletionCard from '@/features/settings/AccountDeletionCard.vue';
  import DeviceDataCard from '@/features/settings/DeviceDataCard.vue';
  import DiscordLinkCard from '@/features/settings/DiscordLinkCard.vue';
  import ProfileSharingCard from '@/features/settings/ProfileSharingCard.vue';
</script>
