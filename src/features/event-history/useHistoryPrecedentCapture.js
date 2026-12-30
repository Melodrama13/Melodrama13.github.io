import { computed, nextTick } from 'vue';
import { waitForCaptureAssetsReady } from '../../services/capture/captureAssetReadiness.js';
import { renderCaptureToCanvas } from '../../services/capture/captureEngineLoader.js';
import { encodeCapturePng, downloadCapturePng } from '../../services/capture/capturePng.js';
import { runCaptureRenderAttempts } from '../../services/capture/captureRenderAttempts.js';
import { isWebKitCapture, renderCaptureSections } from '../../services/capture/captureSections.js';
import { getSiteMediaRecovery } from '../../utils/mediaImageRecovery.js';
import { applyCaptureScaleLimit } from '../../services/singlePanelMode.js';
import { collectVisibleCaptureImages, createPrecedentCaptureClone, precedentPngName } from './historyPrecedentCaptureClone.js';
import { loadWorldLinkChapters } from './worldLinkChapters.js';
import { normalizeMilestoneRules } from './milestoneRules.js';
import { buildSearchExportSummary, planSearchExportPages, precedentSearchPngName, resolveSearchPageSize } from './precedentSearchExportSummary.js';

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
  const scales = applyCaptureScaleLimit([2, 1.5, 1]).filter(scale => height * scale <= 16384);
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

// Pagination unmounts keyed records, including lazy evidence. Remember only the open disclosures.
function saveSearchView(panel) {
  const scroll = panel.querySelector('.precedent-scroll');
  const top = scroll.scrollTop;
  const selector = '.precedent-results details';
  const key = node => [node.closest('[data-precedent-section]')?.dataset.precedentSection,
    node.closest('[data-record-key]')?.dataset.recordKey, node.classList[0]].join('/');
  const open = new Set([...panel.querySelectorAll(selector + '[open]')].map(key));
  return async (restoreScroll = false) => {
    await nextTick();
    for (const node of panel.querySelectorAll(selector)) {
      if (!node.open && open.has(key(node))) {
        node.open = true;
        // Native toggle is queued. Mount lazy children before measuring or preloading.
        node.dispatchEvent(new Event('toggle'));
      }
    }
    await nextTick();
    if (restoreScroll) scroll.scrollTop = top;
  };
}

