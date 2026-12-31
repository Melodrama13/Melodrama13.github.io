export const CARD_TOP_LEVEL_PANELS = Object.freeze([
  'panel-dist',
  'panel-festival',
  'panel-related',
  'panel-duo',
  'panel-special',
  'panel-lineup',
  'panel-support',
  'panel-attr-summary',
  'panel-year',
  'panel-matrix',
  'panel-vs-matrix',
  'panel-nuigurumi',
]);

export const SONG_TOP_LEVEL_PANELS = Object.freeze([
  'panel-oc-stats',
  'panel-book-round-stats',
  'panel-vs-song-stats',
  'panel-oc-book-stats',
  'panel-another-vocal',
  'panel-duo-stats',
  'panel-3dmv-stats',
  'panel-2dmv-stats',
  'panel-cover-album-stats',
  'panel-april-fool-stats',
  'panel-song-search',
]);

const CARD_TOP_LEVEL_SET = new Set(CARD_TOP_LEVEL_PANELS);
const SONG_TOP_LEVEL_SET = new Set(SONG_TOP_LEVEL_PANELS);

const CARD_SUB_PANEL_PARENTS = new Map([
  ['panel-four', 'panel-dist'],
  ['panel-limited', 'panel-dist'],
  ['panel-pure-score', 'panel-dist'],
  ['panel-reward', 'panel-dist'],
  ['panel-p-score', 'panel-dist'],
  ['panel-score-up', 'panel-dist'],
  ['panel-recovery', 'panel-dist'],
  ['panel-accuracy', 'panel-dist'],
  ['panel-three', 'panel-dist'],
  ['panel-two', 'panel-dist'],
  ['panel-banner', 'panel-dist'],
  ['panel-limited-ban', 'panel-dist'],
  ['panel-fes-limited', 'panel-dist'],
  ['panel-fes-limited-ban', 'panel-dist'],
  ['rel-last-four', 'panel-related'],
  ['rel-last-limited', 'panel-related'],
  ['rel-four-long', 'panel-related'],
  ['rel-four-short', 'panel-related'],
  ['rel-limited-long', 'panel-related'],
  ['rel-limited-short', 'panel-related'],
  ['rel-ban-long', 'panel-related'],
  ['rel-ban-short', 'panel-related'],
  ['duo-unit-pool', 'panel-duo'],
  ['duo-pool', 'panel-duo'],
  ['duo-event', 'panel-duo'],
  ['rel-vs-unit-last-four', 'panel-special'],
  ['rel-vs-unit-four-count', 'panel-special'],
  ['rel-vs-unit-score', 'panel-special'],
  ['rel-vs-original-stat', 'panel-special'],
  ['rel-cfes-stat', 'panel-special'],
  ['rel-bfes-stat', 'panel-special'],
  ['rel-special-limited-stat', 'panel-special'],
]);

const CARD_SUB_PREFIX_PARENTS = [
  ['festival-', 'panel-festival'],
  ['duo-unit-', 'panel-duo'],
  ['lineup-card-', 'panel-lineup'],
  ['support-card-', 'panel-support'],
  ['attr-summary-', 'panel-attr-summary'],
  ['year-', 'panel-year'],
];

const SONG_SUB_PREFIX_PARENTS = [
  ['panel-vs-singer-', 'panel-vs-song-stats'],
  ['panel-oc-unit-', 'panel-oc-book-stats'],
  ['panel-anvo-unit-', 'panel-another-vocal'],
  ['panel-duo-unit-', 'panel-duo-stats'],
  ['panel-3dmv-unit-', 'panel-3dmv-stats'],
  ['panel-2dmv-unit-', 'panel-2dmv-stats'],
  ['panel-cover-album-unit-', 'panel-cover-album-stats'],
];

const PRECEDENT_MODES = new Set(['details', 'event', 'search']);

const HISTORY_PRECEDENT_ALIASES = new Map([
  ['history-event-details', 'details'],
  ['history-event-records', 'event'],
  ['history-precedent-search', 'search'],
]);

const parsePositiveInteger = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw || !/^\d+$/.test(raw)) return null;
  const parsed = Number(raw);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
};

