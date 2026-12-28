import { computed, nextTick } from 'vue';
import { waitForCaptureAssetsReady } from '../../services/capture/captureAssetReadiness.js';
import { renderCaptureToCanvas } from '../../services/capture/captureEngineLoader.js';
import { encodeCapturePng, downloadCapturePng } from '../../services/capture/capturePng.js';
import { runCaptureRenderAttempts } from '../../services/capture/captureRenderAttempts.js';
import { isWebKitCapture, renderCaptureSections } from '../../services/capture/captureSections.js';
import { getSiteMediaRecovery } from '../../utils/mediaImageRecovery.js';
import { collectVisibleCaptureImages, createPrecedentCaptureClone, precedentPngName } from './historyPrecedentCaptureClone.js';
import { loadWorldLinkChapters } from './worldLinkChapters.js';

async function renderPng(clone, recordCount, { capturePolicy, captureAssets }, { capture, isCancelled, cancelPromise }) {
  const { shell, width, backgroundColor } = clone;
  const imageCount = shell.querySelectorAll('img').length;
  await Promise.race([waitForCaptureAssetsReady(shell, { maxImages: imageCount }), cancelPromise]);
  if (isCancelled()) throw new Error('export-cancelled');
  await captureAssets.preloadHistoryImageUrlsForCapture(shell, { maxImages: imageCount, isCancelled, cancelPromise });
  await captureAssets.waitHistoryNextPaint();
  const height = Math.ceil(shell.getBoundingClientRect().height);
  const split = isWebKitCapture(shell) || (recordCount ? recordCount >= 6 || height > 3200 : height > 3600);
  const sections = split ? clone.sections : [];
  const deviceTier = capturePolicy.getHistoryCaptureDeviceTier();
  const scales = [2, 1.5, 1].filter(scale => height * scale <= 16384);
  if (!scales.length) scales.push(16384 / height);

  return runCaptureRenderAttempts({
    attemptCount: scales.length,
    prepareAttempt(index) {
      if (isCancelled()) throw new Error('export-cancelled');
      const scale = scales[index];
      const canvasWidth = Math.round(width * scale), canvasHeight = Math.round(height * scale);
      capture.startAttempt({ current: index + 1, total: scales.length, width, height, canvasWidth, canvasHeight,
        pixelRatio: scale, engine: 'html-to-image' });
      const timeoutMs = Math.min(56000, Math.max(12000, imageCount * 40 + sections.length * 600,
        capturePolicy.computeHistoryCaptureTimeoutMs({ deviceTier, width, height, scale })));
      return { canvasWidth, canvasHeight, timeoutMs };
    },
    async renderAttempt({ canvasWidth, canvasHeight, timeoutMs }) {
      let abandoned = false;
      const stopped = () => abandoned || isCancelled();
      const pending = renderCaptureSections(shell, {
        backgroundColor, width, height, canvasWidth, canvasHeight, pixelRatio: 1, skipAutoScale: true,
        imagePlaceholder: captureAssets.HISTORY_CAPTURE_IMAGE_PLACEHOLDER,
        onEngineFallback: progress => { if (!stopped()) capture.onEngineFallback(progress); }
      }, sections, renderCaptureToCanvas, stopped, capture.onSectionProgress);
      try {
        return await capturePolicy.withCaptureTimeout(pending, timeoutMs, cancelPromise);
      } finally {
        // A late section must release its canvas without updating the next attempt.
        abandoned = true;
      }
    },
    finishAttempt(canvas) {
      capture.update({ stage: 'encoding', metrics: { dimensions: { width, height, canvasWidth: canvas.width, canvasHeight: canvas.height } } });
      return encodeCapturePng(canvas, isCancelled);
    },
    handleAttemptError: capture.attemptFailed
  });
}

export function useHistoryPrecedentCapture(panelElement, props) {
  const { precedents, captureModal, captureAssets } = props;
  const { selectedEventDetails, mode, milestoneCategories, milestoneFilter, filteredRecords, setCaptureExpandAll } = precedents;
  const categoryLabel = computed(() => milestoneCategories.value.find(item => item.value === milestoneFilter.value)?.label || '全部');

  const exportPng = () => {
    const event = selectedEventDetails.value?.event;
    const details = mode.value === 'details';
    const count = details ? 0 : filteredRecords.value.length;
    if (!event || (!details && !count)) return;
    const entry = details ? '活动详情' : '本期纪录';
    const filter = milestoneFilter.value;
    const category = details ? '' : categoryLabel.value;
    return captureModal.runTask({
      entry, target: `活动 ${event.id} · ${entry}${details ? '' : ' · ' + category + ' · ' + count + ' 项'}`,
      async run(task) {
        const { capture, isCancelled, cancelPromise } = task;
        let clone;
        try {
          if (!details) setCaptureExpandAll(true);
          else if (/world\s*link|^wl(?:终章)?$/i.test(String(event.event_type || ''))) {
            await Promise.race([loadWorldLinkChapters().catch(() => undefined), cancelPromise]);
          }
          await nextTick();
          await captureAssets.waitHistoryNextPaint();
          if (isCancelled()) return { cancelled: true };
          const panel = panelElement.value;
          const source = panel?.querySelector(details ? '.history-event-details' : '.precedent-results');
          if (!source) throw new Error('活动面板尚未准备完成。');
          const visibleImages = collectVisibleCaptureImages(source);
          const images = await getSiteMediaRecovery().prepareForCapture(visibleImages, { isCancelled, cancelPromise }, {
            allowPartialFailure: true, onProgress: capture.onImageProgress
          });
          if (isCancelled()) return { cancelled: true };
          capture.onImageProgress(images);
          // The shared media queue only tracks card and song files. Allow native chibi fallback to settle too.
          const visible = new Set(visibleImages);
          await Promise.race([waitForCaptureAssetsReady(source, {
            filterImage: image => visible.has(image) && image.loading !== 'lazy'
          }), cancelPromise]);
          await nextTick();
          if (isCancelled()) return { cancelled: true };
          capture.update({ stage: 'layout' });
          clone = createPrecedentCaptureClone(panel, source, images.failedImages);
          const blob = await renderPng(clone, count, props, task);
          if (isCancelled()) return { cancelled: true };
          downloadCapturePng(blob, precedentPngName(event, details ? 'details' : 'event', filter, category));
          return { ok: true, message: entry + '导出成功。', details: capture.finish({ fileSizeBytes: blob.size }) };
        } finally {
          clone?.host.remove();
          // Source components own the recovered blob URLs until the last frame is encoded.
          if (!details) setCaptureExpandAll(false);
        }
      }
    });
  };
  return { categoryLabel, exportPng };
}
