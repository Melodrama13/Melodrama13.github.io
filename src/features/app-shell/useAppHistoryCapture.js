import { ref, computed, nextTick } from "vue";
import { dismissTransientOverlays } from "../../ui/transientOverlays.js";
import { createCaptureDiagnostics } from '../../services/capture/captureDiagnostics.js';
import { createCaptureCancelContext as createScreenshotExportCancelContext, isCaptureCancelledError } from '../../services/capture/captureTaskControl.js';
import { emitCaptureStatusEvent } from '../../services/capture/captureStatusEvents.js';

/** Owns application history capture with per-instance state and explicit peer interfaces. */
export function useAppHistoryCapture(ports = {}) {
const exportBirthdayRowsInPng = ref(true);

const isScreenshotExporting = ref(false);

const screenshotStatusText = ref('');

const screenshotExportModalVisible = ref(false);

const screenshotExportModalState = ref('idle');

const screenshotExportModalTitle = ref('');

const screenshotExportModalMessage = ref('');
const screenshotExportModalDetails = ref(null);

const screenshotExportModalRetryTask = ref(null);

const screenshotExportModalCancelTask = ref(null);

const showScreenshotConfirmPanel = ref(false);

const isPreparingScreenshotExport = ref(false);

const screenshotExportFileName = ref('');

const screenshotConfirmRange = ref({ firstId: '', lastId: '' });

const screenshotRangeStartId = ref('');

const screenshotRangeEndId = ref('');

let screenshotExportModalAutoCloseTimer = null;
let activeScreenshotExportContext = null;
let screenshotPreparationId = 0;

const screenshotConfirmRangeText = computed(() => {
  const firstId = String(screenshotRangeStartId.value || screenshotConfirmRange.value.firstId || '').trim();
  const lastId = String(screenshotRangeEndId.value || screenshotConfirmRange.value.lastId || '').trim();
  if (!firstId || !lastId) return '';
  return `${firstId}~${lastId}`;
});

const normalizeRangeEventIdInput = (value) => String(value || '').replace(/\D+/g, '').trim();

const clearScreenshotExportModalAutoClose = () => {
  if (!screenshotExportModalAutoCloseTimer) return;
  clearTimeout(screenshotExportModalAutoCloseTimer);
  screenshotExportModalAutoCloseTimer = null;
};

const setScreenshotExportModalState = ({ state = 'capturing', title = '', message = '', details = null, retryTask = null, cancelTask = null, autoCloseMs = 0, dismissOverlays = true } = {}) => {
  clearScreenshotExportModalAutoClose();
  if (dismissOverlays && !screenshotExportModalVisible.value) dismissTransientOverlays();
  screenshotExportModalVisible.value = true;
  screenshotExportModalState.value = state;
  screenshotExportModalTitle.value = title;
  screenshotExportModalMessage.value = message;
  screenshotExportModalDetails.value = details;
  screenshotExportModalRetryTask.value = typeof retryTask === 'function' ? retryTask : null;
  screenshotExportModalCancelTask.value = typeof cancelTask === 'function' ? cancelTask : null;
  emitCaptureStatusEvent({ scope: 'history', state, title, message, details });
  if (autoCloseMs > 0) {
    screenshotExportModalAutoCloseTimer = setTimeout(() => {
      screenshotExportModalVisible.value = false;
      screenshotExportModalAutoCloseTimer = null;
    }, autoCloseMs);
  }
};

const closeScreenshotExportModal = () => {
  if (isScreenshotExporting.value && screenshotExportModalState.value !== 'failed') return;
  clearScreenshotExportModalAutoClose();
  screenshotExportModalVisible.value = false;
  screenshotExportModalState.value = 'idle';
  screenshotExportModalTitle.value = '';
  screenshotExportModalMessage.value = '';
  screenshotExportModalDetails.value = null;
  screenshotExportModalRetryTask.value = null;
  screenshotExportModalCancelTask.value = null;
};

const forceCancelScreenshotExport = () => {
  const task = screenshotExportModalCancelTask.value;
  if (typeof task === 'function') {
    task();
  }
  isScreenshotExporting.value = false;
  clearScreenshotExportModalAutoClose();
  screenshotExportModalVisible.value = false;
  screenshotExportModalState.value = 'idle';
  screenshotExportModalTitle.value = '';
  screenshotExportModalMessage.value = '';
  screenshotExportModalDetails.value = null;
  screenshotExportModalRetryTask.value = null;
  screenshotExportModalCancelTask.value = null;
};

const retryScreenshotExport = async () => {
  if (isScreenshotExporting.value) return;
  const task = screenshotExportModalRetryTask.value;
  if (typeof task !== 'function') return;
  screenshotExportModalRetryTask.value = null;
  await task();
};

const applyHistoryCaptureProgress = (status, options = {}) => {
  if (!['capturing', 'retrying', 'exporting'].includes(status?.state)) return;
  const retrying = status.state === 'retrying' || options.fromRetry;
  setScreenshotExportModalState({
    state: status.state === 'exporting' ? 'exporting' : retrying ? 'retrying' : 'capturing',
    title: status.state === 'retrying' ? '降低清晰度重试中' : retrying ? '重新截图中' : '截图中',
    details: status.details,
    cancelTask: options.cancelTask,
    dismissOverlays: options.dismissOverlays
  });
};

const prepareScreenshotExport = async () => {
  const sourceName = String(ports.predictionSources.activePredictSourceName.value || '').trim() || '预测数据源';
  const userName = ports.predictionFiles.sanitizeExportFileName(ports.predictionSources.normalizeUserName(ports.predictionSources.predictUserName.value));
  const defaultBaseName = ports.predictionFiles.sanitizeExportFileName(`pjsk-${userName}-${sourceName}-预测截图`);
  const switchedToHistory = ports.tabCatalog.currentTab.value !== 'history';

  if (switchedToHistory) {
    ports.tabNavigation.setCurrentTab('history');
    await nextTick();
  }

  await nextTick();
  await new Promise((resolve) => requestAnimationFrame(resolve));
  if (switchedToHistory) {
    await new Promise((resolve) => requestAnimationFrame(resolve));
  }

  const instance = ports.tabNavigation.tabComponentRef.value;
  if (!instance || typeof instance.exportPredictedRangePng !== 'function') {
    return { ok: false, message: '历史页面尚未准备完成，请稍后重试。' };
  }
  if (typeof instance.getPredictedExportRangeInfo !== 'function') {
    return { ok: false, message: '历史页面尚未准备完成，请稍后重试。' };
  }

  const rangeInfo = instance.getPredictedExportRangeInfo(!!exportBirthdayRowsInPng.value);
  if (!rangeInfo?.ok) {
    return { ok: false, message: rangeInfo?.message || '导出失败，请稍后重试。' };
  }

  return {
    ok: true,
    defaultBaseName,
    firstId: String(rangeInfo.firstEventId || '').trim(),
    lastId: String(rangeInfo.lastEventId || '').trim()
  };
};

const openScreenshotExportConfirm = async () => {
  if (isScreenshotExporting.value || !ports.sourceMenu.sourceMenuOpen.value) return;
  const preparationId = ++screenshotPreparationId;
  const isCurrentPreparation = () => preparationId === screenshotPreparationId && ports.sourceMenu.sourceMenuOpen.value;
  ports.sourceMenu.renameSourceTargetId.value = '';
  ports.sourceMenu.renameSourceDraftName.value = '';
  ports.sourceMenu.showCreateSourceConfirmPanel.value = false;
  showScreenshotConfirmPanel.value = false;
  isPreparingScreenshotExport.value = true;
  screenshotStatusText.value = '正在准备截图范围...';
  try {
    const prepared = await prepareScreenshotExport();
    if (!isCurrentPreparation()) return;
    if (!prepared.ok) {
      alert(prepared.message || '导出失败，请稍后重试。');
      showScreenshotConfirmPanel.value = false;
      screenshotStatusText.value = '';
      return;
    }
    screenshotConfirmRange.value = { firstId: prepared.firstId, lastId: prepared.lastId };
    screenshotRangeStartId.value = prepared.firstId;
    screenshotRangeEndId.value = prepared.lastId;
    screenshotExportFileName.value = prepared.defaultBaseName;
    showScreenshotConfirmPanel.value = true;
    screenshotStatusText.value = '';
  } catch (error) {
    if (!isCurrentPreparation()) return;
    console.error('准备截图导出失败', error);
    alert('导出失败，请稍后重试。');
    showScreenshotConfirmPanel.value = false;
    screenshotStatusText.value = '';
  } finally {
    if (preparationId === screenshotPreparationId) isPreparingScreenshotExport.value = false;
  }
};

const cancelScreenshotExport = () => {
  screenshotPreparationId += 1;
  if (isPreparingScreenshotExport.value) screenshotStatusText.value = '';
  isPreparingScreenshotExport.value = false;
  if (isScreenshotExporting.value) return;
  showScreenshotConfirmPanel.value = false;
  screenshotRangeStartId.value = '';
  screenshotRangeEndId.value = '';
};

const buildScreenshotExportRequest = () => {
  const sourceName = String(ports.predictionSources.activePredictSourceName.value || '').trim() || '预测数据源';
  const userName = ports.predictionFiles.sanitizeExportFileName(ports.predictionSources.normalizeUserName(ports.predictionSources.predictUserName.value));
  const defaultBaseName = ports.predictionFiles.sanitizeExportFileName(`pjsk-${userName}-${sourceName}-预测截图`);
  const fileBaseName = ports.predictionFiles.sanitizeExportFileName(String(screenshotExportFileName.value || '').trim() || defaultBaseName);
  const rangeStartId = normalizeRangeEventIdInput(screenshotRangeStartId.value || screenshotConfirmRange.value.firstId);
  const rangeEndId = normalizeRangeEventIdInput(screenshotRangeEndId.value || screenshotConfirmRange.value.lastId);

  if (!rangeStartId || !rangeEndId) {
    return { ok: false, message: '请输入有效的起止活动ID。', payload: null };
  }

  const predictableRange = ports.predictionSchedule.getPredictableEventIdRange();
  if (!predictableRange.ok) {
    return { ok: false, message: '当前没有可预测活动，无法导出截图。', payload: null };
  }

  const startNum = Number(rangeStartId);
  const endNum = Number(rangeEndId);
  const minSelected = Math.min(startNum, endNum);
  const maxSelected = Math.max(startNum, endNum);
  if (minSelected < predictableRange.minId || maxSelected > predictableRange.maxId) {
    return {
      ok: false,
      message: `活动ID需在可预测范围内：${predictableRange.minId}~${predictableRange.maxId}`,
      payload: null
    };
  }

  return {
    ok: true,
    message: '',
    payload: {
      includeBirthdayRows: !!exportBirthdayRowsInPng.value,
      fileBaseName,
      experimentalHQ: false,
      rangeStartId,
      rangeEndId
    }
  };
};

const runHistoryCaptureTask = async ({ entry, target, run, fromRetry = false, dismissOverlays = false }) => {
  if (isScreenshotExporting.value || activeScreenshotExportContext) return { ok: false, message: '正在导出截图。' };
  isScreenshotExporting.value = true;
  const cancelContext = createScreenshotExportCancelContext();
  activeScreenshotExportContext = cancelContext;
  const isCurrentCapture = () => activeScreenshotExportContext === cancelContext && !cancelContext.isCancelled();
  const retryTask = () => runHistoryCaptureTask({ entry, target, run, fromRetry: true, dismissOverlays });
  const onStatus = status => {
    if (isCurrentCapture()) applyHistoryCaptureProgress(status, { fromRetry, cancelTask: cancelContext.cancel, dismissOverlays });
  };
  const capture = createCaptureDiagnostics({
    entry, target,
    onUpdate: details => {
      if (['success', 'warning', 'failed'].includes(details.stage)) return;
      onStatus({
        state: details.stage === 'encoding' ? 'exporting' : details.metrics.attempt?.current > 1 ? 'retrying' : 'capturing',
        details
      });
    }
  });
  setScreenshotExportModalState({
    dismissOverlays,
    state: fromRetry ? 'retrying' : 'capturing',
    title: fromRetry ? '重新截图中' : '截图中',
    message: '正在准备导出...',
    details: capture.details,
    cancelTask: cancelContext.cancel
  });

  try {
    const result = await run({ capture, onStatus, isCancelled: cancelContext.isCancelled, cancelPromise: cancelContext.cancelPromise });

    if (!isCurrentCapture()) {
      return { ok: false, message: '已取消截图。' };
    }
    if (result?.cancelled) {
      forceCancelScreenshotExport();
      return { ok: false, message: '已取消截图。' };
    }

    if (!result?.ok) {
      const details = result?.details || capture.fail(new Error(result?.message || '截图未返回结果。'));
      setScreenshotExportModalState({
        state: 'failed',
        title: '截图失败',
        details,
        retryTask
      });
      return { ok: false, message: details.errorInfo.reason };
    }

    const warning = result.details?.stage === 'warning';
    setScreenshotExportModalState({
      state: warning ? 'warning' : 'success',
      title: '截图完成',
      message: warning ? '' : result.message,
      details: result.details,
      retryTask: warning ? retryTask : null,
      autoCloseMs: warning ? 0 : 1400
    });
    return { ok: true, message: '' };
  } catch (error) {
    if (!isCurrentCapture()) return { ok: false, message: '已取消截图。' };
    if (isCaptureCancelledError(error)) {
      forceCancelScreenshotExport();
      return { ok: false, cancelled: true, message: '已取消截图。' };
    }
    console.error(entry + '截图失败', error);
    const details = capture.fail(error);
    setScreenshotExportModalState({
      state: 'failed',
      title: '截图失败',
      details,
      retryTask
    });
    return { ok: false, message: details.errorInfo.reason };
  } finally {
    if (activeScreenshotExportContext === cancelContext) {
      activeScreenshotExportContext = null;
      if (screenshotExportModalCancelTask.value === cancelContext.cancel) {
        screenshotExportModalCancelTask.value = null;
      }
      isScreenshotExporting.value = false;
    }
  }
};

const runScreenshotExport = async (payload, options = {}) => {
  if (!payload || typeof payload !== 'object') return { ok: false, message: '导出参数无效。' };
  return runHistoryCaptureTask({
    entry: '历史活动范围',
    target: '活动 ' + payload.rangeStartId + '–' + payload.rangeEndId,
    fromRetry: options?.fromRetry,
    dismissOverlays: true,
    async run({ capture, onStatus, isCancelled, cancelPromise }) {
      const switched = ports.tabCatalog.currentTab.value !== 'history';
      if (switched) {
        ports.tabNavigation.setCurrentTab('history');
        await nextTick();
      }
      await nextTick();
      await new Promise(resolve => requestAnimationFrame(resolve));
      if (switched) await new Promise(resolve => requestAnimationFrame(resolve));
      if (isCancelled()) return { cancelled: true };
      const instance = ports.tabNavigation.tabComponentRef.value;
      if (typeof instance?.exportPredictedRangePng !== 'function') throw new Error('历史页面尚未准备完成。');
      const result = await instance.exportPredictedRangePng({
        ...payload, isCancelled, cancelPromise, startedAt: capture.details.startedAt, onStatus
      });
      if (result?.ok && !isCancelled()) {
        showScreenshotConfirmPanel.value = false;
        screenshotRangeStartId.value = '';
        screenshotRangeEndId.value = '';
      }
      return result;
    }
  });
};

const confirmScreenshotExport = async () => {
  if (isScreenshotExporting.value) return;
  const request = buildScreenshotExportRequest();
  if (!request.ok) {
    alert(request.message || '导出参数不正确，请检查后重试。');
    return;
  }
  await runScreenshotExport(request.payload, { fromRetry: false });
};

return {
exportBirthdayRowsInPng,
isScreenshotExporting,
screenshotStatusText,
screenshotExportModalVisible,
screenshotExportModalState,
screenshotExportModalTitle,
screenshotExportModalMessage,
screenshotExportModalDetails,
screenshotExportModalRetryTask,
screenshotExportModalCancelTask,
showScreenshotConfirmPanel,
isPreparingScreenshotExport,
screenshotExportFileName,
screenshotConfirmRange,
screenshotRangeStartId,
screenshotRangeEndId,
get screenshotExportModalAutoCloseTimer() { return screenshotExportModalAutoCloseTimer; }, set screenshotExportModalAutoCloseTimer(value) { screenshotExportModalAutoCloseTimer = value; },
screenshotConfirmRangeText,
normalizeRangeEventIdInput,
clearScreenshotExportModalAutoClose,
setScreenshotExportModalState,
closeScreenshotExportModal,
forceCancelScreenshotExport,
retryScreenshotExport,
applyHistoryCaptureProgress,
createScreenshotExportCancelContext,
prepareScreenshotExport,
openScreenshotExportConfirm,
cancelScreenshotExport,
buildScreenshotExportRequest,
runHistoryCaptureTask,
runScreenshotExport,
confirmScreenshotExport
};
}
