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

export function collectVisibleCaptureImages(sourceRoot) {
  return [...sourceRoot.querySelectorAll('img')].filter(image => {
    const closed = image.closest('details:not([open])');
    return !closed || !sourceRoot.contains(closed);
  });
}

const cleanPart = value => String(value ?? '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '').trim().replace(/[.\s]+$/, '');

export function precedentPngName(event, mode, filter, category, now = new Date()) {
  const pad = value => String(value).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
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

const staticStyles = `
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

export function createPrecedentCaptureClone(panel, sourceRoot, failedImages) {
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
      node.open = original.open;
      if (!node.open) closedDetails.push(node);
    }
    // Never switch a hidden lazy image to eager while the clone is detached.
    if (node.closest('details:not([open])')) return;
    node.removeAttribute('data-html2canvas-ignore');
    if (node instanceof HTMLImageElement) syncImage(original, node, failed.has(original));
    syncPaint(original, node);
  });
  closedDetails.forEach(node => node.remove());
  content.querySelectorAll('.precedent-show-more, .ui-static-corner-skin, .media-image-retry-overlay').forEach(node => node.remove());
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
      : [...content.querySelectorAll('.precedent-export-band')];
    return { host, shell, sections, width, backgroundColor };
  } catch (error) {
    host.remove();
    throw error;
  }
}
