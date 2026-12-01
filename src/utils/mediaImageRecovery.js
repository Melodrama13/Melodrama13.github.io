import { createMediaImageRetryControls } from './mediaImageRetryControls.js';
import { setImageLoadingState } from './imageLoadingPresentation.js';

const RETRY_DELAYS = [600, 1800];
const REQUEST_TIMEOUT_MS = 15000;
const MAX_ATTEMPTS = 3;
const CAPTURE_REQUEST_TIMEOUT_MS = 10000;
const MAX_CAPTURE_ATTEMPTS = 2;
const DEFAULT_STALL_TIMEOUT_MS = 20000;
const deferredSource = image => image.getAttribute('data-media-src') || image.getAttribute('data-card-src');
const hasImagePixels = image => image.complete && image.naturalWidth > 0;
const captureImageError = (code, message, imageResult) => Object.assign(new Error(message), { code, imageResult });
const captureFailedSources = (sources, failedImages) => [...new Set(failedImages.map(image => new URL(sources.get(image), document.baseURI).pathname))];
const captureResult = (sources, failedImages, timedOut, began) => ({
  total: sources.size,
  ready: sources.size - failedImages.length,
  failed: failedImages.length,
  timedOut,
  elapsedMs: Math.max(0, performance.now() - began),
  failedSources: captureFailedSources(sources, failedImages),
  failedImages
});
const checkCaptureResult = (result, allowPartialFailure) => {
  if (allowPartialFailure && result.total && !result.ready) {
    throw captureImageError('image-all-failed', '导出图片全部加载失败', result);
  }
  if (!allowPartialFailure && result.timedOut) {
    throw captureImageError('image-load-timeout', '图片加载超时，请稍后重试', result);
  }
  return result;
};

export const getMediaImageSource = image => {
  const source = image.getAttribute('src') || image.currentSrc || '';
  return source.startsWith('blob:') ? image.getAttribute('data-media-source') || source : deferredSource(image) || source;
};