export function useHistoryPrecedentCapture(panelElement, props) {
  const { precedents, captureModal, captureAssets } = props;
  const { selectedEventDetails, mode, milestoneCategories, milestoneFilter, filteredRecords, setCaptureExpandAll } = precedents;
  const categoryLabel = computed(() => milestoneCategories.value.find(item => item.value === milestoneFilter.value)?.label || '全部');

  async function capturePage(task, count, { details = false, autoExpandSelector = '', totals } = {}) {
    const { capture, isCancelled, cancelPromise } = task;
    await nextTick();
    await captureAssets.waitHistoryNextPaint();
    if (isCancelled()) return;
    const panel = panelElement.value;
    const source = panel?.querySelector(details ? '.history-event-details' : '.precedent-results');
    if (!source) throw new Error('活动面板尚未准备完成。');
    const visibleImages = collectVisibleCaptureImages(source, { autoExpandSelector });
    const aggregate = images => ({
      total: totals.total + (images.total || 0), ready: totals.ready + (images.ready || 0),
      failed: totals.failed + (images.failed || 0), failedSources: [...totals.failedSources, ...(images.failedSources || [])]
    });
    const onProgress = totals ? images => capture.onImageProgress(aggregate(images)) : capture.onImageProgress;
    const images = await getSiteMediaRecovery().prepareForCapture(visibleImages, { isCancelled, cancelPromise }, {
      allowPartialFailure: true, onProgress
    });
    if (isCancelled()) return;
    onProgress(images);
    if (totals) Object.assign(totals, aggregate(images));
    // The shared media queue only tracks card and song files. Allow native chibi fallback to settle too.
    const visible = new Set(visibleImages);
    await Promise.race([waitForCaptureAssetsReady(source, {
      filterImage: image => visible.has(image) && image.loading !== 'lazy'
    }), cancelPromise]);
    await nextTick();
    if (isCancelled()) return;
    capture.update({ stage: 'layout' });
    const clone = createPrecedentCaptureClone(panel, source, images.failedImages, { autoExpandSelector });
    try {
      return await renderPng(clone, count, props, task);
    } finally {
      clone.host.remove();
    }
  }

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
        try {
          if (!details) setCaptureExpandAll(true);
          else if (/world\s*link|^wl(?:终章)?$/i.test(String(event.event_type || ''))) {
            await Promise.race([loadWorldLinkChapters().catch(() => undefined), cancelPromise]);
          }
          const blob = await capturePage(task, count, { details });
          if (isCancelled()) return { cancelled: true };
          downloadCapturePng(blob, precedentPngName(event, details ? 'details' : 'event', filter, category));
          return { ok: true, message: entry + '导出成功。', details: capture.finish({ fileSizeBytes: blob.size }) };
        } finally {
          // Source components own the recovered blob URLs until the last frame is encoded.
          if (!details) setCaptureExpandAll(false);
        }
      }
    });
  };
  function exportSearchPng({ scope = 'all' } = {}) {
    const { hasSearched, appliedQuery, appliedMilestoneRules, result, visibleCount, catalog, setCaptureSlice } = precedents;
    const total = filteredRecords.value.length;
    const hasProgress = Boolean(result.value.progress);
    if (!hasSearched.value || (!total && !hasProgress)) return;
    const query = JSON.parse(JSON.stringify(appliedQuery.value));
    const rules = normalizeMilestoneRules(appliedMilestoneRules.value);
    const pages = planSearchExportPages(total, {
      scope, visibleCount: Math.min(visibleCount.value, total), pageSize: resolveSearchPageSize(panelElement.value?.offsetWidth),
      hasProgress, hasCompletion: Boolean(result.value.completion?.records.length)
    });
    const summary = buildSearchExportSummary(query, rules, { resultThreshold: result.value.threshold, catalog: catalog.value });
    const exportNow = new Date();
    return captureModal.runTask({
      entry: '查先例', target: `${summary.familyLabel} · ${summary.projectLabel} · ${pages.at(-1).end} 项`,
      async run(task) {
        const { capture, isCancelled } = task;
        const restore = saveSearchView(panelElement.value);
        const totals = { total: 0, ready: 0, failed: 0, failedSources: [] };
        let downloaded = 0, totalBytes = 0;
        try {
          for (const page of pages) {
            if (isCancelled()) return { cancelled: true };
            capture.update({ stage: 'preparing', metrics: {
              page: pages.length > 1 ? { current: page.page, total: page.totalPages } : null,
              attempt: null, section: null, dimensions: null, pixelRatio: null
            } });
            setCaptureSlice({ mode: 'search', ...page, total, scope, summary });
            await restore();
            const blob = await capturePage(task, page.end - page.start, { autoExpandSelector: '.precedent-missing', totals });
            if (isCancelled()) return { cancelled: true };
            downloadCapturePng(blob, precedentSearchPngName(summary, page, exportNow));
            downloaded++;
            totalBytes += blob.size;
            capture.update({ metrics: { fileSizeBytes: totalBytes } });
            if (downloaded < pages.length) await captureAssets.waitHistoryNextPaint();
          }
          capture.onImageProgress(totals);
          const message = pages.length > 1 ? `已导出 ${downloaded} 张查先例 PNG。` : '查先例导出成功。';
          return { ok: true, message, details: capture.finish({ fileSizeBytes: totalBytes }) };
        } catch (error) {
          if (isCancelled()) return { cancelled: true };
          if (downloaded) capture.update({ warnings: [`已下载 ${downloaded} / ${pages.length} 张 PNG。`] });
          throw error;
        } finally {
          setCaptureSlice(null);
          await restore(true);
        }
      }
    });
  }
  return { categoryLabel, exportPng, exportSearchPng };
}
