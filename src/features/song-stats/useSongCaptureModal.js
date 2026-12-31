import { ref } from 'vue';
import { createExportLifecycle } from '../../utils/songCapturePolicy.js';
import { createCaptureCancelContext } from '../../services/capture/captureTaskControl.js';
import { createCaptureDiagnostics } from '../../services/capture/captureDiagnostics.js';
import { emitCaptureStatusEvent } from '../../services/capture/captureStatusEvents.js';

/** Per-instance state owned by SongCaptureModal. */
export function createSongCaptureModalState() {
const isExportingPng = ref(false);

const screenshotModalVisible = ref(false);

const screenshotModalState = ref('idle');

const screenshotModalTitle = ref('');

const screenshotModalMessage = ref('');

const screenshotModalDetails = ref(null);

const screenshotModalRetryTask = ref(null);

const screenshotModalCancelTask = ref(null);

const screenshotModalAutoCloseTimer = ref(0);

const songExportLifecycle = createExportLifecycle();

const activeSongExportToken = ref(null);
return { isExportingPng, screenshotModalVisible, screenshotModalState, screenshotModalTitle, screenshotModalMessage, screenshotModalDetails, screenshotModalRetryTask, screenshotModalCancelTask, screenshotModalAutoCloseTimer, songExportLifecycle, activeSongExportToken };
}

/** Explicit dependencies keep this feature instance isolated. Effects connect after page composition. */
export function useSongCaptureModal({
  isExportingPng,
  screenshotModalVisible,
  screenshotModalState,
  screenshotModalTitle,
  screenshotModalMessage,
  screenshotModalDetails,
  screenshotModalRetryTask,
  screenshotModalCancelTask,
  screenshotModalAutoCloseTimer,
  songExportLifecycle,
  activeSongExportToken
}) {
const clearScreenshotModalAutoClose = () => {
  if (!screenshotModalAutoCloseTimer.value) return;
  clearTimeout(screenshotModalAutoCloseTimer.value);
  screenshotModalAutoCloseTimer.value = 0;
};

const resetScreenshotModalState = () => {
  clearScreenshotModalAutoClose();
  screenshotModalVisible.value = false;
  screenshotModalState.value = 'idle';
  screenshotModalTitle.value = '';
  screenshotModalMessage.value = '';
  screenshotModalDetails.value = null;
  screenshotModalRetryTask.value = null;
  screenshotModalCancelTask.value = null;
};

const setScreenshotModalState = ({ state = 'capturing', title = '', message = '', details = null, retryTask = null, cancelTask = null, autoCloseMs = 0 } = {}) => {
  clearScreenshotModalAutoClose();
  if (state === 'idle') {
    resetScreenshotModalState();
    return;
  }
  screenshotModalVisible.value = true;
  screenshotModalState.value = state;
  screenshotModalTitle.value = title;
  screenshotModalMessage.value = message;
  screenshotModalDetails.value = details;
  screenshotModalRetryTask.value = typeof retryTask === 'function' ? retryTask : null;
  screenshotModalCancelTask.value = typeof cancelTask === 'function' ? cancelTask : null;
  emitCaptureStatusEvent({ scope: 'songs', state, title, message, details });
  if (autoCloseMs > 0) {
    screenshotModalAutoCloseTimer.value = setTimeout(() => {
      if (!isExportingPng.value) {
        resetScreenshotModalState();
      }
      screenshotModalAutoCloseTimer.value = 0;
    }, autoCloseMs);
  }
};

const startSongCapture = (token, target, retryTask) => {
  const cancelContext = createCaptureCancelContext();
  const capture = createCaptureDiagnostics({
    entry: '乐曲统计',
    target,
    onUpdate: details => {
      if (songExportLifecycle.isLive(token)) screenshotModalDetails.value = details;
    }
  });
  const show = (state, title, { message, active, canRetry, autoCloseMs } = {}) => setSongExportModalState(token, {
    state,
    title,
    message,
    details: capture.details,
    retryTask: canRetry ? retryTask : null,
    cancelTask: active ? cancelContext.cancel : null,
    autoCloseMs
  });
  show('capturing', '截图中', { active: true });
  return {
    capture,
    cancelContext,
    showRendering: current => show(current > 1 ? 'retrying' : 'capturing', current > 1 ? '重新渲染' : '截图中', { active: true }),
    showEncoding: () => show('exporting', '导出图片', { active: true }),
    complete(fileSizeBytes) {
      const details = capture.finish({ fileSizeBytes });
      const warning = details.stage === 'warning';
      show(details.stage, warning ? '导出完成' : '导出成功', {
        message: `【${target}】已导出 PNG`,
        canRetry: warning,
        autoCloseMs: warning ? 0 : 1400
      });
    },
    fail(error) {
      capture.fail(error);
      show('failed', '截图失败', { canRetry: true });
    },
    dismiss: () => setSongExportModalState(token, { state: 'idle' })
  };
};

const setSongExportModalState = (token, payload = {}) => {
  if (!songExportLifecycle.isLive(token)) return false;
  setScreenshotModalState(payload);
  return true;
};

const closeScreenshotModal = () => {
  if (isExportingPng.value && screenshotModalState.value !== 'failed') return;
  resetScreenshotModalState();
};

const forceCancelScreenshotExport = () => {
  const task = screenshotModalCancelTask.value;
  songExportLifecycle.cancel(activeSongExportToken.value);
  if (typeof task === 'function') {
    task();
  }
  resetScreenshotModalState();
};

const retryScreenshotExport = async () => {
  if (isExportingPng.value) return;
  const task = screenshotModalRetryTask.value;
  if (typeof task !== 'function') return;
  screenshotModalRetryTask.value = null;
  await task();
};

return { clearScreenshotModalAutoClose, startSongCapture, closeScreenshotModal, forceCancelScreenshotExport, retryScreenshotExport };
}
