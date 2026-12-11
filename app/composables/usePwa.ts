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
const updateBlockedByUnsaved = ref(false);
let reloadCallback: () => void = () => {
  if (typeof window !== 'undefined') window.location.reload();
};
let controllerListenerAttached = false;
function onControllerChange() {
  if (!isApplyingUpdate.value) return;
  isApplyingUpdate.value = false;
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
    updateAvailable.value = true;
    updateDismissed.value = false;
  }
}
function markUpdateAvailable() {
  updateAvailable.value = true;
  updateDismissed.value = false;
  updateBlockedByUnsaved.value = false;
}
function dismissUpdate() {
  updateDismissed.value = true;
}
async function promptInstall(): Promise<BeforeInstallPromptOutcome | 'unavailable'> {
  const event = deferredPrompt.value;
  if (!event) return 'unavailable';
  await event.prompt();
  const choice = await event.userChoice;
  if (choice.outcome === 'accepted') deferredPrompt.value = null;
  return choice.outcome;
}
function applyUpdate(): ApplyPwaUpdateResult {
  if (isApplyingUpdate.value) return 'already_applying';
  if (hasUnsavedProgressChanges()) {
    updateBlockedByUnsaved.value = true;
    return 'blocked_unsaved';
  }
  const waiting = registration.value?.waiting;
  if (!waiting) return 'no_waiting_worker';
  updateBlockedByUnsaved.value = false;
  isApplyingUpdate.value = true;
  ensureControllerListener();
  waiting.postMessage({ type: 'SKIP_WAITING' });
  return 'reloading';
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
  updateBlockedByUnsaved.value = false;
  controllerListenerAttached = false;
  reloadCallback = () => {
    if (typeof window !== 'undefined') window.location.reload();
  };
}
export function usePwa() {
  const canInstall = computed(() => deferredPrompt.value !== null && !isInstalled.value);
  const showUpdateBanner = computed(() => updateAvailable.value && !updateDismissed.value);
  return {
    canInstall,
    showUpdateBanner,
    updateAvailable: readonly(updateAvailable),
    isInstalled: readonly(isInstalled),
    isApplyingUpdate: readonly(isApplyingUpdate),
    updateBlockedByUnsaved: readonly(updateBlockedByUnsaved),
    handleBeforeInstallPrompt,
    handleAppInstalled,
    setRegistration,
    markUpdateAvailable,
    dismissUpdate,
    promptInstall,
    applyUpdate,
  };
}
