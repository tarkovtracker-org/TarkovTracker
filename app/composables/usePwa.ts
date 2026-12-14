import { hasUnsavedProgressChanges } from '@/stores/tarkov/progressSaveStatus';
export type BeforeInstallPromptOutcome = 'accepted' | 'dismissed';
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: BeforeInstallPromptOutcome; platform: string }>;
}
export type ApplyPwaUpdateResult =
  'reloading' | 'blocked_unsaved' | 'no_waiting_worker' | 'already_applying';
const deferredPrompt = ref<BeforeInstallPromptEvent | null>(null);
const registration = ref<ServiceWorkerRegistration | null>(null);
const updateAvailable = ref(false);
const updateDismissed = ref(false);
const isInstalled = ref(false);
const isApplyingUpdate = ref(false);
const updateBlockedFlag = ref(false);
let pendingReloadAfterActivation = false;
let reloadCallback: () => void = () => {
  if (typeof window !== 'undefined') window.location.reload();
};
let controllerListenerAttached = false;
function handleExternalControllerChange() {
  if (!updateAvailable.value) return;
  pendingReloadAfterActivation = true;
  updateDismissed.value = false;
}
function onControllerChange() {
  if (!isApplyingUpdate.value) {
    handleExternalControllerChange();
    return;
  }
  isApplyingUpdate.value = false;
  if (hasUnsavedProgressChanges()) {
    pendingReloadAfterActivation = true;
    updateBlockedFlag.value = true;
    updateDismissed.value = false;
    return;
  }
  reloadCallback();
}
function ensureControllerListener() {
  if (controllerListenerAttached) return;
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  controllerListenerAttached = true;
}
function handleBeforeInstallPrompt(event: BeforeInstallPromptEvent) {
  event.preventDefault();
  deferredPrompt.value = event;
}
function handleAppInstalled() {
  deferredPrompt.value = null;
  isInstalled.value = true;
}
function setRegistration(reg: ServiceWorkerRegistration | null) {
  registration.value = reg;
  if (reg?.waiting) {
    ensureControllerListener();
    updateAvailable.value = true;
    updateDismissed.value = false;
  }
}
function markUpdateAvailable() {
  pendingReloadAfterActivation = false;
  ensureControllerListener();
  updateAvailable.value = true;
  updateDismissed.value = false;
  updateBlockedFlag.value = false;
}
function dismissUpdate() {
  updateDismissed.value = true;
}
async function promptInstall(): Promise<BeforeInstallPromptOutcome | 'unavailable'> {
  const event = deferredPrompt.value;
  if (!event) return 'unavailable';
  deferredPrompt.value = null;
  await event.prompt();
  const choice = await event.userChoice;
  return choice.outcome;
}
function startWaitingWorker(): ApplyPwaUpdateResult {
  const waiting = registration.value?.waiting;
  if (!waiting) return 'no_waiting_worker';
  isApplyingUpdate.value = true;
  ensureControllerListener();
  waiting.postMessage({ type: 'SKIP_WAITING' });
  return 'reloading';
}
function activateWaitingWorker(): ApplyPwaUpdateResult {
  if (pendingReloadAfterActivation) {
    pendingReloadAfterActivation = false;
    reloadCallback();
    return 'reloading';
  }
  return startWaitingWorker();
}
function applyUpdate(): ApplyPwaUpdateResult {
  if (isApplyingUpdate.value) return 'already_applying';
  if (hasUnsavedProgressChanges()) {
    updateBlockedFlag.value = true;
    return 'blocked_unsaved';
  }
  updateBlockedFlag.value = false;
  return activateWaitingWorker();
}
export function setPwaReloadHandlerForTests(handler: () => void) {
  reloadCallback = handler;
}
export function resetPwaStateForTests() {
  deferredPrompt.value = null;
  registration.value = null;
  updateAvailable.value = false;
  updateDismissed.value = false;
  isInstalled.value = false;
  isApplyingUpdate.value = false;
  updateBlockedFlag.value = false;
  pendingReloadAfterActivation = false;
  controllerListenerAttached = false;
  reloadCallback = () => {
    if (typeof window !== 'undefined') window.location.reload();
  };
}
export function usePwa() {
  const canInstall = computed(() => deferredPrompt.value !== null && !isInstalled.value);
  const showUpdateBanner = computed(() => updateAvailable.value && !updateDismissed.value);
  const updateBlockedByUnsaved = computed(
    () => updateBlockedFlag.value && hasUnsavedProgressChanges()
  );
  return {
    canInstall,
    showUpdateBanner,
    updateAvailable: readonly(updateAvailable),
    isInstalled: readonly(isInstalled),
    isApplyingUpdate: readonly(isApplyingUpdate),
    updateBlockedByUnsaved,
    handleBeforeInstallPrompt,
    handleAppInstalled,
    setRegistration,
    markUpdateAvailable,
    dismissUpdate,
    promptInstall,
    applyUpdate,
  };
}
