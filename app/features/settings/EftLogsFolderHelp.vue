<template>
  <UAlert
    v-if="folderAlert"
    icon="i-mdi-alert-circle"
    color="warning"
    variant="soft"
    :description="folderAlert"
  />
  <div class="bg-surface-900/80 border-line rounded-md border p-3">
    <p class="text-surface-300 text-xs font-semibold">
      {{ $t('settings.log_import.upload_hint') }}
      {{ $t('settings.log_import.large_folder_hint') }}
    </p>
    <ul class="text-surface-400 mt-2 list-disc space-y-1 pl-4 text-xs">
      <li>{{ $t('settings.log_import.logs_folder_required') }}</li>
      <li>
        <span>{{ $t('settings.log_import.default_path_label') }}</span>
        <code class="text-surface-200 ml-1 font-mono">{{ defaultLogsPath }}</code>
      </li>
      <li>{{ $t('settings.log_import.find_in_launcher_hint') }}</li>
      <li>
        <span>{{ $t('settings.log_import.avoid_session_folder_label') }}</span>
        <code class="text-surface-200 ml-1 font-mono break-all">
          {{ sessionFolderExamplePath }}
        </code>
      </li>
      <li>
        <span class="inline-flex items-center gap-1">
          {{ $t('settings.log_import.deleted_logs_hint') }}
          <UTooltip :text="$t('settings.log_import.deleted_logs_hint_tooltip')">
            <UIcon
              name="i-mdi-information"
              role="img"
              tabindex="0"
              :aria-label="$t('settings.log_import.deleted_logs_hint_tooltip')"
              class="text-surface-500 h-3.5 w-3.5 cursor-help"
            />
          </UTooltip>
        </span>
      </li>
    </ul>
  </div>
</template>
<script setup lang="ts">
  defineProps<{
    folderAlert: string | null;
    defaultLogsPath: string;
    sessionFolderExamplePath: string;
  }>();
</script>
