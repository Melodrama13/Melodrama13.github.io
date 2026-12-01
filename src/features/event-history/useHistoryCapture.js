import { nextTick } from 'vue';
import { renderCaptureToCanvas as toCanvas } from '../../services/capture/captureEngineLoader.js';
import { getSiteMediaRecovery } from '../../utils/mediaImageRecovery.js';
import { getCaptureBackgroundColor } from '../../services/capture/captureStyleContext.js';
import { encodeCapturePng, downloadCapturePng } from '../../services/capture/capturePng.js';
import { createCaptureDiagnostics } from '../../services/capture/captureDiagnostics.js';
import { isCaptureCancelledError } from '../../services/capture/captureTaskControl.js';

/** Capture owns its per-instance state and behavior.
 * Named peer ports are explicit, lazy references to preserve cross-feature initialization.
 * Dependencies: CaptureRange, Navigation, ProgressiveRender, CapturePolicy, CaptureAssets.
 */
export function useHistoryCapture(ports) {
const getHistoryEventKeysFromExportRows = (rows) => {
  const keys = new Set();
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    if (!(row instanceof HTMLElement)) return;
    if (!row.classList.contains('event-item')) return;
    const idKey = ports.captureRange.parseEventIdFromDomId(row.id);
    if (idKey) keys.add(`event-${idKey}`);
  });
  return keys;
};