const findPrefixParent = (id, prefixEntries) => {
  for (const [prefix, parent] of prefixEntries) {
    if (id.startsWith(prefix) && id.length > prefix.length) return parent;
  }
  return '';
};

const normalizePrecedentMode = (rawMode) => {
  const mode = String(rawMode ?? '').trim().toLowerCase();
  return PRECEDENT_MODES.has(mode) ? mode : 'search';
};

export const MIN_SINGLE_PANEL_SCALE = 0.5;
export const MAX_SINGLE_PANEL_SCALE = 2;
export const MIN_SINGLE_PANEL_WIDTH = 320;
export const MAX_SINGLE_PANEL_WIDTH = 2400;
export const MIN_SINGLE_PANEL_RENDER_TIMEOUT_MS = 5000;
export const MAX_SINGLE_PANEL_RENDER_TIMEOUT_MS = 180000;

let activeSinglePanelScale = null;
let activeSinglePanelRenderTimeout = null;

export const parseSinglePanelScale = (rawScale) => {
  if (rawScale === null || rawScale === undefined) return null;
  const text = String(rawScale).trim();
  if (!text) return null;
  const parsed = Number(text);
  if (!Number.isFinite(parsed) || parsed < MIN_SINGLE_PANEL_SCALE || parsed > MAX_SINGLE_PANEL_SCALE) {
    return null;
  }
  return Math.round(parsed * 100) / 100;
};

export const parseSinglePanelWidth = (rawWidth) => {
  if (rawWidth === null || rawWidth === undefined) return null;
  const text = String(rawWidth).trim();
  if (!text) return null;
  const parsed = Number(text);
  if (!Number.isInteger(parsed) || parsed < MIN_SINGLE_PANEL_WIDTH || parsed > MAX_SINGLE_PANEL_WIDTH) {
    return null;
  }
  return parsed;
};

export const parseSinglePanelRenderTimeout = (rawTimeout) => {
  if (rawTimeout === null || rawTimeout === undefined) return null;
  const text = String(rawTimeout).trim();
  if (!text) return null;
  const parsed = Number(text);
  if (!Number.isInteger(parsed) || parsed < MIN_SINGLE_PANEL_RENDER_TIMEOUT_MS || parsed > MAX_SINGLE_PANEL_RENDER_TIMEOUT_MS) {
    return null;
  }
  return parsed;
};

export const setActiveSinglePanelScale = (scale) => {
  activeSinglePanelScale = parseSinglePanelScale(scale);
  return activeSinglePanelScale;
};

export const getActiveSinglePanelScale = () => activeSinglePanelScale;

export const setActiveSinglePanelRenderTimeout = (timeoutMs) => {
  activeSinglePanelRenderTimeout = parseSinglePanelRenderTimeout(timeoutMs);
  return activeSinglePanelRenderTimeout;
};

export const getActiveSinglePanelRenderTimeout = () => activeSinglePanelRenderTimeout;

export const applyCaptureRenderTimeoutOverride = (defaultTimeoutMs, override = activeSinglePanelRenderTimeout) => {
  const parsed = parseSinglePanelRenderTimeout(override);
  return parsed !== null ? parsed : defaultTimeoutMs;
};

