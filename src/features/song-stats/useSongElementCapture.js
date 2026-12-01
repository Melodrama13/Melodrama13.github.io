import {
  buildRenderAttemptTimeouts,
  createRenderTaskTracker,
  getCaptureReadyTimeoutMs,
  PENDING_RENDER_BUSY_WAIT_MS,
  RENDER_TASK_SETTLE_GRACE_MS,
  waitForRenderTimeoutOutcome,
  withRenderTimeout
} from '../../utils/songCapturePolicy.js';
import { getCaptureDeviceTier, countHeavyMediaNodes, buildCapturePixelRatioPlan } from './songCapturePolicy.js';
import { isCaptureRenderTimeoutError } from '../../services/capture/captureTaskControl.js';
import { preloadImageUrlsForCapture } from './songCapturePreload.js';
import { freezeCaptureCssVariables } from '../../services/capture/captureElementState.js';
import { waitNextPaint } from './songFormatters.js';
import { runCaptureRenderAttempts } from '../../services/capture/captureRenderAttempts.js';
import { renderCaptureToCanvas, renderHtmlCapture } from '../../services/capture/captureEngineLoader.js';
import { CAPTURE_IMAGE_PLACEHOLDER } from './songCaptureClone.js';
import { encodeCapturePng } from '../../services/capture/capturePng.js';
import { renderCaptureSections, shouldSplitCapture } from '../../services/capture/captureSections.js';
import { getSiteMediaRecovery } from '../../utils/mediaImageRecovery.js';
import { getCaptureBackgroundColor } from '../../services/capture/captureStyleContext.js';

export function createSongElementCaptureState() {
  return { songCaptureRenderTracker: createRenderTaskTracker() };
}

const hideExportControlsForLiveCapture = (rootEl) => {
  const selectors = [
    '.song-export-btn',
    '.song-role-card-tools',
    '.song-oc-event-unit-tools',
    '.anvo-mode-switch',
    '.song-mini-icon-btn'
  ].join(', ');
  const controls = [...rootEl.querySelectorAll(selectors)]
    .filter(node => node instanceof HTMLElement)
    .map(node => [node, node.style.display]);
  for (const [node] of controls) node.style.display = 'none';
  return () => {
    for (const [node, display] of controls) node.style.display = display;
  };
};

const shouldCaptureLiveElementForExport = (targetEl, options) => options.captureLiveElement === true
  || targetEl.classList.contains('song-role-card')
  || targetEl.classList.contains('song-oc-event-unit-card');

