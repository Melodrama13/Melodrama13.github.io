import { createCaptureCancelContext, isCaptureCancelledError, isCaptureRenderTimeoutError } from '../../services/capture/captureTaskControl.js';
import { waitForCaptureAssetsReady } from '../../services/capture/captureAssetReadiness.js';
import { freezeCaptureCssVariables, hideUnreadyCaptureImages } from '../../services/capture/captureElementState.js';
import { runCaptureRenderAttempts } from '../../services/capture/captureRenderAttempts.js';
import { renderCaptureToCanvas as toCanvas } from '../../services/capture/captureEngineLoader.js';
import { getCardCaptureSections } from './cardPanelCaptureRendering.js';
import { renderCaptureSections } from '../../services/capture/captureSections.js';
import { getCaptureBackgroundColor } from '../../services/capture/captureStyleContext.js';
import { encodeCapturePng, downloadCapturePng } from '../../services/capture/capturePng.js';
import { createCaptureDiagnostics } from '../../services/capture/captureDiagnostics.js';
import { applyCaptureRenderTimeoutOverride } from '../../services/singlePanelMode.js';

/** Owns card capture export behavior for one mounted page instance.
 * Inputs are explicit feature interfaces; getters preserve lazy cross-feature reads.
 */
export function useCardCaptureExport(inputs) {
  const sanitizeExportFileName = (name) => {
    const raw = String(name || '').trim();
    const cleaned = raw
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/[.\s]+$/g, '')
      .trim();
    return cleaned || 'pjsk_stats';
  };

  const formatExportTimestamp = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${y}${m}${d}_${hh}${mm}`;
  };

  const waitNextPaint = () => new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(resolve);
    });
  });

  const resolveExportElementById = (id) => {
    const targetId = String(id || '').trim();
    if (!targetId) return null;

    const exact = document.getElementById(targetId);
    if (!exact) return null;
    if (exact.classList.contains('card-panel') || exact.classList.contains('record-block') || exact.classList.contains('duo-unit-row') || exact.classList.contains('festival-card') || exact.classList.contains('lineup-card') || exact.classList.contains('support-card') || exact.classList.contains('attr-summary-card')) {
      return exact;
    }
    return exact.closest('.duo-unit-row, .record-block, .festival-card, .lineup-card, .support-card, .attr-summary-card, .card-panel');
  };

  const hideExportControlsForLiveCapture = (rootEl) => {
    if (!(rootEl instanceof HTMLElement)) {
      return () => {};
    }
    const selectors = [
      '.card-export-btn',
      '.lineup-toggle-btn',
      '.song-mini-icon-btn',
      '.floating-menu-btn',
      '.nav-collapse-fab'
    ].join(', ');
    const nodes = Array.from(rootEl.querySelectorAll(selectors));
    const touched = [];
    nodes.forEach((node) => {
      if (!(node instanceof HTMLElement)) return;
      touched.push({ node, display: node.style.display });
      node.style.display = 'none';
    });
    return () => {
      touched.forEach((entry) => {
        if (!(entry?.node instanceof HTMLElement)) return;
        entry.node.style.display = entry.display || '';
      });
    };
  };

  const shouldCaptureLiveElementForExport = (targetEl, options = {}) => {
    if (options?.captureLiveElement === true) return true;
    return false;
  };

  const runExportElementPng = async (id, title, options = {}) => {
    const modal = inputs.captureModal;
    if (modal.isExportingPng.value) return;
    const exportLabel = String(options?.taskLabel || title || '当前模块');
    const cancelContext = createCaptureCancelContext();
    const checkCancelled = () => {
      if (cancelContext.isCancelled()) throw new Error('export-cancelled');
    };
    const waitForAssets = promise => Promise.race([
      promise, cancelContext.cancelPromise.then(checkCancelled)
    ]);
    const capture = createCaptureDiagnostics({
      entry: '卡片统计',
      target: exportLabel,
      onUpdate: details => {
        if (!cancelContext.isCancelled() && modal.screenshotModalCancelTask.value === cancelContext.cancel) {
          modal.screenshotModalDetails.value = details;
        }
      }
    });
    const showProgress = (state, title, message) => modal.setScreenshotModalState({
      state, title, message, details: capture.details, cancelTask: cancelContext.cancel
    });
    modal.isExportingPng.value = true;
    showProgress('capturing', '截图中', '[初始化] 正在准备捕获 ' + exportLabel);

    let cloneEl = null;
    let restoreFrozenCssVars = () => {};
    let restoreHiddenLiveControls = () => {};
    const sourceImageHints = new Map();
    try {
      const previousIdle = await waitForAssets(inputs.captureRendering.waitPendingCardCaptureRenderTask(1200));
      if (!previousIdle) inputs.captureRendering.forceReleaseCardCaptureRenderTask();
      checkCancelled();
      if (typeof id === 'string' && !document.getElementById(id)) {
        await inputs.preparePanel(id);
        checkCancelled();
      }
      const targetEl = typeof id === 'string' ? (resolveExportElementById(id) || document.getElementById(id)) : id;
      if (!targetEl) throw new Error('未找到导出区域');
      const deviceTier = inputs.captureRendering.getCaptureDeviceTier();
      const captureLiveElement = shouldCaptureLiveElementForExport(targetEl, options);
      const mediaResult = await inputs.media.prepareMediaForCapture(targetEl, cancelContext, capture.onImageProgress);
      if (mediaResult) capture.onImageProgress(mediaResult);
      checkCancelled();
      const failedImages = new Set(mediaResult?.failedImages);
      const sourceImages = Array.from(targetEl.querySelectorAll('img'));
      sourceImages.forEach((imgEl) => {
        if (!(imgEl instanceof HTMLImageElement) || failedImages.has(imgEl)) return;
        sourceImageHints.set(imgEl, ['loading', 'decoding', 'fetchpriority'].map(name => [name, imgEl.getAttribute(name)]));
        imgEl.setAttribute('loading', 'eager');
        imgEl.setAttribute('decoding', 'sync');
        if ('fetchPriority' in imgEl) {
          imgEl.fetchPriority = 'high';
        }
      });

      await waitForAssets(waitForCaptureAssetsReady(targetEl, {
        maxWaitMs: deviceTier === 'phone' ? 3600 : 3000,
        maxImages: Math.max(120, Math.min(1200, sourceImages.length + 80)),
        filterImage: img => !failedImages.has(img)
      }));
      checkCancelled();

      capture.update({ stage: 'layout' });
      showProgress('capturing', '截图中', captureLiveElement ? '[布局中] 正在使用页面实时布局...' : '[克隆中] 正在准备导出布局...');

      if (!captureLiveElement) {
        cloneEl = await inputs.captureClone.prepareExportClone(targetEl, failedImages);
      }
      checkCancelled();
      const renderEl = cloneEl || targetEl;
      if (captureLiveElement) {
        restoreFrozenCssVars = freezeCaptureCssVariables(renderEl);
        restoreHiddenLiveControls = hideExportControlsForLiveCapture(renderEl);
      }

      const cloneImages = Array.from(renderEl.querySelectorAll('img'));
      if (cloneEl) {
        await waitForAssets(waitForCaptureAssetsReady(cloneEl, {
          maxWaitMs: deviceTier === 'phone' ? 4200 : 3400,
          maxImages: Math.max(180, Math.min(1400, cloneImages.length + 120)),
          filterImage: img => img.dataset.failed !== '1'
        }));
      }
      checkCancelled();
      await waitForAssets(inputs.captureRendering.preloadImageUrlsForCapture(renderEl, {
        maxImages: Math.max(180, Math.min(1200, cloneImages.length + 100)),
        concurrency: deviceTier === 'desktop' ? 12 : 6,
        timeoutMs: deviceTier === 'phone' ? 9000 : 7000,
        isCancelled: cancelContext.isCancelled,
        skipImages: failedImages
      }));

      await waitNextPaint();
      checkCancelled();

      const width = Math.max(1, Math.ceil(renderEl.scrollWidth || renderEl.clientWidth || 0));
      const height = Math.max(1, Math.ceil(renderEl.scrollHeight || renderEl.clientHeight || 0));
      const heavyMediaCount = inputs.captureRendering.countHeavyMediaNodes(renderEl);
      const yearCardCount = targetEl.matches('.year-stats-panel')
        ? targetEl.querySelectorAll('.year-stats-card-entry').length
        : 0;
      const sections = getCardCaptureSections(renderEl);
      const imageRenderBudget = cloneImages.length * 40;
      const sectionRenderBudget = sections.length ? cloneImages.length * 40 + sections.length * 600 : 0;
      const pixelRatioPlan = inputs.captureRendering.buildCapturePixelRatioPlan(deviceTier);
      const finishCaptureAttempt = canvas => {
        if (!cancelContext.isCancelled()) {
          capture.update({
            stage: 'encoding',
            metrics: { dimensions: { width, height, canvasWidth: canvas.width, canvasHeight: canvas.height } }
          });
          showProgress('exporting', '导出图片', '[编码中] 正在生成 PNG 文件...');
        }
        return encodeCapturePng(canvas, cancelContext.isCancelled);
      };
      const blob = await runCaptureRenderAttempts({
        attemptCount: pixelRatioPlan.length,
        finishAttempt: finishCaptureAttempt,
        prepareAttempt: (attemptIdx) => {
          checkCancelled();
          const pixelRatio = pixelRatioPlan[attemptIdx];
          const canvasWidth = Math.max(1, Math.round(width * pixelRatio));
          const canvasHeight = Math.max(1, Math.round(height * pixelRatio));
          const renderTimeoutMs = applyCaptureRenderTimeoutOverride(Math.min(
            56000,
            // Section rendering still embeds every image even when the canvas is small.
            Math.max(12000, yearCardCount * 40, imageRenderBudget, sectionRenderBudget, Math.round(inputs.captureRendering.computeRenderTimeoutMs({
              deviceTier,
              heavyMediaCount,
              width,
              height,
              scale: pixelRatio
            }) * (1.35 + (attemptIdx * 0.25)))))
          );

          capture.startAttempt({
            current: attemptIdx + 1, total: pixelRatioPlan.length,
            width, height, canvasWidth, canvasHeight, pixelRatio, engine: 'html-to-image'
          });
          showProgress(attemptIdx ? 'retrying' : 'capturing', attemptIdx ? '重新渲染' : '截图中', `[渲染中] 正在捕获 ${exportLabel}`);
          return { canvasWidth, canvasHeight, renderTimeoutMs };
        },
        renderAttempt: async ({ canvasWidth, canvasHeight, renderTimeoutMs }) => {
          let attemptFinished = false;
          const isAttemptCancelled = () => attemptFinished || cancelContext.isCancelled();
          const renderTask = inputs.captureRendering.trackCardCaptureRenderTask(renderCaptureSections(renderEl, {
            backgroundColor: getCaptureBackgroundColor(renderEl),
            width,
            height,
            canvasWidth,
            canvasHeight,
            pixelRatio: 1,
            skipFonts: false,
            cacheBust: false,
            skipAutoScale: true,
            imagePlaceholder: inputs.captureRendering.CAPTURE_IMAGE_PLACEHOLDER,
            filter: node => !node.classList?.contains('nav-cutoff-controls')
              && !node.matches?.('img[data-failed="1"]')
              && !failedImages.has(node),
            onEngineFallback: fallback => {
              if (!isAttemptCancelled()) capture.onEngineFallback(fallback);
            }
          }, sections, toCanvas, isAttemptCancelled, progress => {
            if (!isAttemptCancelled()) capture.onSectionProgress(progress);
          }));
          try {
            const canvas = await inputs.captureRendering.withRenderTimeout(renderTask, renderTimeoutMs, cancelContext.cancelPromise);
            if (!canvas) capture.attemptFailed(new Error('toCanvas returned null'));
            return canvas;
          } finally {
            attemptFinished = true;
          }
        },
        handleAttemptError: async (renderError) => {
          capture.attemptFailed(renderError);
          if (isCaptureRenderTimeoutError(renderError)) {
            inputs.captureRendering.forceReleaseCardCaptureRenderTask();
          }
          if (inputs.captureRendering.isEventLikeCaptureError(renderError)) {
            if (cloneEl) hideUnreadyCaptureImages(cloneEl);
            else renderEl.querySelectorAll('img').forEach(img => {
              if (!img.complete || !img.naturalWidth) failedImages.add(img);
            });
            await waitNextPaint();
          }
        }
      });

      const ts = typeof formatExportTimestamp === 'function' ? formatExportTimestamp() : Date.now();
      const safeTitle = typeof sanitizeExportFileName === 'function' ? sanitizeExportFileName(`${title}_${ts}`) : `${title}_${ts}`;

      checkCancelled();
      downloadCapturePng(blob, `${safeTitle}.png`);

      const details = capture.finish({ fileSizeBytes: blob.size });
      const needsRetry = details.stage === 'warning';
      modal.setScreenshotModalState({
        state: details.stage,
        title: '导出成功',
        message: `【${exportLabel}】已导出 PNG`,
        details,
        retryTask: needsRetry ? options.retryTask : null,
        autoCloseMs: needsRetry ? 0 : 1400
      });
    } catch (error) {
      if (cancelContext.isCancelled() || isCaptureCancelledError(error)) {
        // The cancellation owner has already reset the modal. Late work must
        // neither reopen it nor overwrite a newer export's status.
        return;
      }
      if (isCaptureRenderTimeoutError(error)) {
        inputs.captureRendering.forceReleaseCardCaptureRenderTask();
      }
      const details = capture.fail(error);
      modal.setScreenshotModalState({
        state: 'failed',
        title: '截图失败',
        details,
        retryTask: options.retryTask
      });
    } finally {
      for (const [image, hints] of sourceImageHints) for (const [name, value] of hints) {
        if (value === null) image.removeAttribute(name); else image.setAttribute(name, value);
      }
      restoreFrozenCssVars();
      restoreHiddenLiveControls();
      if (modal.screenshotModalCancelTask.value === cancelContext.cancel) {
        modal.screenshotModalCancelTask.value = null;
      }
      if (cloneEl) {
        const cloneHost = cloneEl.parentNode;
        if (cloneHost instanceof HTMLElement && cloneHost.classList.contains('export-clone-host')) {
          cloneHost.remove();
        } else if (cloneEl.parentNode) {
          cloneEl.parentNode.removeChild(cloneEl);
        }
      }
      modal.isExportingPng.value = false;
    }
  };

  const exportElementPng = async (id, title) => {
    await runExportElementPng(id, title, {
      retryTask: () => exportElementPng(id, title)
    });
  };

  return {
    waitNextPaint,
    exportElementPng,
  };
}
