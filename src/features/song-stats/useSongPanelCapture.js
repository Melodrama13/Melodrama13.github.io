import { nextTick } from 'vue';
import { waitNextPaint } from './songFormatters.js';
import { isViewportAtMost, UI_BREAKPOINTS } from '../../ui/breakpoints.js';
import { dismissTransientOverlays } from '../../ui/transientOverlays.js';
import { downloadCapturePng } from '../../services/capture/capturePng.js';
import { isCaptureCancelledError } from '../../services/capture/captureTaskControl.js';
import { formatExportTimestamp, sanitizeExportFileName } from './songCaptureFiles.js';

/** Explicit dependencies keep this feature instance isolated. Effects connect after page composition. */
export function useSongPanelCapture({
  preparePanel,
  isExportingPng,
  songExportLifecycle,
  activeSongExportToken,
  snapshotAnotherCardModes,
  snapshotDuoExpandedMap,
  snapshotVsSongCardModes,
  snapshotOcBookExpandedMap,
  startSongCapture,
  expandAnotherCardsForExport,
  expandVsSongCardsForExport,
  expandOcBookUnitsForExport,
  expandAllDuoCardsForExport,
  anotherImageMode,
  isAnvoFillModeActive,
  exportAnvoFillCanvasPng,
  exportElementPng,
  anotherCardModeMap,
  duoCardExpandedMap,
  vsSongCardModeMap,
  ocBookUnitExpandedMap
}) {
const exportSongPanelPng = async (panelId, title) => {
  if (isExportingPng.value) return;
  const exportToken = songExportLifecycle.begin();
  if (exportToken === null) return;
  dismissTransientOverlays();
  activeSongExportToken.value = exportToken;
  isExportingPng.value = true;

  const prevAnotherModes = snapshotAnotherCardModes();
  const prevDuoExpanded = snapshotDuoExpandedMap();
  const prevVsSongModes = snapshotVsSongCardModes();
  const prevOcBookExpanded = snapshotOcBookExpandedMap();

  const session = startSongCapture(exportToken, title || '当前模块', () => exportSongPanelPng(panelId, title));
  try {
    if (!document.getElementById(panelId)) await preparePanel(panelId);
    if (session.cancelContext.isCancelled()) throw new Error('export-cancelled');
    const targetEl = document.getElementById(panelId);
    if (!targetEl) throw new Error('未找到可导出的区域');
    if (panelId === 'panel-another-vocal') {
      expandAnotherCardsForExport();
    } else if (panelId === 'panel-vs-song-stats') {
      expandVsSongCardsForExport();
    } else if (panelId === 'panel-oc-book-stats') {
      expandOcBookUnitsForExport();
    } else if (panelId === 'panel-duo-stats') {
      expandAllDuoCardsForExport();
    }

    await nextTick();
    await waitNextPaint();
    if (session.cancelContext.isCancelled()) throw new Error('export-cancelled');
    const useAnvoFillCanvasMode = panelId === 'panel-another-vocal'
      && !!anotherImageMode.value
      && (
        isViewportAtMost(Number(window?.innerWidth || 0), UI_BREAKPOINTS.tabletMax)
        || isAnvoFillModeActive.value
      );
    const blob = useAnvoFillCanvasMode
      ? await exportAnvoFillCanvasPng(title, session)
      : await exportElementPng(targetEl, session, {
        // Keep both display modes consistent, including WebKit's large overviews.
        useHtmlCanvas: panelId === 'panel-cover-album-stats'
      });
    if (session.cancelContext.isCancelled()) throw new Error('export-cancelled');
    const fileName = sanitizeExportFileName(`${title || '乐曲统计'}_${formatExportTimestamp()}`);
    downloadCapturePng(blob, `${fileName}.png`);
    session.complete(blob.size);
  } catch (error) {
    if (isCaptureCancelledError(error)) {
      session.dismiss();
    } else {
      session.fail(error);
    }
  } finally {
    anotherCardModeMap.value = prevAnotherModes;
    duoCardExpandedMap.value = prevDuoExpanded;
    vsSongCardModeMap.value = prevVsSongModes;
    ocBookUnitExpandedMap.value = prevOcBookExpanded;
    await nextTick();
    songExportLifecycle.finish(exportToken);
    if (activeSongExportToken.value === exportToken) {
      activeSongExportToken.value = null;
    }
    isExportingPng.value = false;
  }
};

return { exportSongPanelPng };
}
