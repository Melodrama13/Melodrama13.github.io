import { UI_BREAKPOINTS, isViewportAtMost } from '../../ui/breakpoints.js';

/** Owns card responsive layout behavior for one mounted page instance.
 * Inputs are explicit feature interfaces; getters preserve lazy cross-feature reads.
 */
export function useCardResponsiveLayout(inputs) {
  let relatedJumpChipSyncRaf = 0;

  let relatedJumpResizeObserver = null;

  let relatedJumpMutationObserver = null;

  let relatedJumpFonts = null;
  let relatedJumpViewportWidth = 0;
  const relatedJumpWidthsByLayout = new Map();

  let lineupCardLayoutSyncRaf = 0;

  let lineupCardLayoutSyncTimer = 0;

  let lineupCardLayoutResizeObserver = null;
  let measuredNarrowLineup = false;

  const syncLineupCardModeRowLayout = () => {
    const rootEl = inputs.cardStatsRootRef.value;
    if (!(rootEl instanceof HTMLElement)) return false;
    const viewportWidth = Number(window?.innerWidth || 0);
    const shouldForce = viewportWidth > 0 && isViewportAtMost(viewportWidth, UI_BREAKPOINTS.tabletMax);
    // Wide layouts size cards through CSS. Visit their rows once if a
    // preceding narrow layout could have left inline sizes to clear.
    if (!shouldForce && !measuredNarrowLineup) return false;
    measuredNarrowLineup = shouldForce;
    const rows = rootEl.querySelectorAll('.lineup-plan-row');
    const cardRows = [];
    for (const row of rows) {
      if (!(row instanceof HTMLElement)) continue;
      // Clear stale row heights before measuring so stretched cells can shrink.
      row.style.removeProperty('min-height');
      if (!shouldForce) {
        for (const slot of row.querySelectorAll('.lineup-member-cell .lineup-slot-card')) {
          if (slot instanceof HTMLElement) slot.style.removeProperty('height');
        }
        continue;
      }
      const slots = row.querySelectorAll('.lineup-member-cell.is-card-mode .lineup-slot-card');
      if (slots.length) cardRows.push({ row, slots, minHeight: 0 });
    }

    // Batch reads between writes so a size change cannot force layout for each card.
    const cardHeights = [];
    for (const { slots } of cardRows) {
      for (const slot of slots) {
        if (!(slot instanceof HTMLElement)) continue;
        const width = Math.ceil(slot.getBoundingClientRect().width || slot.clientWidth || 0);
        if (width > 0) cardHeights.push({ slot, height: width });
      }
    }
    for (const { slot, height } of cardHeights) {
      slot.style.height = `${height}px`;
    }

    for (const measurement of cardRows) {
      for (const cell of measurement.row.children) {
        if (!(cell instanceof HTMLElement)) continue;
        measurement.minHeight = Math.max(measurement.minHeight, Math.ceil(cell.getBoundingClientRect().height || 0));
      }
    }
    for (const { row, minHeight } of cardRows) {
      if (minHeight > 0) row.style.minHeight = `${minHeight}px`;
    }
    return true;
  };

  const scheduleLineupCardModeRowLayoutSync = () => {
    if (lineupCardLayoutSyncRaf) return;
    lineupCardLayoutSyncRaf = requestAnimationFrame(() => {
      lineupCardLayoutSyncRaf = 0;
      if (syncLineupCardModeRowLayout()) inputs.navigation.viewportFocus.refresh();
    });
  };

  const queueLineupCardModeRowLayoutSync = () => {
    scheduleLineupCardModeRowLayoutSync();
  };

  const triggerLineupCardModeRowLayoutSyncBurst = () => {
    queueLineupCardModeRowLayoutSync();
    requestAnimationFrame(() => {
      queueLineupCardModeRowLayoutSync();
    });
  };

  const bindLineupCardModeLayoutObserver = () => {
    if (lineupCardLayoutResizeObserver) {
      lineupCardLayoutResizeObserver.disconnect();
      lineupCardLayoutResizeObserver = null;
    }
    if (typeof ResizeObserver === 'undefined') return;
    const rootEl = inputs.cardStatsRootRef.value;
    const statsMain = rootEl instanceof HTMLElement ? rootEl.querySelector('.stats-main') : null;
    const statsLayout = rootEl instanceof HTMLElement ? rootEl.querySelector('.stats-layout') : null;
    if (!(statsMain instanceof HTMLElement) && !(statsLayout instanceof HTMLElement) && !(rootEl instanceof HTMLElement)) return;
    lineupCardLayoutResizeObserver = new ResizeObserver(() => {
      queueLineupCardModeRowLayoutSync();
    });
    if (statsMain instanceof HTMLElement) {
      lineupCardLayoutResizeObserver.observe(statsMain);
    }
    if (statsLayout instanceof HTMLElement) {
      lineupCardLayoutResizeObserver.observe(statsLayout);
    }
    if (rootEl instanceof HTMLElement) {
      lineupCardLayoutResizeObserver.observe(rootEl);
    }
  };

  const applyRelatedJumpChipWidths = (widths) => {
    let changed = false;
    for (const [element, value] of widths) {
      if (element.style.getPropertyValue('--record-jump-chip-width') === value) continue;
      if (value) element.style.setProperty('--record-jump-chip-width', value);
      else element.style.removeProperty('--record-jump-chip-width');
      changed = true;
    }
    return changed;
  };

  const syncRelatedJumpChipWidths = () => {
    const root = inputs.cardStatsRootRef.value;
    if (!(root instanceof HTMLElement)) return false;
    const mainWidth = root.querySelector('.stats-main')?.getBoundingClientRect().width;
    if (!mainWidth) return false;
    if (window.innerWidth !== relatedJumpViewportWidth) {
      relatedJumpViewportWidth = window.innerWidth;
      relatedJumpWidthsByLayout.clear();
    }
    // Auto-sized buttons may be constrained by their table. Reuse a result
    // only for the same content width, including the two sidebar layouts.
    const cachedWidths = relatedJumpWidthsByLayout.get(mainWidth);
    if (cachedWidths) return applyRelatedJumpChipWidths(cachedWidths);
    const panels = ['panel-related', 'panel-duo', 'panel-special']
      .map(id => root.querySelector(`#${id}`))
      .filter(Boolean);
    const blocks = panels.flatMap(panel => [...panel.querySelectorAll('.record-block')]).map(element => ({
      element,
      buttons: [...element.querySelectorAll('button.jump-link')].map(button => {
        const { width, minWidth, maxWidth } = button.style;
        Object.assign(button.style, { width: 'auto', minWidth: '0', maxWidth: 'none' });
        return { button, width, minWidth, maxWidth };
      }),
      width: 0
    }));
    // Measure all intrinsic widths before changing any buttons or blocks again.
    for (const block of blocks) {
      for (const { button } of block.buttons) {
        block.width = Math.max(block.width, Math.ceil(button.getBoundingClientRect().width));
      }
    }
    const widths = new Map();
    let measuredAll = true;
    for (const block of blocks) {
      for (const { button, width, minWidth, maxWidth } of block.buttons) {
        Object.assign(button.style, { width, minWidth, maxWidth });
      }
      if (block.width > 0) widths.set(block.element, `${block.width}px`);
      else if (!block.buttons.length) widths.set(block.element, '');
      else measuredAll = false;
    }
    if (measuredAll) {
      if (relatedJumpWidthsByLayout.size >= 4) relatedJumpWidthsByLayout.delete(relatedJumpWidthsByLayout.keys().next().value);
      relatedJumpWidthsByLayout.set(mainWidth, widths);
    }
    return applyRelatedJumpChipWidths(widths);
  };

  const scheduleRelatedJumpChipWidthSync = () => {
    if (relatedJumpChipSyncRaf) return;
    relatedJumpChipSyncRaf = requestAnimationFrame(() => {
      relatedJumpChipSyncRaf = 0;
      if (syncRelatedJumpChipWidths()) inputs.navigation.viewportFocus.refresh();
    });
  };

  const invalidateRelatedJumpChipWidths = () => {
    relatedJumpWidthsByLayout.clear();
    scheduleRelatedJumpChipWidthSync();
  };

  const clearRelatedJumpChipObservers = () => {
    cancelAnimationFrame(relatedJumpChipSyncRaf);
    relatedJumpChipSyncRaf = 0;
    relatedJumpResizeObserver?.disconnect();
    relatedJumpResizeObserver = null;
    relatedJumpMutationObserver?.disconnect();
    relatedJumpMutationObserver = null;
    relatedJumpFonts?.removeEventListener('loadingdone', invalidateRelatedJumpChipWidths);
    relatedJumpFonts?.removeEventListener('loadingerror', invalidateRelatedJumpChipWidths);
    relatedJumpFonts = null;
    relatedJumpWidthsByLayout.clear();
  };

  const bindRelatedJumpChipObservers = () => {
    clearRelatedJumpChipObservers();
    const panels = ['panel-related', 'panel-duo', 'panel-special']
      .map((id) => document.getElementById(id))
      .filter((panel) => panel instanceof HTMLElement);
    if (!panels.length) return;

    if (typeof ResizeObserver !== 'undefined') {
      relatedJumpResizeObserver = new ResizeObserver(() => {
        scheduleRelatedJumpChipWidthSync();
      });
      panels.forEach((panel) => relatedJumpResizeObserver.observe(panel));
    }

    if (typeof MutationObserver !== 'undefined') {
      relatedJumpMutationObserver = new MutationObserver(invalidateRelatedJumpChipWidths);
      panels.forEach((panel) => {
        relatedJumpMutationObserver.observe(panel, {
          childList: true,
          subtree: true,
          characterData: true,
          attributes: true,
          attributeFilter: ['class', 'disabled', 'hidden']
        });
      });
    }

    relatedJumpFonts = document.fonts;
    relatedJumpFonts?.addEventListener('loadingdone', invalidateRelatedJumpChipWidths);
    relatedJumpFonts?.addEventListener('loadingerror', invalidateRelatedJumpChipWidths);
    scheduleRelatedJumpChipWidthSync();
  };

  return {
    triggerLineupCardModeRowLayoutSyncBurst,
    queueLineupCardModeRowLayoutSync,
    bindRelatedJumpChipObservers,
    clearRelatedJumpChipObservers,
    bindLineupCardModeLayoutObserver,
    get lineupCardLayoutSyncRaf() { return lineupCardLayoutSyncRaf; },
    set lineupCardLayoutSyncRaf(value) { lineupCardLayoutSyncRaf = value; },
    get lineupCardLayoutSyncTimer() { return lineupCardLayoutSyncTimer; },
    set lineupCardLayoutSyncTimer(value) { lineupCardLayoutSyncTimer = value; },
    get lineupCardLayoutResizeObserver() { return lineupCardLayoutResizeObserver; },
    set lineupCardLayoutResizeObserver(value) { lineupCardLayoutResizeObserver = value; },
  };
}
