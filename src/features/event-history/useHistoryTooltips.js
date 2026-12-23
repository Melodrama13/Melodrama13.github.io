import { ref, nextTick, watch } from 'vue';
import { TOOLTIP_HOVER_DELAY_MS } from '../../ui/transientOverlays.js';

/** Tooltips owns its per-instance state and behavior.
 * Named peer ports are explicit, lazy references to preserve cross-feature initialization.
 * Dependencies: Navigation.
 */
export function useHistoryTooltips(ports) {
const tooltipRaisedEventKey = ref(null);

const openedCardTooltipKey = ref('');

const openedSongTooltipEventKey = ref('');

// Mount details on first open; retain them for closing transitions and reuse.
const renderedCardTooltipKeys = ref(new Set());
const renderedSongTooltipEventKeys = ref(new Set());
watch(openedCardTooltipKey, (key) => {
  if (key) renderedCardTooltipKeys.value.add(key);
}, { flush: 'sync' });
watch(openedSongTooltipEventKey, (key) => {
  if (key) renderedSongTooltipEventKeys.value.add(key);
}, { flush: 'sync' });

const pinnedCardTooltipKey = ref('');

const pinnedSongTooltipEventKey = ref('');

const openedBirthdayInfoKey = ref('');

let tooltipHoverTimer = 0;

const cancelPendingTooltipOpen = () => {
  if (!tooltipHoverTimer) return;
  clearTimeout(tooltipHoverTimer);
  tooltipHoverTimer = 0;
};

const makeCardTooltipKey = (eventKey, card, slotKey = '') => {
  const eventPart = String(eventKey || '').trim();
  const cardIdPart = String(card?.CardID || '').trim();
  const namePart = String(card?.Name || '').trim();
  const slotPart = String(slotKey || '').trim();
  return `${eventPart}::${slotPart}::${cardIdPart || namePart}`;
};

const hasOpenTooltipForEventKey = (eventKey) => {
  const key = String(eventKey || '').trim();
  if (!key) return false;
  if (openedSongTooltipEventKey.value === key) return true;
  return openedCardTooltipKey.value.startsWith(`${key}::`);
};

const closeCardAndSongTooltips = () => {
  cancelPendingTooltipOpen();
  openedCardTooltipKey.value = '';
  openedSongTooltipEventKey.value = '';
  pinnedCardTooltipKey.value = '';
  pinnedSongTooltipEventKey.value = '';
  tooltipRaisedEventKey.value = null;
};
const closeInlineTooltips = () => {
  closeCardAndSongTooltips();
  openedBirthdayInfoKey.value = '';
};

const hasAnyInlineTooltipOpen = () => (
  !!openedCardTooltipKey.value
  || !!openedSongTooltipEventKey.value
  || !!pinnedCardTooltipKey.value
  || !!pinnedSongTooltipEventKey.value
  || tooltipRaisedEventKey.value !== null
  || !!openedBirthdayInfoKey.value
);

const getTooltipViewportEdges = () => {
  const container = ports.navigation.historyContainer.value;
  const containerRect = container instanceof HTMLElement ? container.getBoundingClientRect() : null;
  const stickyRect = ports.navigation.filterStickyRef?.value?.getBoundingClientRect();
  return {
    left: 8,
    right: window.innerWidth - 8,
    top: Math.max(58, containerRect ? containerRect.top + 8 : 8, stickyRect ? stickyRect.bottom + 8 : 8),
    bottom: Math.min(window.innerHeight - 8, containerRect ? containerRect.bottom - 8 : window.innerHeight - 8)
  };
};

// CSS composes the animated translation/scale outside the positioning
// transform. Invert only those individual properties and the prior correction.
const positionTooltip = (tooltip, name) => {
  const rect = tooltip.getBoundingClientRect();
  const style = getComputedStyle(tooltip);
  const [translateX = 0, translateY = 0] = style.translate === 'none' ? [] : style.translate.split(' ').map(parseFloat);
  const [scaleX = 1, scaleY = scaleX] = style.scale === 'none' ? [] : style.scale.split(' ').map(Number);
  const [originX, originY] = style.transformOrigin.split(' ').map(parseFloat);
  const placement = new DOMMatrixReadOnly(style.transform === 'none' ? undefined : style.transform);
  const xProperty = `--${name}-tooltip-shift-x`;
  const yProperty = `--${name}-tooltip-shift-y`;
  const previousX = parseFloat(style.getPropertyValue(xProperty)) || 0;
  const previousY = parseFloat(style.getPropertyValue(yProperty)) || 0;
  const left = rect.left - translateX + (1 - scaleX) * (placement.m41 - originX) - previousX;
  const top = rect.top - translateY + (1 - scaleY) * (placement.m42 - originY) - previousY;
  const right = left + rect.width / scaleX;
  const bottom = top + rect.height / scaleY;
  const edges = getTooltipViewportEdges();
  // When a tooltip cannot fit in both directions, preserve the leading edge
  // so the sticky controls and the start of the tooltip remain reachable.
  const x = Math.max(edges.left - left, Math.min(0, edges.right - right));
  const y = Math.max(edges.top - top, Math.min(0, edges.bottom - bottom));
  // Keep the corrected position on the mounted node through its leave.
  tooltip.style.setProperty(xProperty, `${Math.round(x)}px`);
  tooltip.style.setProperty(yProperty, `${Math.round(y)}px`);
};

const positionTooltipAfterOpen = async (host, selector, name, isOpen) => {
  await nextTick();
  if (!host.isConnected || !isOpen()) return;
  const tooltip = host.querySelector(selector);
  if (tooltip) positionTooltip(tooltip, name);
};

const adjustCardTooltipViewportAfterOpen = (eventKey, card, slotKey, host) => positionTooltipAfterOpen(
  host, '.card-detail-tooltip', 'card', () => isCardTooltipOpen(eventKey, card, slotKey)
);

const adjustSongTooltipViewportAfterOpen = (eventKey, host) => positionTooltipAfterOpen(
  host, '.tooltip-content', 'song', () => isSongTooltipOpen(eventKey)
);

const handleCardTooltipEnter = (eventKey, card, slotKey = '', event) => {
  cancelPendingTooltipOpen();
  if (ports.isOverlayOpen?.()) return;
  if (pinnedCardTooltipKey.value || pinnedSongTooltipEventKey.value) return;
  const key = makeCardTooltipKey(eventKey, card, slotKey);
  const host = event?.currentTarget;
  if (!(host instanceof HTMLElement)) return;
  const openTooltip = () => {
    if (ports.isOverlayOpen?.()) return;
    closeBirthdayInfo();
    setTooltipRaisedEvent(eventKey);
    openedCardTooltipKey.value = key;
    openedSongTooltipEventKey.value = '';
    void adjustCardTooltipViewportAfterOpen(eventKey, card, slotKey, host);
  };
  if (event?.type === 'mouseenter') {
    tooltipHoverTimer = window.setTimeout(() => {
      tooltipHoverTimer = 0;
      if (!host.matches(':hover')) return;
      openTooltip();
    }, TOOLTIP_HOVER_DELAY_MS);
    return;
  }
  openTooltip();
};

const handleSongTooltipEnter = (eventKey, event) => {
  cancelPendingTooltipOpen();
  if (ports.isOverlayOpen?.()) return;
  if (pinnedCardTooltipKey.value || pinnedSongTooltipEventKey.value) return;
  const key = String(eventKey || '').trim();
  if (!key) return;
  const host = event?.currentTarget;
  if (!(host instanceof HTMLElement)) return;
  const openTooltip = () => {
    if (ports.isOverlayOpen?.()) return;
    closeBirthdayInfo();
    setTooltipRaisedEvent(eventKey);
    openedSongTooltipEventKey.value = key;
    openedCardTooltipKey.value = '';
    void adjustSongTooltipViewportAfterOpen(eventKey, host);
  };
  if (event?.type === 'mouseenter') {
    tooltipHoverTimer = window.setTimeout(() => {
      tooltipHoverTimer = 0;
      if (!host.matches(':hover')) return;
      openTooltip();
    }, TOOLTIP_HOVER_DELAY_MS);
    return;
  }
  openTooltip();
};

const makeBirthdayInfoKey = (row) => String(row?.key || row?.id || '').trim();

const closeBirthdayInfo = () => {
  openedBirthdayInfoKey.value = '';
};

const toggleBirthdayInfo = (row) => {
  if (ports.isOverlayOpen?.()) return;
  const key = makeBirthdayInfoKey(row);
  if (!key) return;
  const next = openedBirthdayInfoKey.value === key ? '' : key;
  closeInlineTooltips();
  openedBirthdayInfoKey.value = next;
};

const isBirthdayInfoOpen = (row) => openedBirthdayInfoKey.value === makeBirthdayInfoKey(row);

function positionBirthdayInfo(popup) {
  const row = popup.closest('.birthday-row');
  if (!row) return;
  const anchor = row.getBoundingClientRect();
  const edges = getTooltipViewportEdges();
  // Safari's toolbars can shrink the visible area without resizing the list.
  const viewport = window.visualViewport;
  if (viewport) {
    edges.top = Math.max(edges.top, viewport.offsetTop + 8);
    edges.bottom = Math.min(edges.bottom, viewport.offsetTop + viewport.height - 8);
  }
  const above = anchor.top - edges.top - 8;
  const below = edges.bottom - anchor.bottom - 8;
  // Keep centered anchors opening downward. Scroll inside the surface on short screens.
  const flip = below < popup.querySelector('.birthday-scroll').scrollHeight + 2 && above > below;
  // The fixed mobile dock sits above the history list and can cover its last lines.
  const dock = document.querySelector('.mobile-bottom-controls')?.getBoundingClientRect();
  const bottom = dock?.height ? Math.min(edges.bottom, dock.top - 8) : edges.bottom;
  const room = flip ? above : bottom - anchor.bottom - 8;
  popup.classList.toggle('is-flipped-up', flip);
  popup.style.setProperty('--birthday-room', Math.max(0, Math.floor(room) - 2) + 'px');
}

const handleTooltipGlobalPointerDown = (event) => {
  const target = event?.target;
  if (!(target instanceof Element)) {
    closeInlineTooltips();
    closeBirthdayInfo();
    return;
  }
  if (target.closest('.birthday-row')) {
    closeCardAndSongTooltips();
    return;
  }
  closeBirthdayInfo();
  if (target.closest('.avatar-container, .song-tooltip')) return;
  closeInlineTooltips();
};

const setTooltipRaisedEvent = (eventKey) => {
  tooltipRaisedEventKey.value = eventKey;
};

const clearTooltipRaisedEvent = (eventKey) => {
  cancelPendingTooltipOpen();
  const key = String(eventKey || '').trim();
  if (openedCardTooltipKey.value.startsWith(`${key}::`) && openedCardTooltipKey.value !== pinnedCardTooltipKey.value) {
    openedCardTooltipKey.value = '';
  }
  if (openedSongTooltipEventKey.value === key && openedSongTooltipEventKey.value !== pinnedSongTooltipEventKey.value) {
    openedSongTooltipEventKey.value = '';
  }
  if (tooltipRaisedEventKey.value === eventKey && !hasOpenTooltipForEventKey(eventKey)) {
    tooltipRaisedEventKey.value = null;
  }
};

const toggleCardTooltip = (eventKey, card, slotKey = '', event = null) => {
  cancelPendingTooltipOpen();
  if (ports.isOverlayOpen?.()) return;
  closeBirthdayInfo();
  const key = makeCardTooltipKey(eventKey, card, slotKey);
  const host = event?.currentTarget;

  if (pinnedCardTooltipKey.value === key) {
    openedCardTooltipKey.value = '';
    pinnedCardTooltipKey.value = '';
    if (openedSongTooltipEventKey.value !== String(eventKey || '').trim()) {
      clearTooltipRaisedEvent(eventKey);
    }
    return;
  }

  openedCardTooltipKey.value = key;
  openedSongTooltipEventKey.value = '';
  pinnedCardTooltipKey.value = key;
  pinnedSongTooltipEventKey.value = '';
  setTooltipRaisedEvent(eventKey);
  if (host instanceof HTMLElement) {
    void adjustCardTooltipViewportAfterOpen(eventKey, card, slotKey, host);
  }
};

const isCardTooltipOpen = (eventKey, card, slotKey = '') => openedCardTooltipKey.value === makeCardTooltipKey(eventKey, card, slotKey);

const shouldRenderCardTooltipContent = (eventKey, card, slotKey = '') => renderedCardTooltipKeys.value.has(makeCardTooltipKey(eventKey, card, slotKey));

const toggleSongTooltip = (eventKey, event = null) => {
  cancelPendingTooltipOpen();
  if (ports.isOverlayOpen?.()) return;
  closeBirthdayInfo();
  const key = String(eventKey || '').trim();
  if (!key) return;
  if (pinnedSongTooltipEventKey.value === key) {
    openedSongTooltipEventKey.value = '';
    pinnedSongTooltipEventKey.value = '';
    clearTooltipRaisedEvent(key);
    return;
  }
  openedSongTooltipEventKey.value = key;
  openedCardTooltipKey.value = '';
  pinnedSongTooltipEventKey.value = key;
  pinnedCardTooltipKey.value = '';
  if (event?.currentTarget instanceof HTMLElement) {
    void adjustSongTooltipViewportAfterOpen(key, event.currentTarget);
  }
  setTooltipRaisedEvent(key);
};

const isSongTooltipOpen = (eventKey) => openedSongTooltipEventKey.value === String(eventKey || '').trim();

const shouldRenderSongTooltipContent = (eventKey) => renderedSongTooltipEventKeys.value.has(String(eventKey || '').trim());


return {
  tooltipRaisedEventKey,
  handleCardTooltipEnter,
  handleSongTooltipEnter,
  toggleBirthdayInfo,
  positionBirthdayInfo,
  isBirthdayInfoOpen,
  clearTooltipRaisedEvent,
  toggleCardTooltip,
  isCardTooltipOpen,
  shouldRenderCardTooltipContent,
  toggleSongTooltip,
  isSongTooltipOpen,
  shouldRenderSongTooltipContent,
  closeInlineTooltips,
  hasAnyInlineTooltipOpen,
  handleTooltipGlobalPointerDown,
  makeBirthdayInfoKey,
};
}