export function useSongElementCapture({ songCaptureRenderTracker, prepareSongExportClone }) {
  const exportElementPng = async (targetEl, session, options = {}) => {
    const { capture, cancelContext, showEncoding, showRendering } = session;
    const checkCancelled = () => {
      if (cancelContext.isCancelled()) throw new Error('export-cancelled');
    };
    const previousIdle = await songCaptureRenderTracker.wait(PENDING_RENDER_BUSY_WAIT_MS);
    checkCancelled();
    if (!previousIdle) throw new Error('previous-render-still-running');

    const deviceTier = getCaptureDeviceTier();
    const captureLiveElement = shouldCaptureLiveElementForExport(targetEl, options);
    let cloneEl;
    let restoreFrozenCssVars = () => {};
    let restoreHiddenLiveControls = () => {};

    try {
      const imageResult = await getSiteMediaRecovery().prepareForCapture(targetEl, cancelContext, {
        allowPartialFailure: true,
        onProgress: capture.onImageProgress
      });
      if (imageResult) capture.onImageProgress(imageResult);
      checkCancelled();
      capture.update({ stage: 'layout' });
      const failedImages = new Set(imageResult?.failedImages);
      if (!captureLiveElement) cloneEl = await prepareSongExportClone(targetEl, failedImages);
      const renderEl = cloneEl || targetEl;
      if (captureLiveElement) {
        restoreFrozenCssVars = freezeCaptureCssVariables(renderEl);
        restoreHiddenLiveControls = hideExportControlsForLiveCapture(renderEl);
      }

      await preloadImageUrlsForCapture(renderEl, {
        maxWaitMs: getCaptureReadyTimeoutMs({ deviceTier, phase: cloneEl ? 'clone' : 'source' }),
        maxImages: cloneEl ? 1400 : 1200,
        failedImages
      });
      const excludedImages = cloneEl ? new Set(cloneEl.querySelectorAll('img[data-failed="1"]')) : failedImages;
      const captureFilter = node => !excludedImages.has(node) && !node.classList?.contains('nav-cutoff-controls');
      await waitNextPaint();
      checkCancelled();

      const width = Math.max(1, Math.ceil(renderEl.scrollWidth || renderEl.clientWidth || 0));
      const height = Math.max(1, Math.ceil(renderEl.scrollHeight || renderEl.clientHeight || 0));
      const backgroundColor = getCaptureBackgroundColor(renderEl);
      const sections = renderEl.matches('#panel-2dmv-stats') && shouldSplitCapture(renderEl)
        ? [...renderEl.querySelectorAll(':scope > .song-3dmv-unit-grid > .song-3dmv-unit-card')]
        : [];
      const renderAttemptBudgets = buildRenderAttemptTimeouts({
        deviceTier,
        heavyMediaCount: countHeavyMediaNodes(renderEl),
        width,
        height,
        pixelRatioPlan: buildCapturePixelRatioPlan(deviceTier)
      });

      return await runCaptureRenderAttempts({
        attemptCount: renderAttemptBudgets.length,
        finishAttempt: canvas => {
          capture.update({
            stage: 'encoding',
            metrics: { dimensions: { width, height, canvasWidth: canvas.width, canvasHeight: canvas.height } }
          });
          showEncoding();
          return encodeCapturePng(canvas, cancelContext.isCancelled);
        },
        prepareAttempt: attemptIndex => {
          checkCancelled();
          const { pixelRatio, timeoutMs } = renderAttemptBudgets[attemptIndex];
          const canvasWidth = Math.max(1, Math.round(width * pixelRatio));
          const canvasHeight = Math.max(1, Math.round(height * pixelRatio));
          const current = attemptIndex + 1;
          capture.startAttempt({
            current, total: renderAttemptBudgets.length, width, height, canvasWidth, canvasHeight, pixelRatio,
            engine: options.useHtmlCanvas ? 'html2canvas' : 'html-to-image'
          });
          showRendering(current);
          return { canvasWidth, canvasHeight, timeoutMs };
        },
        renderAttempt: async ({ canvasWidth, canvasHeight, timeoutMs }) => {
          let attemptFinished = false;
          const renderTask = songCaptureRenderTracker.start(() => options.useHtmlCanvas
            ? renderHtmlCapture(renderEl, {
              backgroundColor,
              width,
              height,
              scale: canvasWidth / width,
              useCORS: true,
              allowTaint: false,
              logging: false,
              ignoreElements: node => !captureFilter(node)
            })
            : renderCaptureSections(renderEl, {
              backgroundColor,
              width,
              height,
              canvasWidth,
              canvasHeight,
              pixelRatio: 1,
              skipFonts: false,
              cacheBust: false,
              skipAutoScale: true,
              imagePlaceholder: CAPTURE_IMAGE_PLACEHOLDER,
              filter: captureFilter,
              onEngineFallback: capture.onEngineFallback
            }, sections, renderCaptureToCanvas, () => attemptFinished || cancelContext.isCancelled(), capture.onSectionProgress));
          try {
            return await withRenderTimeout(renderTask, timeoutMs, cancelContext.cancelPromise);
          } finally {
            attemptFinished = true;
          }
        },
        handleAttemptError: async (error) => {
          capture.attemptFailed(error);
          if (!isCaptureRenderTimeoutError(error)) return;
          const outcome = await waitForRenderTimeoutOutcome({
            isCancelled: cancelContext.isCancelled,
            waitForSettle: songCaptureRenderTracker.wait,
            maxWaitMs: RENDER_TASK_SETTLE_GRACE_MS
          });
          if (outcome === 'cancelled') throw new Error('export-cancelled');
          if (outcome === 'timed-out') throw error;
        }
      });
    } finally {
      restoreFrozenCssVars();
      restoreHiddenLiveControls();
      if (cloneEl?.parentElement?.classList.contains('song-export-clone-host')) cloneEl.parentElement.remove();
      else cloneEl?.remove();
    }
  };

  return { exportElementPng };
}
