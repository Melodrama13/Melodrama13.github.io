import { copyCaptureCssVariablesFromAncestors, copyCaptureFeatureBoundary, getCaptureBackgroundColor } from '../../services/capture/captureStyleContext.js';
import { getStaticCornerPaintElement } from '../../ui/staticCorners.js';
import { normalizeMilestoneRules } from './milestoneRules.js';
import { MILESTONE_RULE_GROUPS } from './precedentRuleGroups.js';

export function toLegacySrgbColor(value) {
  return value.replace(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)/g,
    (_, r, g, b, alpha = '1') => `rgba(${[r, g, b].map(channel => Math.round(channel * 255)).join(', ')}, ${alpha})`);
}

export function buildExpandedMilestoneRuleGroups(rules) {
  const defaults = normalizeMilestoneRules();
  const current = normalizeMilestoneRules(rules);
  return MILESTONE_RULE_GROUPS.map(({ label, options }) => ({
    label,
    options: options.map(({ key, label }) => ({
      key, label, enabled: current[key], isChanged: current[key] !== defaults[key]
    }))
  }));
}

export function collectVisibleCaptureImages(sourceRoot, { autoExpandSelector = '' } = {}) {
  return [...sourceRoot.querySelectorAll('img')].filter(image => {
    let closed = image.closest('details:not([open])');
    while (closed && sourceRoot.contains(closed)) {
      if (!autoExpandSelector || !closed.matches(autoExpandSelector)) return false;
      closed = closed.parentElement?.closest('details:not([open])');
    }
    return true;
  });
}