const exportPredictedRangePng = async (options = {}) => {
  options ??= {};
  const includeBirthdayRows = options?.includeBirthdayRows !== false;
  const onStatus = typeof options?.onStatus === 'function' ? options.onStatus : null;
  const cancelPromise = options?.cancelPromise || null;
  const isCancelled = typeof options?.isCancelled === 'function' ? options.isCancelled : (() => false);
  const range = [options.rangeStartId, options.rangeEndId].map(id => String(id || '').replace(/\D/g, '')).filter(Boolean);
  const capture = createCaptureDiagnostics({
    entry: '历史活动范围',
    target: range.length ? '活动 ' + range.join('–') : '预测活动',
    startedAt: options.startedAt,
    onUpdate: details => {
      if (isCancelled()) return;
      const retrying = details.metrics.attempt?.current > 1;
      const state = details.stage === 'encoding' ? 'exporting'
        : ['success', 'warning', 'failed'].includes(details.stage) ? details.stage
          : retrying ? 'retrying' : 'capturing';
      onStatus?.({ state, stage: details.stage, details });
    }
  });

  let exportClone = null;
  let releaseExportRows = null;
  const checkCancelled = () => {
    if (isCancelled()) throw new Error('export-cancelled');
  };
  try {
    capture.update();
    const { rows, error } = ports.captureRange.getExportRowsInRange(includeBirthdayRows, {
      rangeStartId: options.rangeStartId,
      rangeEndId: options.rangeEndId
    });
    if (error) throw new Error(error);
    ports.navigation.finishEditorLayoutTransition();
    await nextTick();
    const listEl = ports.navigation.listRef.value;
    if (!listEl) throw new Error('历史列表尚未渲染完成。');

    releaseExportRows = ports.progressiveRender.retainEventRowsForExport(getHistoryEventKeysFromExportRows(rows));
    const deviceTier = ports.capturePolicy.getHistoryCaptureDeviceTier();
    await nextTick();
    await ports.captureAssets.waitHistoryNextPaint();
    checkCancelled();
    const images = await getSiteMediaRecovery().prepareForCapture(rows, { isCancelled, cancelPromise }, {
      allowPartialFailure: true,
      onProgress: capture.onImageProgress
    });
    capture.onImageProgress(images);
    checkCancelled();
    capture.update({ stage: 'layout' });
    exportClone = ports.captureAssets.prepareHistoryExportClone(listEl, rows, new Set(images.failedImages));
    if (!exportClone?.target) throw new Error('没有可截图的历史活动行。');
    const renderTarget = exportClone.target;
    const imageCount = renderTarget.querySelectorAll('img').length;
    await ports.captureAssets.waitHistoryNextPaint();
    await ports.captureAssets.waitForHistoryExportAssets(renderTarget, {
      maxWaitMs: deviceTier === 'phone' ? 3600 : 2800,
      maxImages: Math.max(120, Math.min(900, imageCount + 80))
    });
    checkCancelled();
    await ports.captureAssets.preloadHistoryImageUrlsForCapture(renderTarget, {
      maxImages: Math.max(160, Math.min(1000, imageCount + 100)),
      concurrency: deviceTier === 'desktop' ? 12 : 6,
      timeoutMs: deviceTier === 'phone' ? 9000 : 7000,
      isCancelled,
      cancelPromise
    });
    await ports.captureAssets.waitHistoryNextPaint();
    checkCancelled();

    const { width, height } = exportClone.measureBounds();
    const scales = ports.capturePolicy.buildHistoryScaleCandidates({
      bounds: { top: 0, width, height },
      deviceTier,
      deviceScale: Number(window.devicePixelRatio || 1),
      useExperimentalHQ: !!options.experimentalHQ
    });
    const backgroundColor = getCaptureBackgroundColor(renderTarget, '#f4f7f6');
    let lastError;
    let blob;
    for (const [index, scale] of scales.entries()) {
      checkCancelled();
      const canvasWidth = Math.max(1, Math.round(width * scale));
      const canvasHeight = Math.max(1, Math.round(height * scale));
      capture.startAttempt({ current: index + 1, total: scales.length, width, height, canvasWidth, canvasHeight, pixelRatio: scale, engine: 'html-to-image' });
      const timeoutMs = ports.capturePolicy.computeHistoryCaptureTimeoutMs({ deviceTier, width, height, scale });
      let abandoned = false;
      const pendingCanvas = toCanvas(renderTarget, {
        backgroundColor, width, height, canvasWidth, canvasHeight,
        pixelRatio: 1, skipFonts: false, cacheBust: false, skipAutoScale: true,
        imagePlaceholder: ports.captureAssets.HISTORY_CAPTURE_IMAGE_PLACEHOLDER,
        onEngineFallback: progress => {
          if (!abandoned && !isCancelled()) capture.onEngineFallback(progress);
        }
      }).then(canvas => {
        if (abandoned && canvas) canvas.width = canvas.height = 0;
        return canvas;
      });
      try {
        const canvas = await ports.capturePolicy.withCaptureTimeout(pendingCanvas, timeoutMs, cancelPromise);
        capture.update({ stage: 'encoding', metrics: { dimensions: { width, height, canvasWidth: canvas.width, canvasHeight: canvas.height } } });
        blob = await encodeCapturePng(canvas, isCancelled);
        break;
      } catch (error) {
        abandoned = true;
        if (isCaptureCancelledError(error)) throw error;
        lastError = error;
        capture.attemptFailed(error);
      }
    }
    if (!blob) throw lastError || new Error('截图没有生成画布。');

    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const fallback = `pjsk-predict-snapshot-${y}${m}${d}`;
    const fileBaseName = ports.captureRange.sanitizeExportBaseName(options?.fileBaseName || fallback);

    checkCancelled();
    downloadCapturePng(blob, `${fileBaseName}.png`);
    const details = capture.finish({ fileSizeBytes: blob.size });
    return { ok: true, message: details.warnings[0] || '预测截图导出成功。', details };
  } catch (err) {
    if (isCancelled() || isCaptureCancelledError(err)) {
      return { ok: false, cancelled: true, message: '已取消截图。' };
    }
    console.error('导出预测截图失败', err);
    const details = capture.fail(err);
    return { ok: false, message: details.errorInfo.reason, details };
  } finally {
    if (exportClone?.host instanceof HTMLElement) {
      exportClone.host.remove();
    }
    releaseExportRows?.();
  }
};


return {
  exportPredictedRangePng,
};
}