export const isMediaImageUrl = source => {
  try { return /\/(?:cards|songs)\/[^?#]+\.(?:webp|png|jpe?g|avif)$/i.test(new URL(source, document.baseURI).pathname); }
  catch { return false; }
};

/** Shared card/jacket recovery; HTTP remains the cache, blobs only own display bytes. */
export function createMediaImageRecovery(getRoot) {
  const images = new Map(), resources = new Map(), recovered = new Map(), objectUrls = new Map();
  const captureTargets = new Map(), pausedRoots = new Set();
  const retryControls = createMediaImageRetryControls(retryImage);
  let running = false, active = 0, timer = 0, schedulePending = false, observer, mutations;
  const canRun = () => running && document.visibilityState !== 'hidden' && navigator.onLine !== false;
  const limit = () => window.matchMedia?.('(hover: none) and (pointer: coarse)')?.matches ? (captureTargets.size ? 6 : 4) : 16;
  const hasAttempts = resource => resource.captureAttempts === undefined
    ? resource.attempts < MAX_ATTEMPTS : resource.captureAttempts < MAX_CAPTURE_ATTEMPTS;
  const paused = image => [...pausedRoots].some(root => root.contains(image));
  const current = state => state.image.isConnected && getRoot()?.contains(state.image) && !paused(state.image)
    && state.image.getAttribute('src') === state.requestedSrc;
  const nearViewport = image => {
    let rect = image.getBoundingClientRect();
    if (!rect.width || !rect.height) rect = image.parentElement?.getBoundingClientRect() || rect;
    return rect.width > 0 && rect.height > 0 && rect.bottom >= -160 && rect.top <= innerHeight + 160
      && rect.right >= -160 && rect.left <= innerWidth + 160;
  };
  const requested = state => current(state) && (captureTargets.has(state.image) || nearViewport(state.image));
  const holder = image => image.closest('.song-jacket-media, .song-tooltip-jacket-wrap, .card-tooltip-jacket-item');
  const markFailed = image => {
    setImageLoadingState(image, 'error');
    image.dataset.loaded = '1'; image.dataset.failed = '1'; image.style.visibility = 'hidden';
    holder(image)?.classList.add('is-failed');
    if (running && getRoot()?.contains(image) && !paused(image)) retryControls.show(image, getMediaImageSource(image));
  };
  const markLoaded = image => {
    image.dataset.loaded = '1'; delete image.dataset.failed;
    image.style.visibility = ''; image.style.display = '';
    holder(image)?.classList.remove('is-failed');
    retryControls.clear(image);
  };
  const releaseImage = (image, restoreSource = false) => {
    const asset = recovered.get(image);
    if (!asset) return;
    recovered.delete(image);
    // Detached/KeepAlive nodes must never retain a revoked object URL.
    if (restoreSource && image.getAttribute('src') === asset.url) {
      if (deferredSource(image)) image.removeAttribute('src');
      else image.setAttribute('src', asset.source);
    }
    const refs = (objectUrls.get(asset.url) || 1) - 1;
    if (refs > 0) objectUrls.set(asset.url, refs);
    else { objectUrls.delete(asset.url); URL.revokeObjectURL(asset.url); }
  };
  const releaseRequest = (resource, completed = false) => {
    for (const state of resource.images) if (!completed && resource.active && !(state.image.complete && state.image.naturalWidth > 0)) {
      setImageLoadingState(state.image, state.image.dataset.failed === '1' ? 'error' : 'pending');
    }
    clearTimeout(resource.timeout); resource.timeout = 0;
    resource.controller?.abort(); resource.controller = null;
    if (resource.active) active--;
    resource.active = false;
  };
  const forget = image => {
    const state = images.get(image);
    if (!state) return;
    if (!(image.complete && image.naturalWidth > 0)) setImageLoadingState(image, image.dataset.failed === '1' ? 'error' : 'pending');
    images.delete(image); observer?.unobserve(image);
    state.resource.images.delete(state);
    if (!state.resource.images.size) {
      releaseRequest(state.resource);
      if (resources.get(state.source) === state.resource) resources.delete(state.source);
    }
  };
  const collect = () => {
    for (const [image, state] of images) if (!current(state)) forget(image);
    for (const [image, asset] of recovered) {
      if (!getRoot()?.contains(image) || image.getAttribute('src') !== asset.url) releaseImage(image, true);
    }
    retryControls.collect((image, source) => getRoot()?.contains(image) && getMediaImageSource(image) === source);
  };
  const updateSchedule = () => {
    clearTimeout(timer); timer = 0; collect();
    if (!canRun() || active >= limit()) return;
    let next = Infinity;
    for (const resource of resources.values()) {
      if (!resource.active && hasAttempts(resource) && [...resource.images].some(requested)) next = Math.min(next, resource.retryAt);
    }
    if (Number.isFinite(next)) timer = window.setTimeout(pump, Math.max(0, next - performance.now()));
  };
  // A subtree insertion can register hundreds of images in one turn.
  const schedule = () => {
    if (!running || schedulePending) return;
    schedulePending = true;
    queueMicrotask(() => {
      schedulePending = false;
      if (running) updateSchedule();
    });
  };
  const setRequestTimeout = (resource, timeoutMs) => {
    clearTimeout(resource.timeout);
    const controller = resource.controller;
    const remaining = Math.max(0, timeoutMs - (performance.now() - resource.startedAt));
    resource.timeout = window.setTimeout(() => failedRequest(resource, controller, true), remaining);
  };
  const startCaptureBudget = resource => {
    if (resource.captureAttempts !== undefined) return;
    resource.captureAttempts = resource.active ? 1 : 0;
    if (resource.active) setRequestTimeout(resource, CAPTURE_REQUEST_TIMEOUT_MS);
    else if (resource.attempts >= MAX_ATTEMPTS) resource.retryAt = performance.now();
  };
  const register = (image, source, failed = false, deferred = false) => {
    if (!(image instanceof HTMLImageElement) || !getRoot()?.contains(image) || paused(image) || !isMediaImageUrl(source)) return;
    source = new URL(source, document.baseURI).href;
    const previous = images.get(image);
    if (previous?.source === source && current(previous)) {
      if (captureTargets.has(image)) startCaptureBudget(previous.resource);
      return;
    }
    forget(image);
    if (deferred) {
      image.removeAttribute('src'); releaseImage(image); delete image.dataset.loaded;
      if (!failed) delete image.dataset.failed;
    }
    let resource = resources.get(source);
    if (!resource) {
      resource = { source, images: new Set(), attempts: failed ? 1 : 0, retryAt: performance.now() + (failed ? RETRY_DELAYS[0] : 0), active: false };
      resources.set(source, resource);
    } else if (resource.attempts >= MAX_ATTEMPTS) {
      // A newly opened view gets a new, bounded opportunity to recover.
      resource.attempts = 1; resource.retryAt = performance.now() + RETRY_DELAYS[0];
    }
    const state = { image, source, resource, requestedSrc: image.getAttribute('src') };
    if (captureTargets.has(image)) startCaptureBudget(resource);
    setImageLoadingState(image, resource.active ? 'loading' : failed ? 'error' : 'pending');
    resource.images.add(state); images.set(image, state); observer?.observe(image);
    schedule();
  };
  const handleError = image => {
    if (!(image instanceof HTMLImageElement)) return;
    const source = recovered.get(image)?.source || image.getAttribute('src');
    if (!isMediaImageUrl(source)) return;
    markFailed(image);
    if (running) register(image, source, true);
  };
  const handleLoad = image => {
    if (!(image instanceof HTMLImageElement) || !isMediaImageUrl(recovered.get(image)?.source || image.getAttribute('src'))) return;
    markLoaded(image); forget(image); schedule();
  };
  const registerNode = node => {
    if (!(node instanceof Element)) return;
    const candidates = node.matches('img') ? [node] : node.querySelectorAll('img');
    for (const image of candidates) {
      const source = deferredSource(image), asset = recovered.get(image);
      if (source) {
        const absolute = new URL(source, document.baseURI).href;
        if (asset?.source === absolute && image.getAttribute('src') === asset.url) continue;
        register(image, source, image.dataset.failed === '1', true);
      } else if (image.complete && image.naturalWidth === 0 && image.getAttribute('src')) handleError(image);
    }
  };
  const failedRequest = (resource, controller, timedOut = false) => {
    if (resource.controller !== controller) return;
    for (const state of resource.images) if (current(state)) markFailed(state.image);
    releaseRequest(resource);
    if (resource.captureAttempts !== undefined) resource.captureTimedOut = timedOut;
    resource.retryAt = performance.now() + RETRY_DELAYS[Math.min(1, resource.attempts - 1)];
    schedule();
  };
  function retryImage(image) {
    if (!canRun() || paused(image) || image.dataset.failed !== '1' || !getRoot()?.contains(image)) return;
    const source = getMediaImageSource(image);
    if (!isMediaImageUrl(source)) return;
    register(image, source, true);
    const resource = images.get(image)?.resource;
    if (!resource || resource.active) return;
    resource.attempts = 0; resource.forceReload = true; resource.retryAt = performance.now();
    for (const state of resource.images) if (current(state)) retryControls.setLoading(state.image);
    schedule();
  }
  function pump() {
    timer = 0; collect();
    if (!canRun()) return;
    for (const resource of resources.values()) {
      if (active >= limit()) break;
      if (resource.active || !hasAttempts(resource) || resource.retryAt > performance.now() || ![...resource.images].some(requested)) continue;
      const firstLoad = resource.attempts === 0 && !resource.forceReload;
      resource.attempts++;
      if (resource.captureAttempts !== undefined) resource.captureAttempts++;
      const controller = new AbortController();
      resource.controller = controller; resource.active = true; active++;
      resource.startedAt = performance.now();
      for (const state of resource.images) if (current(state)) {
        retryControls.setLoading(state.image);
        setImageLoadingState(state.image, 'loading');
      }
      setRequestTimeout(resource, resource.captureAttempts === undefined ? REQUEST_TIMEOUT_MS : CAPTURE_REQUEST_TIMEOUT_MS);
      let objectUrl;
      // Repair the original HTTP cache entry, rather than caching a random retry URL.
      void fetch(resource.source, { mode: 'cors', credentials: 'same-origin', cache: firstLoad ? 'default' : 'reload', signal: controller.signal })
        .then(response => {
          if (!response.ok || !/^image\//i.test(response.headers.get('content-type') || '')) throw new Error('media-image-response');
          return response.blob();
        })
        .then(async blob => {
          objectUrl = URL.createObjectURL(blob);
          const probe = new Image(); probe.decoding = 'async'; probe.src = objectUrl;
          await probe.decode();
          if (resource.controller !== controller) { URL.revokeObjectURL(objectUrl); return; }
          const targets = [...resource.images].filter(current);
          releaseRequest(resource, true); resources.delete(resource.source);
          if (!targets.length) URL.revokeObjectURL(objectUrl);
          else {
            objectUrls.set(objectUrl, targets.length);
            for (const state of targets) {
              releaseImage(state.image);
              recovered.set(state.image, { url: objectUrl, source: resource.source });
              state.image.setAttribute('data-media-source', resource.source);
              state.requestedSrc = objectUrl; markLoaded(state.image);
              state.image.loading = captureTargets.has(state.image) ? 'eager' : 'lazy';
              state.image.src = objectUrl;
            }
          }
          schedule();
        })
        .catch(() => {
          if (objectUrl && !objectUrls.has(objectUrl)) URL.revokeObjectURL(objectUrl);
          failedRequest(resource, controller);
        });
    }
    schedule();
  }
  const pauseRoot = root => { if (root) pausedRoots.add(root); collect(); schedule(); };
  const resume = event => {
    if (!canRun()) {
      for (const resource of resources.values()) if (resource.active) {
        releaseRequest(resource); resource.attempts = Math.max(0, resource.attempts - 1);
        if (resource.captureAttempts !== undefined) resource.captureAttempts = Math.max(0, resource.captureAttempts - 1);
      }
      return;
    }
    if (event?.type === 'pageshow' && !event.persisted) return;
    for (const resource of resources.values()) if (!resource.active && resource.attempts >= MAX_ATTEMPTS) {
      resource.attempts = 1; resource.retryAt = performance.now() + RETRY_DELAYS[0];
    }
    registerNode(getRoot()); schedule();
  };
  const resumeRoot = root => {
    if (root) pausedRoots.delete(root);
    start(); registerNode(root || getRoot()); schedule();
  };
  const disposeRoot = root => { pauseRoot(root); pausedRoots.delete(root); };
  const onError = event => handleError(event.target), onLoad = event => handleLoad(event.target);
  function start() {
    if (running) return;
    running = true;
    observer = typeof IntersectionObserver === 'undefined' ? null : new IntersectionObserver(schedule, { rootMargin: '160px' });
    if (typeof MutationObserver !== 'undefined' && getRoot()) {
      mutations = new MutationObserver(records => {
        collect();
        for (const record of records) {
          if (record.type === 'attributes') registerNode(record.target);
          else for (const node of record.addedNodes) registerNode(node);
        }
        schedule();
      });
      mutations.observe(getRoot(), { subtree: true, childList: true, attributes: true, attributeFilter: ['src', 'data-card-src', 'data-media-src'] });
    }
    getRoot()?.addEventListener('error', onError, true); getRoot()?.addEventListener('load', onLoad, true);
    getRoot()?.addEventListener('click', retryControls.handleActivation, true);
    getRoot()?.addEventListener('keydown', retryControls.handleActivation, true);
    window.addEventListener('online', resume); window.addEventListener('offline', resume); window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', resume);
    registerNode(getRoot());
  }
  const prepareForCapture = async (roots, cancelContext, options = {}) => {
    const { allowPartialFailure = false, onProgress, stallTimeoutMs = DEFAULT_STALL_TIMEOUT_MS } = options;
    const began = performance.now();
    start();
    const sources = new Map();
    for (const root of Array.isArray(roots) ? roots : [roots]) {
      if (!(root instanceof Element)) continue;
      for (const image of root.matches('img') ? [root] : root.querySelectorAll('img')) {
        const source = getMediaImageSource(image);
        if (!sources.has(image) && isMediaImageUrl(source)) sources.set(image, source);
      }
    }
    const pendingInitial = [...sources.keys()].filter(image => !hasImagePixels(image)).length;
    const maxTotalWaitMs = options.maxTotalWaitMs ?? Math.min(120000, Math.max(45000, 30000 + pendingInitial * 220));
    const total = sources.size;
    const captured = [];
    try {
      for (const [image, source] of sources) {
        if (hasImagePixels(image)) continue;
        const target = captureTargets.get(image);
        if (target) target.count++;
        else captureTargets.set(image, { count: 1, loading: image.getAttribute('loading') });
        captured.push(image);
        register(image, source, image.dataset.failed === '1', true);
        if (image.getAttribute('src')?.startsWith('blob:')) image.loading = 'eager';
      }
      schedule();
      let lastProgressAt = began;
      let previousReady = -1;
      let previousFailed = -1;
      while (true) {
        if (cancelContext?.isCancelled?.() || !running) throw new Error('export-cancelled');
        const failedImages = [];
        const pendingImages = [];
        let timedOut = false;
        for (const image of sources.keys()) {
          if (hasImagePixels(image)) continue;
          const resource = images.get(image)?.resource;
          const awaitingBlob = !image.complete && image.getAttribute('src')?.startsWith('blob:');
          const awaitingRequest = resource && resources.get(resource.source) === resource && (resource.active || hasAttempts(resource));
          if (awaitingBlob || awaitingRequest) pendingImages.push(image);
          else {
            failedImages.push(image);
            timedOut ||= Boolean(resource?.captureTimedOut);
          }
        }
        const now = performance.now();
        const ready = total - failedImages.length - pendingImages.length;
        if (ready + failedImages.length > previousReady + previousFailed) lastProgressAt = now;
        const nextDeadline = Math.min(lastProgressAt + stallTimeoutMs, began + maxTotalWaitMs);
        const stalled = pendingImages.length > 0 && now >= nextDeadline;
        if (stalled) failedImages.push(...pendingImages.splice(0));
        const failed = failedImages.length;
        const pending = pendingImages.length;
        if ((ready !== previousReady || failed !== previousFailed) && typeof onProgress === 'function') {
          onProgress({ total, ready, failed, pending, failedSources: captureFailedSources(sources, failedImages) });
        }
        if (!pending) return checkCaptureResult(captureResult(sources, failedImages, stalled || timedOut, began), allowPartialFailure);
        previousReady = ready;
        previousFailed = failed;
        await new Promise(resolve => window.setTimeout(resolve, Math.min(80, Math.max(0, nextDeadline - performance.now()))));
      }
    } finally {
      for (const image of captured) {
        const target = captureTargets.get(image);
        if (--target.count) continue;
        captureTargets.delete(image);
        const { loading } = target;
        if (loading === null) image.removeAttribute('loading');
        else image.setAttribute('loading', loading);
      }
      for (const resource of resources.values()) {
        if (resource.captureAttempts === undefined || [...resource.images].some(state => captureTargets.has(state.image))) continue;
        resource.captureAttempts = undefined;
        resource.captureTimedOut = undefined;
        if (!resource.active) continue;
        if ([...resource.images].some(requested)) setRequestTimeout(resource, REQUEST_TIMEOUT_MS);
        else {
          releaseRequest(resource);
          resource.attempts = Math.max(0, resource.attempts - 1);
        }
      }
      schedule();
    }
  };
  const loadForCanvas = async (source, cancelContext, options = {}) => {
    const began = performance.now();
    const batch = Array.isArray(source);
    const urls = [...new Set(batch ? source : [source])].filter(isMediaImageUrl);
    const root = getRoot();
    const canvasImages = new Map();
    if (!urls.length || !root) return batch ? { ...captureResult(new Map(), [], false, began), images: canvasImages } : null;
    const host = document.createElement('div');
    host.setAttribute('data-media-capture', '');
    host.setAttribute('data-html2canvas-ignore', 'true');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-100000px;top:0;width:1px;height:1px;overflow:hidden;pointer-events:none;visibility:hidden';
    const sources = new Map();
    for (const url of urls) {
      const image = new Image();
      image.width = image.height = 1;
      image.loading = 'lazy'; image.decoding = 'async'; image.crossOrigin = 'anonymous';
      image.setAttribute('data-media-src', url);
      sources.set(image, url);
      host.append(image);
    }
    root.append(host);
    try {
      const result = await prepareForCapture(host, cancelContext, options);
      const failedImages = new Set(result.failedImages);
      // A decoded canvas-only copy owns its pixels after the temporary display
      // URL is released. No hidden DOM or persistent blob URL cache is retained.
      await Promise.all([...sources].map(async ([image, url]) => {
        if (failedImages.has(image)) return;
        const decoded = new Image(); decoded.crossOrigin = 'anonymous'; decoded.src = image.src;
        try {
          await decoded.decode();
          canvasImages.set(url, decoded);
        } catch (error) {
          if (!batch) throw error;
          failedImages.add(image);
        }
      }));
      if (cancelContext?.isCancelled?.()) throw new Error('export-cancelled');
      if (!batch) return canvasImages.get(source) ?? null;
      const decodedResult = captureResult(sources, [...failedImages], result.timedOut, began);
      if (decodedResult.failed !== result.failed && typeof options.onProgress === 'function') {
        options.onProgress({ total: decodedResult.total, ready: decodedResult.ready, failed: decodedResult.failed, pending: 0, failedSources: decodedResult.failedSources });
      }
      return { ...checkCaptureResult(decodedResult, options.allowPartialFailure), images: canvasImages };
    } finally { host.remove(); collect(); }
  };
  const stop = () => {
    running = false; clearTimeout(timer);
    for (const image of [...images.keys()]) forget(image);
    observer?.disconnect(); mutations?.disconnect(); observer = mutations = null;
    getRoot()?.removeEventListener('error', onError, true); getRoot()?.removeEventListener('load', onLoad, true);
    getRoot()?.removeEventListener('click', retryControls.handleActivation, true);
    getRoot()?.removeEventListener('keydown', retryControls.handleActivation, true);
    retryControls.dispose();
    window.removeEventListener('online', resume); window.removeEventListener('offline', resume); window.removeEventListener('pageshow', resume);
    document.removeEventListener('visibilitychange', resume);
  };
  const dispose = () => {
    stop();
    for (const image of [...recovered.keys()]) releaseImage(image, true);
    pausedRoots.clear();
  };
  return { start, stop, dispose, pauseRoot, resumeRoot, disposeRoot, handleLoad, handleError, prepareForCapture, loadForCanvas };
}

let siteRecovery;
export const getSiteMediaRecovery = fallbackRoot => {
  if (!siteRecovery) siteRecovery = createMediaImageRecovery(() => document.getElementById('app') || fallbackRoot?.());
  return siteRecovery;
};
export const mediaImagePlugin = {
  install(app) {
    const recovery = getSiteMediaRecovery(); recovery.start();
    app.onUnmount(() => { recovery.dispose(); siteRecovery = undefined; });
  }
};