export const cleanPart = value => String(value ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().replace(/[.\s]+$/, '');

export function captureTimestamp(now) {
  const pad = value => String(value).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
}

export function precedentPngName(event, mode, filter, category, now = new Date()) {
  const stamp = captureTimestamp(now);
  return ['pjsk_event', cleanPart(event.id), cleanPart(event.event_title), mode === 'details' ? '详情' : '本期纪录',
    mode === 'event' && filter !== 'all' && cleanPart(category), stamp].filter(Boolean).join('_') + '.png';
}

export function groupRecordBands(records, columns, single) {
  const size = single || columns < 2 ? 1 : 2;
  const bands = [];
  for (let index = 0; index < records.length; index += size) bands.push(records.slice(index, index + size));
  return bands;
}

function wrapRecordBands(list) {
  const records = [...list.querySelectorAll(':scope > .precedent-record')];
  const columns = getComputedStyle(list).gridTemplateColumns.split(' ').length;
  for (const row of groupRecordBands(records, columns, list.classList.contains('is-single'))) {
    const band = document.createElement('div');
    band.className = 'precedent-export-band';
    band.append(...row);
    list.append(band);
  }
}

function syncImage(source, clone, failed) {
  clone.removeAttribute('srcset');
  clone.loading = 'eager';
  clone.decoding = 'sync';
  if (!failed) {
    if (source.currentSrc) clone.src = source.currentSrc;
    return;
  }
  // An empty src makes html-to-image fetch the document as an image.
  clone.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';
  clone.dataset.failed = '1';
  clone.style.visibility = 'hidden';
  const fallback = clone.nextElementSibling;
  if (fallback?.matches('.card-artwork__fallback')) fallback.style.display = 'flex';
  if (fallback?.matches('.event-detail-card-song-fallback, .event-song-cover-fallback')) fallback.style.display = 'grid';
}

// Read paint before detaching the skin. html2canvas cannot parse computed color(srgb …).
function syncPaint(source, clone) {
  const paint = getStaticCornerPaintElement(source);
  const style = getComputedStyle(paint);
  const stroke = paint !== source && getComputedStyle(paint, '::after').backgroundColor;
  const set = (key, value) => clone.style.setProperty(key, toLegacySrgbColor(value), 'important');
  set('color', paint === source ? style.color : getComputedStyle(source).color);
  if (!source.matches('img:is([data-ui-image-state="loading"], [data-ui-image-state="pending"])')) {
    set('background-color', style.backgroundColor);
    if (style.backgroundImage !== 'none') set('background-image', style.backgroundImage);
  }
  for (const side of ['top', 'right', 'bottom', 'left']) {
    const key = 'border-' + side + '-color';
    set(key, stroke || style.getPropertyValue(key));
  }
  if (source.matches('.precedent-checkpoint:not(:last-child)')) {
    set('--export-track', getComputedStyle(source, '::after').backgroundColor);
  }
  if (source.matches('.precedent-evidence-connector')) {
    set('--precedent-surface-fill', getComputedStyle(source, '::before').backgroundColor);
  }
  clone.removeAttribute('data-ui-static-corner');
  clone.removeAttribute('data-ui-static-fallback');
}

function replaceNativeProgressForCapture(original, clone) {
  const style = getComputedStyle(original);
  const max = original.max > 0 ? original.max : 1;
  const value = Math.max(0, Math.min(max, Number(original.value) || 0));
  const track = document.createElement('div');
  track.className = 'precedent-progress precedent-progress-static';
  track.setAttribute('role', 'progressbar');
  track.setAttribute('aria-valuemin', '0');
  track.setAttribute('aria-valuemax', String(max));
  track.setAttribute('aria-valuenow', String(value));
  Object.assign(track.style, { height: style.height, margin: style.margin, borderRadius: style.borderRadius,
    backgroundColor: toLegacySrgbColor(style.backgroundColor) });
  const fill = document.createElement('span');
  fill.className = 'precedent-progress-fill';
  Object.assign(fill.style, { display: 'block', height: '100%', width: value / max * 100 + '%',
    borderRadius: 'inherit', backgroundColor: toLegacySrgbColor(style.color) });
  track.append(fill);
  clone.replaceWith(track);
}

const staticStyles = `
.precedent-export-shell .precedent-progress-static {
  display: block; width: 100%; box-sizing: border-box; border: 0; overflow: hidden;
}
.precedent-export-shell, .precedent-export-shell *, .precedent-export-shell *::before, .precedent-export-shell *::after {
  animation: none !important; transition: none !important; box-shadow: none !important; text-shadow: none !important;
  backdrop-filter: none !important; -webkit-backdrop-filter: none !important; scrollbar-width: none !important;
}
.precedent-export-shell *::-webkit-scrollbar { display: none; }
.precedent-export-shell .media-load-shimmer { background-image: none !important; }
.precedent-export-shell .precedent-checkpoint:not(:last-child)::after { background: var(--export-track) !important; }
.precedent-export-shell summary { list-style: none; }
.precedent-export-shell summary::marker { display: none; content: ''; }
.precedent-export-shell summary::-webkit-details-marker { display: none; }
@container history-precedent (min-width: 521px) {
  .precedent-export-shell .event-wl-times { flex-wrap: nowrap; }
}
`;

export function createPrecedentCaptureClone(panel, sourceRoot, failedImages, { autoExpandSelector = '' } = {}) {
  const width = panel.offsetWidth;
  const host = document.createElement('div');
  host.className = 'precedent-export-host';
  host.setAttribute('data-ui-image-capture', '');
  host.inert = true;
  host.style.cssText = 'position:fixed;left:-30000px;top:0;pointer-events:none;z-index:-1;';
  const shell = panel.cloneNode(false);
  for (const name of ['id', 'role', 'aria-labelledby', 'tabindex', 'data-html2canvas-ignore', 'data-ui-static-corner',
    'data-ui-static-fallback', 'data-ui-anchored-motion', 'style']) shell.removeAttribute(name);
  shell.classList.remove('ui-liquid-glass', 'ui-liquid-glass--prominent', 'ui-glass-optical-detail');
  shell.classList.add('precedent-export-shell');
  copyCaptureCssVariablesFromAncestors(panel, shell);
  copyCaptureFeatureBoundary(panel, shell);
  const backgroundColor = toLegacySrgbColor(getCaptureBackgroundColor(panel, '#f4f7f6'));
  Object.assign(shell.style, {
    backgroundColor, container: 'history-precedent / inline-size', position: 'relative', inset: 'auto',
    width: width + 'px', height: 'auto', maxHeight: 'none', overflow: 'visible', border: '0', borderRadius: '0',
    paddingInline: (width - panel.clientWidth) / 2 + 'px', transform: 'none'
  });

  const content = sourceRoot.cloneNode(true);
  const originals = [sourceRoot, ...sourceRoot.querySelectorAll('*')];
  const copies = [content, ...content.querySelectorAll('*')];
  const failed = new Set(failedImages);
  const closedDetails = [];
  copies.forEach((node, index) => {
    const original = originals[index];
    if (node instanceof HTMLDetailsElement) {
      node.open = original.open || Boolean(autoExpandSelector && node.matches(autoExpandSelector));
      if (!node.open) closedDetails.push(node);
    }
    // Never switch a hidden lazy image to eager while the clone is detached.
    if (node.closest('details:not([open])')) return;
    if (node instanceof HTMLProgressElement && original instanceof HTMLProgressElement) {
      return replaceNativeProgressForCapture(original, node);
    }
    node.removeAttribute('data-html2canvas-ignore');
    if (node instanceof HTMLImageElement) syncImage(original, node, failed.has(original));
    syncPaint(original, node);
  });
  closedDetails.forEach(node => node.remove());
  content.querySelectorAll('.precedent-show-more, .precedent-search-toolbar, .precedent-search-export-confirm, .precedent-pending, .ui-static-corner-skin, .media-image-retry-overlay').forEach(node => node.remove());
  const style = document.createElement('style');
  style.textContent = staticStyles;
  // Keep padding inside the query container so its breakpoints match the live panel.
  const body = document.createElement('div');
  body.style.padding = getComputedStyle(panel.querySelector('.precedent-scroll')).padding;
  body.append(content);
  shell.append(style, body);
  host.append(shell);
  document.body.append(host);
  try {
    content.querySelectorAll('.precedent-record-list').forEach(wrapRecordBands);
    const sections = content.matches('.history-event-details') ? [...content.children]
      // The base render excludes the bands. Paint the completion heading at its measured position too.
      : [...content.querySelectorAll('.precedent-export-band, [data-precedent-section="completion"] .precedent-results-heading')];
    return { host, shell, sections, width, backgroundColor };
  } catch (error) {
    host.remove();
    throw error;
  }
}
