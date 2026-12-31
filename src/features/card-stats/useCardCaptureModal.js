import { ref, shallowRef } from 'vue';
import { emitCaptureStatusEvent } from '../../services/capture/captureStatusEvents.js';

/** Owns card capture modal behavior for one mounted page instance.
 * Inputs are explicit feature interfaces; getters preserve lazy cross-feature reads.
 */
export function useCardCaptureModal(inputs) {
  const isExportingPng = ref(false);

  const screenshotModalVisible = ref(false);

  const screenshotModalState = ref('idle');

  const screenshotModalTitle = ref('');

  const screenshotModalMessage = ref('');

  const screenshotModalDetails = shallowRef(null);

  const screenshotModalRetryTask = ref(null);

  const screenshotModalCancelTask = ref(null);

  let screenshotModalAutoCloseTimer = 0;

  const clearScreenshotModalAutoClose = () => {
    if (!screenshotModalAutoCloseTimer) return;
    clearTimeout(screenshotModalAutoCloseTimer);
    screenshotModalAutoCloseTimer = 0;
  };

  const setScreenshotModalState = ({ state = 'capturing', title = '', message = '', details = null, retryTask = null, cancelTask = null, autoCloseMs = 0 } = {}) => {
    clearScreenshotModalAutoClose();
    screenshotModalVisible.value = true;
    screenshotModalState.value = state;
    screenshotModalTitle.value = title;
    screenshotModalMessage.value = message;
    screenshotModalDetails.value = details;
    screenshotModalRetryTask.value = typeof retryTask === 'function' ? retryTask : null;
    screenshotModalCancelTask.value = typeof cancelTask === 'function' ? cancelTask : null;
    emitCaptureStatusEvent({ scope: 'cards', state, title, message, details });
    if (autoCloseMs > 0) {
      screenshotModalAutoCloseTimer = setTimeout(() => {
        if (!isExportingPng.value) {
          resetScreenshotModal();
        }
        screenshotModalAutoCloseTimer = 0;
      }, autoCloseMs);
    }
  };

  const resetScreenshotModal = () => {
    clearScreenshotModalAutoClose();
    screenshotModalVisible.value = false;
    screenshotModalState.value = 'idle';
    screenshotModalTitle.value = '';
    screenshotModalMessage.value = '';
    screenshotModalDetails.value = null;
    screenshotModalRetryTask.value = null;
    screenshotModalCancelTask.value = null;
  };

  const closeScreenshotModal = () => {
    if (!isExportingPng.value) resetScreenshotModal();
  };

  const forceCancelScreenshotExport = () => {
    const task = screenshotModalCancelTask.value;
    if (typeof task !== 'function') return;
    task();
    inputs.captureRendering.forceReleaseCardCaptureRenderTask();
    resetScreenshotModal();
  };

  const retryScreenshotExport = async () => {
    if (isExportingPng.value) return;
    const task = screenshotModalRetryTask.value;
    if (typeof task !== 'function') return;
    screenshotModalRetryTask.value = null;
    await task();
  };

  return {
    setScreenshotModalState,
    screenshotModalCancelTask,
    clearScreenshotModalAutoClose,
    screenshotModalRetryTask,
    isExportingPng,
    screenshotModalVisible,
    closeScreenshotModal,
    screenshotModalState,
    screenshotModalTitle,
    forceCancelScreenshotExport,
    screenshotModalMessage,
    screenshotModalDetails,
    retryScreenshotExport,
  };
}
