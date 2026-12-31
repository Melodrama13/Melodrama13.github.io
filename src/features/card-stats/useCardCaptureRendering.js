import { UI_BREAKPOINTS, isViewportAtMost } from '../../ui/breakpoints.js';
import { applyCaptureRenderTimeoutOverride, applyCaptureScaleLimit } from '../../services/singlePanelMode.js';

/** Owns card capture rendering behavior for one mounted page instance.
 * Inputs are explicit feature interfaces; getters preserve lazy cross-feature reads.
 */
export function useCardCaptureRendering(inputs) {
  let pendingCardCaptureRenderTask = null;

  const getCaptureDeviceTier = () => {
    const width = Number(window?.innerWidth || 0);
    const height = Number(window?.innerHeight || 0);
    const minSide = Math.min(width || Number.MAX_SAFE_INTEGER, height || Number.MAX_SAFE_INTEGER);
    if (isViewportAtMost(width, UI_BREAKPOINTS.tabletMax)) {
      if (minSide >= 680) return 'tablet';
      return 'phone';
    }
    return 'desktop';
  };

  const countHeavyMediaNodes = (rootEl) => {
    if (!(rootEl instanceof HTMLElement)) return 0;
    const mediaNodes = rootEl.querySelectorAll('img');
    let heavy = 0;
    mediaNodes.forEach((img) => {
      const src = String(img?.getAttribute('src') || img?.currentSrc || '').toLowerCase();
      const cls = String(img?.className || '').toLowerCase();
      const isIconLike = src.includes('/icon/') || cls.includes('icon') || cls.includes('badge') || cls.includes('chip');
      if (isIconLike) return;
      if (src.includes('/cards/') || (src.includes('/songs/') && !src.includes('/icon/')) || cls.includes('card') || cls.includes('jacket')) {
        heavy += 1;
      }
    });
    return heavy;
  };

  const computeRenderTimeoutMs = ({ deviceTier, heavyMediaCount, width, height, scale }) => {
    const totalMegaPixels = (Math.max(1, width) * Math.max(1, height) * Math.max(1, scale) * Math.max(1, scale)) / 1000000;
    const safeHeavyMediaCount = Math.max(0, Number(heavyMediaCount) || 0);
    const heavyBoost = safeHeavyMediaCount > 0
      ? Math.min(24000, Math.max(safeHeavyMediaCount >= 18 ? 1200 : 0, Math.round(safeHeavyMediaCount * 100)))
      : 0;
    let defaultTimeoutMs;
    if (totalMegaPixels <= 4) defaultTimeoutMs = 4200 + heavyBoost;
    else if (totalMegaPixels <= 8) defaultTimeoutMs = 5600 + heavyBoost;
    else if (totalMegaPixels <= 14) defaultTimeoutMs = 7200 + heavyBoost;
    else if (totalMegaPixels <= 22) defaultTimeoutMs = 9000 + heavyBoost;
    else if (totalMegaPixels <= 32) defaultTimeoutMs = 10800 + heavyBoost;
    else {
      const tierCap = deviceTier === 'phone' ? 14000 : (deviceTier === 'tablet' ? 15500 : 14500);
      defaultTimeoutMs = tierCap + heavyBoost;
    }
    return applyCaptureRenderTimeoutOverride(defaultTimeoutMs);
  };

  const withRenderTimeout = async (promise, timeoutMs, cancelPromise = null) => {
    let timer = 0;
    try {
      const raceTasks = [
        promise,
        new Promise((_, reject) => {
          timer = window.setTimeout(() => {
            reject(new Error(`render-timeout-${timeoutMs}`));
          }, timeoutMs);
        })
      ];
      if (cancelPromise) {
        raceTasks.push(cancelPromise.then(() => {
          throw new Error('export-cancelled');
        }));
      }
      return await Promise.race(raceTasks);
    } finally {
      if (timer) {
        clearTimeout(timer);
      }
    }
  };

  const waitPendingCardCaptureRenderTask = async (maxWaitMs = 0) => {
    const pending = pendingCardCaptureRenderTask;
    if (!pending) return true;
    if (!(maxWaitMs > 0)) {
      try {
        await pending;
        return true;
      } catch (_) {
        // Ignore previous render failure; caller handles current retry policy.
        return true;
      }
    }
    try {
      const settled = await Promise.race([
        pending.then(() => true).catch(() => true),
        new Promise((resolve) => {
          window.setTimeout(() => resolve(false), maxWaitMs);
        })
      ]);
      return !!settled;
    } catch (_) {
      // Ignore previous render failure; caller handles current retry policy.
      return true;
    }
  };

  const trackCardCaptureRenderTask = (taskPromise) => {
    const tracked = Promise.resolve(taskPromise).finally(() => {
      if (pendingCardCaptureRenderTask === tracked) {
        pendingCardCaptureRenderTask = null;
      }
    });
    pendingCardCaptureRenderTask = tracked;
    return tracked;
  };

  const forceReleaseCardCaptureRenderTask = () => {
    pendingCardCaptureRenderTask = null;
  };

  const preloadSingleImageUrlForCapture = (url, timeoutMs = 7000) => new Promise((resolve) => {
    const src = String(url || '').trim();
    if (!src) {
      resolve(false);
      return;
    }
    let done = false;
    let timer = 0;
    const img = new Image();
    const finish = (ok) => {
      if (done) return;
      done = true;
      if (timer) clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      resolve(!!ok);
    };
    img.onload = () => finish(true);
    img.onerror = () => finish(false);
    try {
      img.decoding = 'async';
      img.loading = 'eager';
      img.crossOrigin = 'anonymous';
      img.referrerPolicy = 'no-referrer';
    } catch (_) {
      // Ignore unsupported attributes.
    }
    timer = window.setTimeout(() => finish(false), timeoutMs);
    img.src = src;
  });

  const preloadImageUrlsForCapture = async (rootEl, options = {}) => {
    if (!(rootEl instanceof HTMLElement)) return;
    const maxImages = Number(options?.maxImages || 0) > 0 ? Number(options.maxImages) : 260;
    const concurrency = Number(options?.concurrency || 0) > 0 ? Number(options.concurrency) : 8;
    const timeoutMs = Number(options?.timeoutMs || 0) > 0 ? Number(options.timeoutMs) : 7000;
    const srcList = Array.from(rootEl.querySelectorAll('img'))
      .filter(imgEl => !options.skipImages?.has(imgEl))
      .filter(imgEl => !(imgEl.complete && imgEl.naturalWidth > 0) && imgEl.dataset.failed !== '1')
      .map((imgEl) => String(imgEl?.currentSrc || imgEl?.getAttribute('src') || '').trim())
      .filter(src => src && !/^(?:blob|data):/i.test(src));
    const urls = [...new Set(srcList)].slice(0, maxImages);
    if (!urls.length) return;

    let cursor = 0;
    const workers = Array.from({ length: Math.min(concurrency, urls.length) }, async () => {
      while (cursor < urls.length && !options.isCancelled?.()) {
        const idx = cursor;
        cursor += 1;
        await preloadSingleImageUrlForCapture(urls[idx], timeoutMs);
      }
    });
    await Promise.allSettled(workers);
  };

  const buildCapturePixelRatioPlan = (deviceTier) => {
    const target = 2;
    const ladder = deviceTier === 'desktop'
      ? [target, 1]
      : [target, 1];
    const seen = new Set();
    return applyCaptureScaleLimit(ladder.filter((value) => {
      const key = String(value);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }));
  };

  const CAPTURE_IMAGE_PLACEHOLDER = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';

  const isEventLikeCaptureError = (error) => {
    if (typeof Event !== 'undefined' && error instanceof Event) return true;
    const raw = String(error?.message || error || '').trim().toLowerCase();
    return raw === '[object event]' || raw.includes('event');
  };

  return {
    waitPendingCardCaptureRenderTask,
    forceReleaseCardCaptureRenderTask,
    getCaptureDeviceTier,
    preloadImageUrlsForCapture,
    countHeavyMediaNodes,
    buildCapturePixelRatioPlan,
    computeRenderTimeoutMs,
    trackCardCaptureRenderTask,
    CAPTURE_IMAGE_PLACEHOLDER,
    withRenderTimeout,
    isEventLikeCaptureError,
  };
}
