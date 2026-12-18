import { splitCssWords, staticBorderPaint, staticShadowPresence } from './staticCornerPaint.js';

const states = new WeakMap();
const glassOverlays = new Set();
const FROSTED_NATIVE_GLASS_SELECTOR =
  '.filter-panel, .precedent-panel, .app-settings-panel, .stats-nav, .card-detail-tooltip, .tooltip-content, .birthday-info-popover, ' +
  '.predict-drawer, .app-update-modal, .app-screenshot-modal, .predict-switch-dialog-card';
const isPaint = name => /^(background(?:-|$)|(?:-webkit-)?backdrop-filter$)/.test(name);
const isBorder = name => name.startsWith('border') && !name.includes('radius');

// Capture callers need the visible declared material, rather than the transparent
// fallback host. Selecting the known paint child performs no layout/style reads.
export function getStaticCornerPaintElement(element) {
  if (!element.hasAttribute('data-ui-static-fallback') || element.matches('.preview-config-panel.is-collapsed,.preview-panel.is-collapsed,.special-toolbar-actions:not(.has-cover)')) return element;
  return [...element.children].find(child => child.classList.contains('ui-static-corner-skin')) || element;
}

// Presets and paint rules are compiled into CSS. Only declared inline paint is
// forwarded here: no computed styles, layout reads, DOM observers or frame loops.
export function ensureStaticCornerSkin(element, owner) {
  let skin = [...element.children].find(child => child.classList.contains('ui-static-corner-skin'));
  if (!skin) {
    skin = element.ownerDocument.createElement(element.tagName === 'TABLE' ? 'caption' : 'span');
    skin.className = 'ui-static-corner-skin';
    skin.setAttribute('aria-hidden', 'true');
    for (const attribute of element.attributes) if (attribute.name.startsWith('data-v-')) skin.setAttribute(attribute.name, '');
    element.appendChild(skin);
    if (owner) owner.skin = skin;
  }
  return skin;
}

function updatePaint(element) {
  const state = states.get(element);
  if (!state) return;
  if (state.nativeGlass) return;
  const skin = state.fallback ? ensureStaticCornerSkin(element, state) : null;
  const properties = {};
  const paint = {};
  const uniform = new Set();
  const declaredSides = ['top', 'right', 'bottom', 'left'].map(side => [side, element.style.getPropertyValue(`border-${side}`)]);
  const counts = new Map();
  for (const [, value] of declaredSides) if (value) counts.set(value, (counts.get(value) || 0) + 1);
  const common = [...counts].find(([, count]) => count >= 3);
  if (common && declaredSides.every(([, value]) => value)) {
    Object.assign(properties, staticBorderPaint('border', common[0]));
    for (const [side, value] of declaredSides) if (value !== common[0]) Object.assign(properties, staticBorderPaint(`border-${side}`, value));
    uniform.add('');
  }
  for (const name of ['border', 'border-width', 'border-style', 'border-color']) {
    if (uniform.has('')) break;
    const value = element.style.getPropertyValue(name);
    if (!value || (name !== 'border' && splitCssWords(value).length > 1)) continue;
    Object.assign(properties, staticBorderPaint(name, value));
    uniform.add(name.slice('border'.length));
  }
  for (const name of element.style) {
    if (name === 'box-shadow') properties['--ui-static-shadow-enabled'] = staticShadowPresence(element.style.getPropertyValue(name));
    if (isPaint(name)) paint[name] = [element.style.getPropertyValue(name), element.style.getPropertyPriority(name)];
    if (isBorder(name) && !uniform.has('') && ![...uniform].some(suffix => suffix && name.endsWith(suffix))) Object.assign(properties, staticBorderPaint(name, element.style.getPropertyValue(name)));
  }
  for (const name of state.properties) if (!(name in properties)) element.style.removeProperty(name);
  for (const [name, value] of Object.entries(properties)) if (element.style.getPropertyValue(name) !== value) element.style.setProperty(name, value);
  state.properties = new Set(Object.keys(properties));
  if (skin) {
    for (const name of state.paint) if (!(name in paint)) skin.style.removeProperty(name);
    for (const [name, [value, priority]] of Object.entries(paint)) if (skin.style.getPropertyValue(name) !== value || skin.style.getPropertyPriority(name) !== priority) skin.style.setProperty(name, value, priority);
    state.paint = new Set(Object.keys(paint));
  }
}

function syncFallbackMode(element) {
  const state = states.get(element);
  const forcePaint = element.hasAttribute('data-ui-static-paint');
  const nativeGlass = !forcePaint && glassOverlays.has(element) &&
    element.ownerDocument.documentElement.dataset.uiGlassMode === 'frosted';
  const fallback = !nativeGlass &&
    (forcePaint || !element.ownerDocument.defaultView.CSS?.supports?.('corner-shape', 'superellipse(1.5)'));
  if (state.fallback === fallback && state.nativeGlass === nativeGlass) return;
  state.nativeGlass = nativeGlass;
  state.fallback = fallback;
  if (fallback) {
    if (!element.hasAttribute('data-ui-static-fallback')) {
      element.setAttribute('data-ui-static-fallback', '');
      state.ownsFallback = true;
    }
  } else if (nativeGlass) {
    if (state.ownsFallback) element.removeAttribute('data-ui-static-fallback');
    state.ownsFallback = false;
    if (state.skin?.parentElement === element) state.skin.remove();
    state.skin = null;
    for (const name of state.properties) element.style.removeProperty(name);
    state.properties.clear();
    state.paint.clear();
  }
  updatePaint(element);
}

// A media preference can change without a Vue update, even while a cached
// overlay is detached. Only register overlays that can switch paint paths.
export function syncStaticCornersGlassMode() {
  for (const element of glassOverlays) syncFallbackMode(element);
}

export const staticCornersDirective = {
  mounted(element) {
    if (!element.hasAttribute('data-ui-static-paint') && element.matches(FROSTED_NATIVE_GLASS_SELECTOR)) {
      glassOverlays.add(element);
    }
    states.set(element, { properties: new Set(), paint: new Set() });
    syncFallbackMode(element);
  },
  updated: updatePaint,
  beforeUnmount(element) {
    glassOverlays.delete(element);
    states.delete(element);
  }
};

export const staticCornersPlugin = {
  install(app) { app.directive('static-corners', staticCornersDirective); }
};
