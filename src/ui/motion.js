const MOTION_ROLES = new Set(['press', 'release', 'release-spring', 'state', 'feedback', 'fade', 'popover', 'popover-dismiss', 'dialog', 'drawer', 'drawer-dismiss', 'navigation', 'navigation-panel', 'navigation-panel-dismiss', 'dismiss']);

const SPRING_FALLBACK = 'cubic-bezier(0.22, 1.16, 0.36, 1)';

function resolveAnimationEasing(easing) {
  if (!easing.startsWith('linear(')) return easing;
  // CSS can recognize a timing function before its WAAPI parser does.
  if (globalThis.CSS?.supports?.('animation-timing-function', easing)) {
    try {
      const effect = new globalThis.KeyframeEffect(null, [], { easing });
      if (effect.getTiming().easing.startsWith('linear(')) return easing;
    } catch {
      // Older WAAPI implementations reject CSS linear() easing.
    }
  }
  return SPRING_FALLBACK;
}

/** Read the CSS timing source once per interaction, never on animation frames. */
export function getUiMotionTiming(role, element = globalThis.document?.documentElement) {
  if (!MOTION_ROLES.has(role)) throw new RangeError(`Unknown UI motion role: ${role}`);
  if (!element || typeof globalThis.getComputedStyle !== 'function'
    || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return { duration: 0, easing: 'linear' };
  }
  const style = globalThis.getComputedStyle(element);
  const time = style.getPropertyValue(`--ui-motion-duration-${role}`).trim().match(/^(\d*\.?\d+)(ms|s)$/);
  const duration = time ? Number(time[1]) * (time[2] === 's' ? 1000 : 1) : 0;
  const easing = style.getPropertyValue(`--ui-motion-ease-${role}`).trim() || 'linear';
  return {
    duration: Math.min(600, duration),
    easing: resolveAnimationEasing(easing),
  };
}
