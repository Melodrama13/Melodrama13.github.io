import { onMounted, nextTick, onDeactivated, onActivated, onBeforeUnmount } from 'vue';
import { registerTransientOverlayDismissal } from '../../ui/transientOverlays.js';

export function buildHistoryPreviewUrl({ baseUrl = '/', isDevelopment = false, version = '' } = {}) {
  const url = `${baseUrl}data/pjsk_preview.json`;
  if (isDevelopment) return `${url}?dev=${Date.now()}`;
  return version ? `${url}?v=${encodeURIComponent(version)}` : url;
}

/** Lifecycle owns its per-instance state and behavior.
 * Named peer ports are explicit, lazy references to preserve cross-feature initialization.
 * Dependencies: emit, ProgressiveRender, Clock, Rows, PreviewLayout, Tooltips, FilterLayout, Viewport, Navigation, PredictionEditor.
 */
export function useHistoryLifecycle(ports) {
let isHistoryPageActive = true;
let unregisterTransientDismissal;
let listenersAttached = false;
let disposed = false;

const loadPreview = async () => {
  const isDevelopment = import.meta.env?.DEV;
  const url = buildHistoryPreviewUrl({
    baseUrl: import.meta.env?.BASE_URL,
    isDevelopment,
    version: typeof __PUBLIC_DATA_VERSION__ === 'undefined' ? '' : __PUBLIC_DATA_VERSION__
  });
  let rows;
  try {
    const response = await fetch(url, isDevelopment ? { cache: 'no-store' } : undefined);
    if (response.ok) rows = await response.json();
  } catch {
    // The optional livestream preview must never block the history list.
  }
  if (!disposed) ports.rows.previewDataRows.value = Array.isArray(rows) ? rows : [];
};

const handleWindowResize = () => {
  if (ports.isStandalonePrecedent?.value) return;
  ports.filterLayout.handleWindowResize();
  ports.progressiveRender.updateEventRowStructure();
};
const dismissHistoryOverlays = () => {
  ports.tooltips.closeInlineTooltips();
  if (!ports.isStandalonePrecedent?.value) ports.precedents.close(false);
  ports.filtering.showFilter.value = false;
};
const handleHistoryOverlayKeydown = event => {
  if (event.key !== 'Escape' || event.defaultPrevented || !isHistoryPageActive) return;
  if (ports.tooltips.hasAnyInlineTooltipOpen()) ports.tooltips.closeInlineTooltips();
  else if (!ports.isStandalonePrecedent?.value && ports.precedents.isOpen.value) ports.precedents.close();
  else if (ports.filtering.showFilter.value) ports.filtering.showFilter.value = false;
  else return;
  event.preventDefault(); event.stopPropagation();
};

function attachActiveListeners() {
  if (listenersAttached) return;
  listenersAttached = true;
  document.addEventListener('keydown', handleHistoryOverlayKeydown);
  document.addEventListener('keydown', ports.navigation.handleHistoryKeydown);
  document.addEventListener('pointerdown', ports.tooltips.handleTooltipGlobalPointerDown, true);
  window.addEventListener('resize', handleWindowResize);
}

function detachActiveListeners() {
  if (!listenersAttached) return;
  listenersAttached = false;
  document.removeEventListener('keydown', handleHistoryOverlayKeydown);
  document.removeEventListener('keydown', ports.navigation.handleHistoryKeydown);
  document.removeEventListener('pointerdown', ports.tooltips.handleTooltipGlobalPointerDown, true);
  window.removeEventListener('resize', handleWindowResize);
}

function stopActiveWork() {
  isHistoryPageActive = false;
  detachActiveListeners();
  ports.previewLayout.stopAllPreviewInteractions();
  ports.editorLoading.cancelEditorPreload();
  dismissHistoryOverlays();
  ports.predictionEditor.cancelPendingEditorOpen();
  ports.predictionEditor.resolvePredictSwitchDialog('cancel', { restoreFocus: false });
  ports.viewport.cancelActivationRestore();
  ports.navigation.cancelScrollCorrections();
  ports.progressiveRender.cancelProgressiveEventRender();
  if (ports.filterLayout.resizeRafId) {
    cancelAnimationFrame(ports.filterLayout.resizeRafId);
    ports.filterLayout.resizeRafId = 0;
  }
}

// A pending jump owns the viewport even if its destination is not ready yet.
function consumeQueuedJump() {
  ports.navigation.queueJumpFromProps();
  const pending = !!ports.navigation.pendingJumpEventId.value;
  return ports.navigation.consumePendingJump('auto') || pending;
}

function registerMounted() {
  onMounted(() => {
    const standalone = Boolean(ports.isStandalonePrecedent?.value);
    if (!standalone) ports.editorLoading.scheduleEditorPreload();
    unregisterTransientDismissal = registerTransientOverlayDismissal(dismissHistoryOverlays);
    attachActiveListeners();
    if (typeof window !== 'undefined' && !standalone) {
      window.pjskSetEventHistoryFullRender = (enabled = true) => ports.progressiveRender.setFullEventRenderMode(enabled);
      window.pjskIsEventHistoryFullRender = () => ports.progressiveRender.isFullEventRenderMode.value;
    }
    ports.clock.refreshSpoilerClock();
    ports.clock.spoilerClockTimer = window.setInterval(ports.clock.refreshSpoilerClock, ports.clock.SPOILER_CLOCK_INTERVAL_MS);
    if (standalone) return;
    void loadPreview();
    ports.filterLayout.updateCompactFilterState();
    ports.previewLayout.updatePreviewConfigOffset();
    if (ports.viewport.isReloadNavigation()) {
      ports.viewport.historyScrollTop.value = 0;
      try {
        sessionStorage.setItem(ports.viewport.HISTORY_SCROLL_KEY, '0');
      } catch (_) {}
    }

    nextTick(() => {
      if (!isHistoryPageActive) return;
      if (!consumeQueuedJump()) {
        ports.viewport.restoreHistoryScroll();
        ports.viewport.saveHistoryScroll();
      }
      ports.viewport.updateViewportAnchor();
    });
  });
}

function registerDeactivated() {
  onDeactivated(() => {
    stopActiveWork();
    ports.navigation.pendingJumpEventId.value = '';
    ports.navigation.pendingJumpSeq.value = 0;
  });
}

function registerActivated() {
  onActivated(() => {
    isHistoryPageActive = true;
    attachActiveListeners();
    if (ports.isStandalonePrecedent?.value) return;
    ports.progressiveRender.updateEventRowStructure();
    ports.editorLoading.scheduleEditorPreload();
    ports.tooltips.closeInlineTooltips();
    ports.navigation.queueJumpFromProps();
    if (ports.navigation.pendingJumpEventId.value || ports.navigation.hasUnhandledJumpFromProps()) {
      ports.viewport.cancelActivationRestore();
      if (!ports.navigation.consumePendingJump('auto')) {
        nextTick(() => {
          requestAnimationFrame(() => {
            if (!isHistoryPageActive) return;
            consumeQueuedJump();
            ports.previewLayout.updatePreviewConfigOffset();
          });
        });
      }
    }
    nextTick(() => {
      if (!isHistoryPageActive) return;
      if (!consumeQueuedJump()) ports.viewport.restoreHistoryPositionAfterActivation();
      ports.previewLayout.updatePreviewConfigOffset();
    });
  });
}

function registerBeforeUnmount() {
  onBeforeUnmount(() => {
    disposed = true;
    stopActiveWork();
    unregisterTransientDismissal?.();
    if (typeof window !== 'undefined') {
      if (window.pjskSetEventHistoryFullRender) delete window.pjskSetEventHistoryFullRender;
      if (window.pjskIsEventHistoryFullRender) delete window.pjskIsEventHistoryFullRender;
    }
    if (ports.clock.spoilerClockTimer) {
      clearInterval(ports.clock.spoilerClockTimer);
      ports.clock.spoilerClockTimer = 0;
    }
    ports.emit('sync-preview-event-id', null);
  });
}
return {
  get isHistoryPageActive() { return isHistoryPageActive; },
  set isHistoryPageActive(value) { isHistoryPageActive = value; },
  registerMounted,
  registerDeactivated,
  registerActivated,
  registerBeforeUnmount,
};
}
