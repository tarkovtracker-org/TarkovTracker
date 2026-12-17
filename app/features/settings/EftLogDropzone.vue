<template>
  <div
    class="rounded-lg border border-dashed p-4 text-center transition-colors"
    :class="dropzoneClass"
    @dragenter.prevent="onDragEnter"
    @dragover.prevent="onDragOver"
    @dragleave.prevent="onDragLeave"
    @drop.prevent="onDrop"
  >
    <input
      ref="folderInputRef"
      type="file"
      webkitdirectory
      directory
      multiple
      class="hidden"
      @change="onInputChange"
    />
    <input
      ref="filesInputRef"
      type="file"
      accept=".log,.zip"
      multiple
      class="hidden"
      @change="onInputChange"
    />
    <div v-if="hasRememberedFolder" class="space-y-2.5 text-left">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex min-w-0 items-center gap-2">
          <UIcon name="i-mdi-folder-check-outline" class="text-info-400 size-5 shrink-0" />
          <div class="min-w-0">
            <p class="text-surface-100 truncate text-sm font-semibold">
              {{ rememberedFolderName }}
            </p>
            <p class="text-surface-400 truncate text-xs">
              <span>{{ lastSyncedLabel || $t('settings.log_import.never_synced') }}</span>
              <span v-if="rememberedAccountLabel">· {{ rememberedAccountLabel }}</span>
            </p>
          </div>
        </div>
        <UButton
          ref="folderButtonRef"
          icon="i-mdi-sync"
          color="info"
          variant="solid"
          size="sm"
          :disabled="busyOrDisabled"
          :loading="folderBusy"
          @click="emit('syncRemembered', { full: false })"
        >
          {{ $t('settings.log_import.sync_logs_button') }}
        </UButton>
      </div>
      <div
        class="bg-surface-900/60 border-surface-700/70 flex flex-wrap items-center justify-between gap-2 rounded-md border px-3 py-2"
      >
        <div class="min-w-0">
          <p class="text-surface-100 text-xs font-medium">
            {{ $t('settings.log_import.live_sync.toggle_label') }}
          </p>
          <p class="text-surface-400 text-[11px]">
            {{ $t('settings.log_import.live_sync.toggle_hint') }}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <UButton
            v-if="showResume"
            size="xs"
            color="warning"
            variant="soft"
            :disabled="busyOrDisabled"
            @click="emit('resumeLiveSync')"
          >
            {{ $t('app_bar.log_sync.resume_button') }}
          </UButton>
          <USwitch
            :model-value="Boolean(liveSyncEnabled)"
            :disabled="busyOrDisabled"
            :aria-label="$t('settings.log_import.live_sync.toggle_label')"
            @update:model-value="emit('toggleLiveSync', Boolean($event))"
          />
        </div>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            size="xs"
            color="neutral"
            variant="soft"
            :disabled="busyOrDisabled"
            @click="emit('syncRemembered', { full: true })"
          >
            {{ $t('settings.log_import.full_rescan_button') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            :disabled="busyOrDisabled"
            @click="emit('changeFolder', true)"
          >
            {{ $t('settings.log_import.change_folder_button') }}
          </UButton>
          <UButton
            size="xs"
            color="neutral"
            variant="ghost"
            :disabled="busyOrDisabled"
            @click="emit('forgetFolder')"
          >
            {{ $t('settings.log_import.forget_folder_button') }}
          </UButton>
        </div>
        <button
          type="button"
          class="text-info-300 hover:text-info-200 cursor-pointer text-xs font-medium underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="busyOrDisabled"
          @click="openFilesPicker"
        >
          {{ $t('settings.log_import.browse_files_link') }}
        </button>
      </div>
      <p v-if="permissionState === 'prompt'" class="text-surface-400 text-xs">
        {{ $t('settings.log_import.permission_prompt_hint') }}
      </p>
    </div>
    <div v-else class="flex flex-col items-center gap-2.5">
      <UButton
        ref="folderButtonRef"
        icon="i-mdi-folder-upload-outline"
        color="info"
        variant="subtle"
        size="md"
        :disabled="busyOrDisabled"
        @click="selectLogsFolder"
      >
        {{ $t(folderButtonKey) }}
      </UButton>
      <div v-if="directoryPickerSupported" class="flex flex-col items-center gap-1">
        <UCheckbox
          v-model="rememberFolder"
          size="xs"
          :disabled="busyOrDisabled"
          :label="$t('settings.log_import.remember_folder_label')"
        />
        <p class="text-surface-500 text-[11px]">
          {{ $t('settings.log_import.allow_every_visit_tip') }}
        </p>
      </div>
      <EftFolderAccessHint v-else />
      <p class="text-surface-400 text-xs">
        {{ $t('settings.log_import.dropzone_hint') }}
        <button
          type="button"
          class="text-info-300 hover:text-info-200 cursor-pointer font-medium underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="busyOrDisabled"
          @click="openFilesPicker"
        >
          {{ $t('settings.log_import.browse_files_link') }}
        </button>
      </p>
    </div>
    <p v-if="dropReadFailed" class="text-error-400 text-xs" role="alert">
      {{ $t('settings.log_import.errors.drop_read_failed') }}
    </p>
  </div>
</template>
<script setup lang="ts">
  import EftFolderAccessHint from '@/features/settings/EftFolderAccessHint.vue';
  import type { EftLogLiveSyncStatus } from '@/stores/useEftLogLiveSyncStore';
  const props = defineProps<{
    disabled?: boolean;
    directoryPickerSupported?: boolean;
    rememberedFolderName?: string | null;
    rememberedAccountLabel?: string | null;
    lastSyncedLabel?: string | null;
    permissionState?: PermissionState | null;
    folderBusy?: boolean;
    liveSyncEnabled?: boolean;
    liveSyncStatus?: EftLogLiveSyncStatus | null;
  }>();
  const emit = defineEmits<{
    selectFiles: [files: File[]];
    linkFolder: [remember: boolean];
    syncRemembered: [options: { full: boolean }];
    changeFolder: [remember: boolean];
    forgetFolder: [];
    toggleLiveSync: [enabled: boolean];
    resumeLiveSync: [];
  }>();
  const hasRememberedFolder = computed(
    () => props.directoryPickerSupported && props.rememberedFolderName
  );
  const busyOrDisabled = computed(() => props.disabled || props.folderBusy);
  const folderButtonKey = computed(() =>
    props.directoryPickerSupported
      ? 'settings.log_import.link_folder_button'
      : 'settings.data_management.import_eft_logs_folder_button'
  );
  const showResume = computed(
    () => props.liveSyncEnabled && props.liveSyncStatus === 'needs_permission'
  );
  function selectLogsFolder() {
    if (props.directoryPickerSupported) emit('linkFolder', rememberFolder.value);
    else openFolderPicker();
  }
  const rememberFolder = ref(true);
  const folderInputRef = ref<HTMLInputElement | null>(null);
  const filesInputRef = ref<HTMLInputElement | null>(null);
  const folderButtonRef = ref<{ $el?: HTMLElement } | null>(null);
  let disposed = false;
  onScopeDispose(() => {
    disposed = true;
  });
  const dragDepth = ref(0);
  const dropReadFailed = ref(false);
  const isDragging = computed(() => dragDepth.value > 0 && !busyOrDisabled.value);
  const dropzoneClass = computed(() =>
    isDragging.value
      ? 'border-info-400/75 bg-info-500/10'
      : 'border-line bg-surface-950/50 hover:border-line-strong'
  );
  function openFolderPicker() {
    if (busyOrDisabled.value) return;
    folderInputRef.value?.click();
  }
  function openFilesPicker() {
    if (busyOrDisabled.value) return;
    filesInputRef.value?.click();
  }
  function onInputChange(event: Event) {
    dropReadFailed.value = false;
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (busyOrDisabled.value) return;
    if (files.length > 0) emit('selectFiles', files);
  }
  function onDragEnter() {
    if (busyOrDisabled.value) return;
    dragDepth.value += 1;
  }
  function onDragOver() {
    if (busyOrDisabled.value || dragDepth.value > 0) return;
    dragDepth.value = 1;
  }
  function onDragLeave() {
    dragDepth.value = Math.max(0, dragDepth.value - 1);
  }
  type DroppedEntry = {
    isFile: boolean;
    isDirectory: boolean;
    name: string;
    fullPath?: string;
    file?: (resolve: (file: File) => void, reject: (err: unknown) => void) => void;
    createReader?: () => DirectoryReader;
  };
  type DirectoryReader = {
    readEntries: (
      resolve: (entries: DroppedEntry[]) => void,
      reject: (err: unknown) => void
    ) => void;
  };
  function attachRelativePath(file: File, relativePath: string): File {
    if (!relativePath || file.webkitRelativePath) return file;
    try {
      Object.defineProperty(file, 'webkitRelativePath', {
        configurable: true,
        value: relativePath.replace(/^\/+/, ''),
      });
    } catch {
      return file;
    }
    return file;
  }
  function readEntryBatch(reader: DirectoryReader): Promise<DroppedEntry[]> {
    return new Promise<DroppedEntry[]>((resolve, reject) => reader.readEntries(resolve, reject));
  }
  /** A directory reader returns its entries in batches and signals the end with an empty one. */
  async function readAllDirectoryEntries(entry: DroppedEntry): Promise<DroppedEntry[]> {
    const reader = entry.createReader?.();
    if (!reader) return [];
    const entries: DroppedEntry[] = [];
    let batch = await readEntryBatch(reader);
    while (batch.length > 0) {
      entries.push(...batch);
      batch = await readEntryBatch(reader);
    }
    return entries;
  }
  async function collectEntryFiles(entry: DroppedEntry, prefix: string): Promise<File[]> {
    if (entry.isFile && entry.file) {
      const file = await new Promise<File>((resolve, reject) => entry.file!(resolve, reject));
      const relPath = entry.fullPath || (prefix ? `${prefix}/${entry.name}` : entry.name);
      return [attachRelativePath(file, relPath)];
    }
    if (!entry.isDirectory) return [];
    const nextPrefix = prefix ? `${prefix}/${entry.name}` : entry.name;
    const children = await readAllDirectoryEntries(entry);
    const nested = await Promise.all(children.map((child) => collectEntryFiles(child, nextPrefix)));
    return nested.flat();
  }
  async function extractDroppedFiles(dataTransfer: DataTransfer | null): Promise<File[]> {
    if (!dataTransfer) return [];
    const items = Array.from(dataTransfer.items ?? []);
    const entries = items
      .map((item) => (item.webkitGetAsEntry?.() ?? null) as DroppedEntry | null)
      .filter((entry): entry is DroppedEntry => entry !== null);
    if (entries.length > 0) {
      const collected = await Promise.all(entries.map((entry) => collectEntryFiles(entry, '')));
      return collected.flat();
    }
    return Array.from(dataTransfer.files ?? []);
  }
  async function onDrop(event: DragEvent) {
    dragDepth.value = 0;
    if (busyOrDisabled.value) return;
    dropReadFailed.value = false;
    const files = await extractDroppedFiles(event.dataTransfer).catch(() => {
      if (!disposed && !busyOrDisabled.value) dropReadFailed.value = true;
      return [];
    });
    if (!disposed && !busyOrDisabled.value && files.length > 0) emit('selectFiles', files);
  }
  defineExpose({
    focusFolderButton: () => folderButtonRef.value?.$el?.focus(),
  });
</script>
