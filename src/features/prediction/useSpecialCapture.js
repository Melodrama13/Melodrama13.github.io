import { computed, nextTick, ref } from "vue";
import { renderHtmlCapture as html2canvas } from '../../services/capture/captureEngineLoader.js';
import { renderCapturePng, downloadCapturePng } from '../../services/capture/capturePng.js';
import { waitForCaptureImageReady } from '../../services/capture/captureAssetReadiness.js';
import { createCaptureDiagnostics } from '../../services/capture/captureDiagnostics.js';
import { createCaptureCancelContext, isCaptureCancelledError } from '../../services/capture/captureTaskControl.js';
import { ALL_PAGE_CONFIG_KEY } from './specialPredictionTextDefaults.js';

/** Owns special prediction capture with explicit instance dependencies. */
export function useSpecialCapture(ports = {}) {
const isExporting = ref(false);

const exportStatus = ref('');
const exportState = ref('idle');
const exportDetails = ref(null);

let exportStatusTimer = null;
let activeCapture = null;

const hasRenderableRows = computed(() => (
  ports.sourceSelection.isMultiCaseMode.value ? ports.caseRows.monthlyMultiPages.value.length > 0 : ports.caseRows.renderedRows.value.length > 0
));

const sanitizeFileName = (value) => {
  const cleaned = String(value || '').trim().replace(/[\\/:*?"<>|]/g, '_').replace(/[.\s]+$/g, '');
  return cleaned || 'pjsk-predict';
};

const buildSpecialExportFileName = (sourceName, page, stamp) => [
  sanitizeFileName(sourceName),
  page ? sanitizeFileName(page.label) : '',
  stamp
].filter(Boolean).join('-') + '.png';

const captureSpecialCanvas = (target, capture = createCaptureDiagnostics(), isCancelled = () => false, failedImages = new Set()) => {
  const exportWidth = Math.ceil(target.scrollWidth || target.getBoundingClientRect().width);
  const exportHeight = Math.ceil(target.scrollHeight || target.getBoundingClientRect().height);
  const failedIndices = new Set(Array.from(target.querySelectorAll('img'))
    .map((image, index) => failedImages.has(image) ? index : -1)
    .filter(index => index >= 0));
  return renderCapturePng(scale => html2canvas(target, {
    backgroundColor: '#ffffff',
    scale,
    useCORS: true,
    logging: false,
    imageTimeout: 12000,
    width: exportWidth,
    height: exportHeight,
    windowWidth: Math.max(document.documentElement.clientWidth, exportWidth),
    windowHeight: Math.max(document.documentElement.clientHeight, exportHeight),
    onclone: failedIndices.size ? (_document, clone) => {
      const images = clone.querySelectorAll('img');
      for (const index of failedIndices) {
        const image = images[index];
        if (!image) continue;
        image.style.visibility = 'hidden';
        image.removeAttribute('srcset');
        image.removeAttribute('src');
      }
    } : undefined
  }), isCancelled, {
    onAttemptStart: ({ current, total, pixelRatio }) => capture.startAttempt({
      current, total, pixelRatio, width: exportWidth, height: exportHeight,
      canvasWidth: exportWidth * pixelRatio, canvasHeight: exportHeight * pixelRatio, engine: 'html2canvas'
    }),
    onAttemptEncoding: canvas => capture.update({
      stage: 'encoding',
      metrics: { dimensions: { width: exportWidth, height: exportHeight, canvasWidth: canvas.width, canvasHeight: canvas.height } }
    }),
    onAttemptError: capture.attemptFailed
  });
};

const resolveMultiExportPages = (
  pages = ports.caseRows.monthlyMultiPages.value,
  pageKey = ports.pageAppearance.selectedPageConfigKey.value
) => (
  pageKey === ALL_PAGE_CONFIG_KEY
    ? pages
    : pages.filter((page) => page.key === pageKey)
);

const clearExportStatus = () => {
  clearTimeout(exportStatusTimer);
  exportStatusTimer = null;
  exportStatus.value = '';
  exportState.value = 'idle';
  exportDetails.value = null;
};

const cancelExportPng = () => {
  activeCapture?.cancel();
  clearExportStatus();
};

const prepareSpecialImages = async (targets, capture, cancelContext) => {
  const images = [...new Set(targets.flatMap(({ target }) => Array.from(target.querySelectorAll('img'))))]
    .filter(image => image.currentSrc || image.getAttribute('src') || image.getAttribute('srcset'));
  const isReady = image => image.complete && image.naturalWidth > 0;
  const pending = images.filter(image => !isReady(image));
  const failed = new Set();
  const failedSources = [];
  const total = images.length;
  let ready = total - pending.length;
  const report = () => capture.onImageProgress({ total, ready, failed: failed.size, failedSources });
  report();
  await Promise.race([
    Promise.all(pending.map(async image => {
      await waitForCaptureImageReady(image, 2600);
      if (cancelContext.isCancelled()) return;
      if (isReady(image)) ready += 1;
      else {
        failed.add(image);
        failedSources.push(image.currentSrc || image.getAttribute('src') || '');
      }
      report();
    })),
    cancelContext.cancelPromise
  ]);
  if (cancelContext.isCancelled()) throw new Error('export-cancelled');
  if (total && !ready) throw Object.assign(new Error('没有图片完成加载。'), { code: 'image-all-failed' });
  return failed;
};

const exportPng = async () => {
  const isMultiPage = ports.sourceSelection.isMultiCaseMode.value;
  const exportTargets = isMultiPage
    ? resolveMultiExportPages()
      .map((page) => ({ page, target: ports.preview.multiCanvasElementMap.get(page.key) }))
      .filter((item) => !!item.target)
    : (ports.preview.canvasRef.value ? [{ page: null, target: ports.preview.canvasRef.value }] : []);
  if (exportTargets.length === 0 || !hasRenderableRows.value || isExporting.value) return;

  clearExportStatus();
  isExporting.value = true;
  const cancelContext = createCaptureCancelContext();
  activeCapture = cancelContext;
  const capture = createCaptureDiagnostics({
    entry: '特殊预测图',
    target: isMultiPage ? '月度预测图' : '单页预测图',
    onUpdate: details => {
      if (cancelContext.isCancelled()) return;
      exportDetails.value = details;
      if (details.stage === 'encoding') exportState.value = 'exporting';
      else if (['failed', 'warning', 'success'].includes(details.stage)) exportState.value = details.stage;
      else exportState.value = details.metrics.attempt?.current > 1 ? 'retrying' : 'capturing';
    }
  });
  capture.update({ metrics: { page: { current: 1, total: exportTargets.length } } });
  const savedPreviewScale = ports.preview.previewScale.value;
  let fileSizeBytes = 0;
  let downloaded = 0;
  try {
    ports.preview.previewScale.value = 1;
    await nextTick();
    const [failedImages] = await Promise.all([
      prepareSpecialImages(exportTargets, capture, cancelContext),
      Promise.race([document.fonts?.ready, cancelContext.cancelPromise])
    ]);
    if (cancelContext.isCancelled()) throw new Error('export-cancelled');
    capture.update({ stage: 'layout' });
    await new Promise((resolve) => requestAnimationFrame(resolve));
    const now = new Date();
    const stamp = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
    const sourceName = sanitizeFileName(isMultiPage
      ? `多分支-${ports.sourceSelection.selectedMultiSources.value.length}源`
      : (ports.sourceSelection.selectedSource.value?.name || 'source'));
    for (let index = 0; index < exportTargets.length; index += 1) {
      if (cancelContext.isCancelled()) throw new Error('export-cancelled');
      const { page, target } = exportTargets[index];
      capture.update({
        stage: 'layout',
        metrics: { page: { current: index + 1, total: exportTargets.length }, attempt: null, dimensions: null, pixelRatio: null }
      });
      exportStatus.value = page ? '正在生成 ' + page.label : '';
      const blob = await captureSpecialCanvas(target, capture, cancelContext.isCancelled, failedImages);
      if (cancelContext.isCancelled()) throw new Error('export-cancelled');
      downloadCapturePng(blob, buildSpecialExportFileName(sourceName, page, stamp));
      downloaded += 1;
      fileSizeBytes += blob.size;
      capture.update({ metrics: { fileSizeBytes } });
      if (index < exportTargets.length - 1) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
      }
    }
    exportStatus.value = isMultiPage ? '已导出 ' + downloaded + ' 张月度 PNG。' : 'PNG 已导出。';
    const details = capture.finish({ fileSizeBytes });
    if (details.stage === 'success') exportStatusTimer = window.setTimeout(clearExportStatus, 10000);
  } catch (error) {
    if (cancelContext.isCancelled() || isCaptureCancelledError(error)) return;
    console.error('[special-predict] export failed', error);
    exportStatus.value = downloaded ? '已下载 ' + downloaded + ' / ' + exportTargets.length + ' 张 PNG。' : '';
    capture.fail(error);
  } finally {
    activeCapture = null;
    ports.preview.previewScale.value = savedPreviewScale;
    ports.preview.updatePreviewScale();
    isExporting.value = false;
  }
};

return { isExporting,
exportStatus,
exportState,
exportDetails,
clearExportStatus,
cancelExportPng,
get exportStatusTimer() { return exportStatusTimer; }, set exportStatusTimer(value) { exportStatusTimer = value; },
hasRenderableRows,
sanitizeFileName,
buildSpecialExportFileName,
captureSpecialCanvas,
resolveMultiExportPages,
exportPng };
}
