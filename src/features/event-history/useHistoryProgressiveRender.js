import { getInitialHeavyRowBudget, selectInitialHeavyEventKeys, resolveInitialHistoryTargetId } from './historyRenderSchedule.js';
import { ref, reactive, computed, nextTick, watch } from 'vue';
import { isViewportAtMost, UI_BREAKPOINTS } from '../../ui/breakpoints.js';
import { getHistoryRowsInBounds } from './historyVisibleRows.js';

/** Progressive Render owns its per-instance state and behavior.
 * Named peer ports are explicit, lazy references to preserve cross-feature initialization.
 * Dependencies: Rows, Formatting, Navigation, Tooltips, Viewport, CaptureRange, Lifecycle.
 */
export function useHistoryProgressiveRender(ports) {
const PROGRESSIVE_RENDER_VIEWPORT_BUFFER_PX = 900;
const COMPACT_RENDER_IDLE_MS = 800;

const EVENT_FULL_RENDER_STORAGE_KEY = 'pjsk_event_history_full_render_v1';

const EVENT_FULL_RENDER_QUERY_PARAM = 'eventFullRender';

// Track membership by row key so adding a batch does not invalidate the
// render effect of every existing row.
const progressiveEventRenderKeys = reactive(new Set());
const exportEventRenderKeys = reactive(new Map());

const isFullEventRenderMode = ref(false);

let progressiveVisibleRaf = 0;
let compactRenderTimer = 0;

const readFullEventRenderPreference = () => {
  if (typeof window === 'undefined') return false;
  try {
    const queryValue = new URLSearchParams(window.location.search).get(EVENT_FULL_RENDER_QUERY_PARAM);
    if (queryValue !== null) {
      return ['1', 'true', 'yes', 'on', 'full'].includes(String(queryValue).trim().toLowerCase());
    }
    return String(localStorage.getItem(EVENT_FULL_RENDER_STORAGE_KEY) || '').trim() === '1';
  } catch (_) {
    return false;
  }
};

const persistFullEventRenderPreference = (enabled) => {
  if (typeof window === 'undefined') return;
  try {
    if (enabled) {
      localStorage.setItem(EVENT_FULL_RENDER_STORAGE_KEY, '1');
    } else {
      localStorage.removeItem(EVENT_FULL_RENDER_STORAGE_KEY);
    }
  } catch (_) {}
};

const setFullEventRenderMode = (enabled, options = {}) => {
  const next = !!enabled;
  isFullEventRenderMode.value = next;
  if (options.persist !== false) {
    persistFullEventRenderPreference(next);
  }
  resetProgressiveEventRender();
  return isFullEventRenderMode.value;
};

const isProgressiveTouchLayout = () => {
  if (typeof window === 'undefined') return false;
  return isViewportAtMost(window.innerWidth, UI_BREAKPOINTS.tabletMax)
    || window.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches;
};

// Keep the low-DOM placeholders used on touch and narrow screens. On desktop,
// keep row geometry and controls mounted while deferring card decorations.
const keepEventRowStructure = ref(!isProgressiveTouchLayout());

const getProgressiveInitialRowCount = () => getInitialHeavyRowBudget(
  typeof window === 'undefined' ? 900 : window.innerHeight
);

const getProgressiveJumpPrewarmCounts = () => {
  if (typeof window === 'undefined') return { before: 48, after: 12 };
  return isProgressiveTouchLayout()
    ? { before: 56, after: 12 }
    : { before: 72, after: 18 };
};

const progressiveEventRows = computed(() => ports.rows.displayRows.value.filter((row) => row.kind === 'event'));
const getProgressiveEventRows = () => progressiveEventRows.value;

const forcedHeavyEventKeys = computed(() => {
  const keys = new Set();
  const pushEventId = (value) => {
    const idKey = ports.formatting.normalizeEventId(value);
    if (idKey) keys.add(`event-${idKey}`);
  };

  pushEventId(ports.navigation.currentActiveId.value);
  pushEventId(ports.navigation.pendingJumpEventId.value);

  const raisedKey = String(ports.tooltips.tooltipRaisedEventKey.value || '').trim();
  if (raisedKey.startsWith('event-')) keys.add(raisedKey);

  return keys;
});

const getForceHeavyEventKeys = () => new Set(forcedHeavyEventKeys.value);

const setProgressiveEventRenderKeys = (nextKeys) => {
  for (const key of progressiveEventRenderKeys) {
    if (!nextKeys.has(key)) progressiveEventRenderKeys.delete(key);
  }
  addProgressiveEventRenderKeys(nextKeys);
};

const addProgressiveEventRenderKeys = (keys) => {
  if (!keys || keys.size === 0) return false;
  let changed = false;
  keys.forEach((key) => {
    if (!key || progressiveEventRenderKeys.has(key)) return;
    progressiveEventRenderKeys.add(key);
    changed = true;
  });
  return changed;
};

const forceRenderEventRow = (eventId) => {
  const idKey = ports.formatting.normalizeEventId(eventId);
  if (!idKey) return false;
  return addProgressiveEventRenderKeys(new Set([`event-${idKey}`]));
};

const retainEventRowsForExport = (keys) => {
  for (const key of keys) exportEventRenderKeys.set(key, (exportEventRenderKeys.get(key) || 0) + 1);
  return () => {
    for (const key of keys) {
      const count = exportEventRenderKeys.get(key);
      if (count > 1) exportEventRenderKeys.set(key, count - 1);
      else exportEventRenderKeys.delete(key);
    }
  };
};

const forceRenderEventNeighborhood = (eventId, options = {}) => {
  const idKey = ports.formatting.normalizeEventId(eventId);
  if (!idKey) return false;
  const rows = getProgressiveEventRows();
  const targetIndex = rows.findIndex((row) => ports.formatting.normalizeEventId(row.event?.id) === idKey);
  if (targetIndex < 0) {
    return forceRenderEventRow(idKey);
  }

  const fallback = getProgressiveJumpPrewarmCounts();
  const before = Number.isFinite(options.before) ? Math.max(0, options.before) : fallback.before;
  const after = Number.isFinite(options.after) ? Math.max(0, options.after) : fallback.after;
  const start = Math.max(0, targetIndex - before);
  const end = Math.min(rows.length, targetIndex + after + 1);
  return addProgressiveEventRenderKeys(new Set(rows.slice(start, end).map((row) => row.key)));
};

const cancelProgressiveEventRender = () => {
  if (progressiveVisibleRaf) {
    cancelAnimationFrame(progressiveVisibleRaf);
    progressiveVisibleRaf = 0;
  }
  clearTimeout(compactRenderTimer);
  compactRenderTimer = 0;
};

const pauseCompactViewportRender = () => {
  if (isFullEventRenderMode.value || keepEventRowStructure.value) return;
  clearTimeout(compactRenderTimer);
  compactRenderTimer = window.setTimeout(() => {
    compactRenderTimer = 0;
    scheduleVisibleEventRowsHeavy();
  }, COMPACT_RENDER_IDLE_MS);
};

const markVisibleEventRowsHeavy = () => {
  if (isFullEventRenderMode.value || compactRenderTimer || !ports.lifecycle.isHistoryPageActive) return;
  const container = ports.navigation.historyContainer.value;
  if (!container) return;

  const containerRect = container.getBoundingClientRect();
  if (!containerRect.height) return;
  const top = containerRect.top - PROGRESSIVE_RENDER_VIEWPORT_BUFFER_PX;
  const bottom = containerRect.bottom + PROGRESSIVE_RENDER_VIEWPORT_BUFFER_PX;
  const keys = new Set();
  getHistoryRowsInBounds(ports.navigation.listRef.value, top, bottom).forEach(({ element: node }) => {
    if (!node.classList.contains('event-item')) return;
    const idKey = ports.captureRange.parseEventIdFromDomId(node.id);
    if (idKey) keys.add(`event-${idKey}`);
  });

  if (keepEventRowStructure.value) {
    // Mount decorations inside fixed-size boxes without correcting scroll position.
    addProgressiveEventRenderKeys(keys);
    return;
  }
  const anchor = ports.viewport.getViewportAnchor();
  if (anchor && !ports.navigation.viewportFocus.isPreserving()) ports.viewport.viewportAnchor.value = anchor;
  if (!addProgressiveEventRenderKeys(keys)) return;
  const restoreToken = ports.viewport.viewportStabilizationToken;
  const activationToken = ports.viewport.activationRestoreToken;
  nextTick(() => {
    if (!ports.lifecycle.isHistoryPageActive || restoreToken !== ports.viewport.viewportStabilizationToken
      || activationToken !== ports.viewport.activationRestoreToken || ports.navigation.historyNavigator.isNavigating()) return;
    ports.navigation.viewportFocus.refresh();
    if (anchor && !ports.navigation.viewportFocus.isPreserving()) ports.viewport.restoreViewportAnchor(anchor);
  });
};

const scheduleVisibleEventRowsHeavy = () => {
  if (progressiveVisibleRaf) return;
  progressiveVisibleRaf = requestAnimationFrame(() => {
    progressiveVisibleRaf = 0;
    markVisibleEventRowsHeavy();
  });
};

const updateEventRowStructure = () => {
  const keep = !isProgressiveTouchLayout();
  if (keep !== keepEventRowStructure.value) {
    cancelProgressiveEventRender();
    keepEventRowStructure.value = keep;
  }
  scheduleVisibleEventRowsHeavy();
};

const resetProgressiveEventRender = () => {
  cancelProgressiveEventRender();
  if (isFullEventRenderMode.value) return;
  const rows = getProgressiveEventRows();
  const rowKeys = new Set(rows.map((row) => row.key));
  const next = getForceHeavyEventKeys();
  progressiveEventRenderKeys.forEach((key) => {
    if (rowKeys.has(key)) next.add(key);
  });
  const initialKeys = selectInitialHeavyEventKeys(rows, {
    count: getProgressiveInitialRowCount(),
    targetId: resolveInitialHistoryTargetId(ports.navigation.pendingJumpEventId.value, ports.props.jumpEventId)
  });
  initialKeys.forEach((key) => next.add(key));
  setProgressiveEventRenderKeys(next);
  nextTick(scheduleVisibleEventRowsHeavy);
};

const shouldRenderEventHeavy = (row) => {
  if (!row || row.kind !== 'event') return true;
  if (isFullEventRenderMode.value) return true;
  return progressiveEventRenderKeys.has(row.key) || exportEventRenderKeys.has(row.key) || forcedHeavyEventKeys.value.has(row.key);
};

const getDisplayRowsStructureSignature = (rows) => (
  (Array.isArray(rows) ? rows : [])
    .map((row) => `${row?.kind || ''}:${row?.key || ''}`)
    .join('|')
);

let lastDisplayRowsStructureSignature = '';

function initializeFullRenderPreference() {
isFullEventRenderMode.value = readFullEventRenderPreference();
}

function watchDisplayRows() {
watch(ports.rows.displayRows, (rows) => {
  const nextSignature = getDisplayRowsStructureSignature(rows);
  if (nextSignature === lastDisplayRowsStructureSignature) {
    return;
  }
  lastDisplayRowsStructureSignature = nextSignature;
  resetProgressiveEventRender();
}, { immediate: true, flush: 'post' });
}
return {
  isFullEventRenderMode,
  setFullEventRenderMode,
  shouldRenderEventHeavy,
  keepEventRowStructure,
  updateEventRowStructure,
  pauseCompactViewportRender,
  forceRenderEventRow,
  forceRenderEventNeighborhood,
  retainEventRowsForExport,
  get progressiveVisibleRaf() { return progressiveVisibleRaf; },
  getProgressiveEventRows,
  scheduleVisibleEventRowsHeavy,
  cancelProgressiveEventRender,
  initializeFullRenderPreference,
  watchDisplayRows,
};
}
