import { onMounted, onActivated, onDeactivated, onBeforeUnmount, unref } from 'vue';
import { getUiMotionTiming } from './motion.js';
import { deferLiquidGlassRefraction } from './liquidGlassMotion.js';
import { createAnchoredSurfaceFrames, resolveSurfaceAnchor } from './navigationUnfoldMotion.js';

const isAnchored = kind => kind === 'navigation' || kind === 'popover';

function readPose(element) {
  const style = getComputedStyle(element);
  return { opacity: style.opacity, transform: style.transform,
    translate: style.translate === 'none' ? '0px 0px' : style.translate,
    scale: style.scale === 'none' ? '1' : style.scale };
}

function readTriggerRect(element, anchor) {
  const target = unref(typeof anchor === 'function' ? anchor() : anchor);
  const trigger = typeof target === 'string' ? element.ownerDocument.querySelector(target) : target;
  const bounds = trigger?.getBoundingClientRect?.();
  return bounds?.width && bounds.height ? bounds : null;
}

/** Vue owns visibility; this owner prepares and cancels transient surface motion. */
export function useUiSurfaceMotion(getKind, getEdge = () => 'right', getAnchor = () => undefined) {
  const operations = new Map();
  const interruptedStyles = new WeakMap();
  const navigationOrigins = new WeakMap();
  let preference;
  let watching = false;

  const releaseMotion = operation => {
    cancelAnimationFrame(operation.frame);
    for (const animation of operation.animations) animation.cancel();
    operation.restoreOrigin?.();
    operation.releaseBackdrop();
  };

  const stop = (element, operation) => {
    operations.delete(element);
    if (operation.settleFrame) cancelAnimationFrame(operation.settleFrame);
    else releaseMotion(operation);
    if (isAnchored(operation.kind)) element.removeAttribute('data-ui-anchored-motion');
    if (operation.kind === 'drawer') element.removeAttribute('data-ui-surface-motion');
  };

  const cancel = element => {
    const operation = operations.get(element);
    if (!operation) return;
    // v-show can briefly hide a cancelled leave before this hook. Take the
    // snapshot with its previous display value without painting a frame.
    const display = element.style.display;
    if (display === 'none') element.style.display = operation.display;
    try {
      interruptedStyles.set(element, {
        anchor: operation.anchor,
        poses: new Map(operation.actors.map(actor => [actor, readPose(actor)])),
      });
    } finally {
      if (display === 'none') element.style.display = display;
      stop(element, operation);
    }
  };

  const settleOperations = onlyAnchored => {
    for (const [element, operation] of operations) {
      if (onlyAnchored && !isAnchored(operation.kind)) continue;
      stop(element, operation);
      operation.done();
    }
  };
  const settleAll = () => settleOperations(false);

  const start = (element, opening, done) => {
    cancel(element);
    const interrupted = interruptedStyles.get(element);
    interruptedStyles.delete(element);
    const kind = getKind();
    const anchored = isAnchored(kind);
    const layout = kind === 'navigation' ? element.closest('.stats-layout') : null;
    const clickedTrigger = opening && layout ? navigationOrigins.get(layout) : null;
    if (layout) navigationOrigins.delete(layout);
    let timingRole = kind;
    if (kind === 'navigation') timingRole = opening ? 'navigation-panel' : 'navigation-panel-dismiss';
    else if (!opening) timingRole = kind === 'drawer' || kind === 'popover' ? `${kind}-dismiss` : 'dismiss';
    const timing = getUiMotionTiming(timingRole, element);
    if (!timing.duration || typeof element.animate !== 'function') {
      done();
      return;
    }

    const panel = kind === 'dialog' ? element.querySelector('.ui-motion-dialog-panel') : null;
    const contents = anchored ? [...element.children].filter(child => !child.matches('.ui-static-corner-skin, [aria-hidden="true"]')) : [];
    const actors = panel ? [element, panel] : [element, ...contents];
    const resting = new Map(actors.map(actor => [actor, readPose(actor)]));
    const edge = getEdge();
    let bounds, anchor, restoreOrigin;
    if (anchored) {
      bounds = element.getBoundingClientRect();
      const trigger = readTriggerRect(element, getAnchor()) ?? clickedTrigger
        ?? readTriggerRect(element, layout?.querySelector('.floating-menu-btn'));
      anchor = interrupted?.anchor ?? resolveSurfaceAnchor(bounds, trigger, layout && !trigger ? 'left' : edge);
      const origin = element.style.getPropertyValue('transform-origin');
      const priority = element.style.getPropertyPriority('transform-origin');
      restoreOrigin = () => element.style.setProperty('transform-origin', origin, priority);
      element.style.setProperty('transform-origin', `${anchor.x}px ${anchor.y}px`);
    }
    if (anchored) element.setAttribute('data-ui-anchored-motion', opening ? 'enter' : 'leave');
    if (kind === 'drawer') element.setAttribute('data-ui-surface-motion', opening ? 'enter' : 'leave');
    const releaseBackdrop = kind === 'drawer' || anchored ? deferLiquidGlassRefraction(element) : () => {};
    const animations = actors.map(actor => {
      const normal = resting.get(actor);
      const previous = interrupted?.poses.get(actor);
      let frames;
      if (anchored) {
        frames = createAnchoredSurfaceFrames({
          width: bounds.width, height: bounds.height, anchor, opening, normal, previous, content: actor !== element,
        });
      } else {
        let hidden = actor === element ? { opacity: '0' } : {};
        if (kind === 'drawer') {
          const base = normal.transform === 'none' ? '' : `${normal.transform} `;
          hidden = { transform: `${base}translate3d(${edge === 'bottom' ? '0px, 100%' : '100%, 0px'}, 0px)` };
          normal.transform = `${base}translate3d(0px, 0px, 0px)`;
        } else if (kind === 'feedback') {
          hidden = { opacity: '0', translate: opening ? '0px 8px' : '0px 6px', scale: opening ? '0.92' : '0.94' };
        }
        if (actor === panel) {
          hidden = { opacity: '0', translate: opening ? '0px 10px' : '0px 6px', scale: opening ? '0.94' : '0.96' };
        }
        const properties = Object.keys(hidden);
        const final = Object.fromEntries(properties.map(property => [property, normal[property]]));
        const initial = previous ? Object.fromEntries(properties.map(property => [property,
          previous[property] === 'none' ? final[property] : previous[property]])) : opening ? hidden : final;
        frames = [initial, opening ? final : hidden];
      }
      const actorTiming = opening && kind === 'dialog' && actor === element
        ? getUiMotionTiming('release', element) : timing;
      const animation = actor.animate(frames, { ...actorTiming, easing: anchored ? 'linear' : actorTiming.easing, fill: 'both' });
      animation.pause();
      animation.currentTime = 0;
      return animation;
    });
    const operation = { kind, actors, animations, anchor, restoreOrigin, done, releaseBackdrop,
      display: element.style.display, frame: 0, settleFrame: 0 };
    operations.set(element, operation);
    const play = () => {
      operation.frame = 0;
      if (operations.get(element) === operation) for (const animation of animations) animation.play();
    };
    if (anchored) play();
    else {
      // Paint the paused pose before starting the existing drawer and dialog transitions.
      operation.frame = requestAnimationFrame(() => { operation.frame = requestAnimationFrame(play); });
    }
    const finish = () => {
      if (operations.get(element) !== operation) return;
      stop(element, operation);
      done();
    };
    Promise.all(animations.map(animation => animation.finished)).then(() => {
      if (operations.get(element) !== operation) return;
      if (opening && anchored && element.ownerDocument.documentElement.dataset.uiGlassMode === 'frosted') {
        // Flush the untransformed layout and leave one full frame without
        // blur. Keep the current frame handle cancellable during both waits.
        releaseMotion(operation);
        void element.offsetWidth;
        operation.settleFrame = requestAnimationFrame(() => {
          if (operations.get(element) !== operation) return;
          operation.settleFrame = requestAnimationFrame(finish);
        });
      } else finish();
    }, finish);
  };

  const onPreferenceChange = event => { if (event.matches) settleAll(); };
  // The button may already be leaving by the time the panel enters. Preserve
  // the actual click geometry for pointer, keyboard, and programmatic triggers.
  const onNavigationTriggerClick = event => {
    const trigger = event.target?.closest?.('.floating-menu-btn');
    const layout = trigger?.closest('.stats-layout');
    if (layout) navigationOrigins.set(layout, trigger.getBoundingClientRect());
  };
  const onViewportChange = () => settleOperations(true);
  const attach = () => {
    if (watching) return;
    preference ??= window.matchMedia('(prefers-reduced-motion: reduce)');
    preference.addEventListener('change', onPreferenceChange);
    if (isAnchored(getKind())) window.addEventListener('resize', onViewportChange);
    if (getKind() === 'navigation') document.addEventListener('click', onNavigationTriggerClick, true);
    watching = true;
  };
  const detach = () => {
    settleAll();
    preference?.removeEventListener('change', onPreferenceChange);
    window.removeEventListener('resize', onViewportChange);
    document.removeEventListener('click', onNavigationTriggerClick, true);
    watching = false;
  };
  onMounted(attach);
  onActivated(attach);
  onDeactivated(detach);
  onBeforeUnmount(detach);
  return { enter: (element, done) => start(element, true, done), leave: (element, done) => start(element, false, done), cancel, finish: settleAll };
}