export const applyCaptureScaleLimit = (defaultScales, scaleOverride = activeSinglePanelScale) => {
  const base = Array.isArray(defaultScales)
    ? defaultScales.filter((value) => Number.isFinite(value) && value > 0)
    : [];
  const limit = parseSinglePanelScale(scaleOverride);
  if (limit === null) return [...base];
  const maxAllowed = base.length ? Math.max(...base) : limit;
  const start = Math.min(limit, maxAllowed);
  const seen = new Set();
  return [start, ...base.filter((value) => value < start)].filter((value) => {
    const key = String(value);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

export function resolveSinglePanelTarget(rawPanel, options = {}) {
  const targetId = String(rawPanel ?? '').trim();
  if (!targetId) return null;

  const cutoff = parsePositiveInteger(options?.cutoff);
  const scale = parseSinglePanelScale(options?.scale);
  const width = parseSinglePanelWidth(options?.width);
  const renderTimeout = parseSinglePanelRenderTimeout(options?.renderTimeout);

  if (CARD_TOP_LEVEL_SET.has(targetId)) {
    return {
      active: true,
      tab: 'stats',
      panelId: targetId,
      targetId,
      cutoff,
      scale,
      width,
      renderTimeout,
      hideShell: true,
    };
  }

  const cardSubParent = CARD_SUB_PANEL_PARENTS.get(targetId)
    || findPrefixParent(targetId, CARD_SUB_PREFIX_PARENTS);
  if (cardSubParent) {
    return {
      active: true,
      tab: 'stats',
      panelId: cardSubParent,
      targetId,
      cutoff,
      scale,
      width,
      renderTimeout,
      hideShell: true,
    };
  }

  if (SONG_TOP_LEVEL_SET.has(targetId)) {
    return {
      active: true,
      tab: 'songs',
      panelId: targetId,
      targetId,
      scale,
      width,
      renderTimeout,
      hideShell: true,
    };
  }

  const songSubParent = findPrefixParent(targetId, SONG_SUB_PREFIX_PARENTS);
  if (songSubParent) {
    return {
      active: true,
      tab: 'songs',
      panelId: songSubParent,
      targetId,
      scale,
      width,
      renderTimeout,
      hideShell: true,
    };
  }

  if (targetId === 'history-precedent-panel' || HISTORY_PRECEDENT_ALIASES.has(targetId)) {
    const precedentMode = targetId === 'history-precedent-panel'
      ? normalizePrecedentMode(options?.mode)
      : HISTORY_PRECEDENT_ALIASES.get(targetId);
    const eventId = String(options?.event ?? '').trim();
    return {
      active: true,
      tab: 'history',
      panelId: 'history-precedent-panel',
      targetId,
      historyView: 'precedent',
      precedentMode,
      eventId,
      scale,
      width,
      renderTimeout,
      hideShell: true,
    };
  }

  if (targetId === 'history-list') {
    return {
      active: true,
      tab: 'history',
      panelId: 'history-list',
      targetId,
      historyView: 'list',
      precedentMode: '',
      eventId: '',
      scale,
      width,
      renderTimeout,
      hideShell: false,
    };
  }

  const lower = targetId.toLowerCase();
  if (lower === 'special-predict' || lower === 'specialpredict') {
    return {
      active: true,
      tab: 'specialPredict',
      panelId: 'special-predict',
      targetId,
      scale,
      width,
      renderTimeout,
      hideShell: true,
    };
  }

  return null;
}

export function parseSinglePanelSearch(search = '') {
  const params = new URLSearchParams(String(search ?? ''));
  return resolveSinglePanelTarget(params.get('panel'), {
    mode: params.get('mode'),
    event: params.get('event'),
    cutoff: params.get('cutoff'),
    scale: params.get('scale'),
    width: params.get('width'),
    renderTimeout: params.get('renderTimeout'),
  });
}

export function buildSinglePanelSearch(target, baseSearch = '') {
  const params = new URLSearchParams(String(baseSearch ?? ''));
  params.delete('panel');
  params.delete('mode');
  params.delete('event');
  params.delete('cutoff');
  params.delete('scale');
  params.delete('width');
  params.delete('renderTimeout');

  if (target?.active) {
    params.set('panel', target.targetId || target.panelId);
    if (target.tab === 'stats' && Number.isInteger(target.cutoff) && target.cutoff > 0) {
      params.set('cutoff', String(target.cutoff));
    }
    if (target.tab === 'history' && target.historyView === 'precedent') {
      if (target.targetId === 'history-precedent-panel' && target.precedentMode) {
        params.set('mode', target.precedentMode);
      }
      if (target.eventId) {
        params.set('event', String(target.eventId));
      }
    }
    const scale = parseSinglePanelScale(target.scale);
    if (scale !== null) {
      params.set('scale', String(scale));
    }
    const width = parseSinglePanelWidth(target.width);
    if (width !== null) {
      params.set('width', String(width));
    }
    const renderTimeout = parseSinglePanelRenderTimeout(target.renderTimeout);
    if (renderTimeout !== null) {
      params.set('renderTimeout', String(renderTimeout));
    }
  }

  const query = params.toString();
  return query ? `?${query}` : '';
}
