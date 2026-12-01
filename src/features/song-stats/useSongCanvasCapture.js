import { renderCapturePng } from '../../services/capture/capturePng.js';
import { getMediaImageSource, getSiteMediaRecovery, isMediaImageUrl } from '../../utils/mediaImageRecovery.js';

/** Per-instance state owned by SongCanvasCapture. */
export function createSongCanvasCaptureState() {
const canvasExportImageCache = new Map();
return { canvasExportImageCache };
}

/** Explicit dependencies keep this feature instance isolated. Effects connect after page composition. */
export function useSongCanvasCapture({
  canvasExportImageCache,
  anotherVocalCards,
  getAnvoFillExportWidth,
  getAnvoFillMetricsForWidth,
  anvoMaxSongCount
}) {
const loadOrdinaryImage = (url, timeoutMs, cancelContext) => new Promise(resolve => {
    const img = new Image();
    let done = false;
    let timer;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      img.onload = null;
      img.onerror = null;
      if (!value) img.removeAttribute('src');
      resolve(value);
    };
    if (cancelContext?.isCancelled()) {
      finish(null);
      return;
    }
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    // A cross-origin image displayed without CORS can taint the export canvas.
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.decoding = 'async';
    img.loading = 'eager';
    timer = setTimeout(() => finish(null), timeoutMs);
    void cancelContext?.cancelPromise.then(() => finish(null));
    img.src = url;
});

const loadImageForCanvasExport = async (src, timeoutMs = 8000, cancelContext = null) => {
  const url = String(src || '').trim();
  if (!url) return null;
  const reusable = getDisplayedCanvasExportImages().get(url) || canvasExportImageCache.get(url);
  if (reusable) return reusable;
  const image = isMediaImageUrl(url)
    ? await getSiteMediaRecovery().loadForCanvas(url, cancelContext)
    : await loadOrdinaryImage(url, timeoutMs, cancelContext);
  if (image) canvasExportImageCache.set(url, image);
  return image;
};

const getDisplayedCanvasExportImages = () => {
  const images = new Map();
  const root = document.getElementById('panel-another-vocal');
  if (!(root instanceof HTMLElement)) return images;
  root.querySelectorAll('img').forEach((img) => {
    if (!(img instanceof HTMLImageElement) || !img.complete || img.naturalWidth <= 0) return;
    const url = String(img.currentSrc || img.getAttribute('src') || '').trim();
    if (!url) return;
    let isSameOrigin = true;
    try {
      const parsed = new URL(url, window.location.href);
      isSameOrigin = parsed.origin === window.location.origin
        || ['data:', 'blob:'].includes(parsed.protocol);
    } catch (_) {
      isSameOrigin = true;
    }
    if (isSameOrigin || img.crossOrigin === 'anonymous') {
      images.set(url, img);
      const source = getMediaImageSource(img);
      if (!source) return;
      images.set(source, img);
      const canonical = new URL(source, window.location.href);
      images.set(canonical.href, img);
      if (canonical.origin === window.location.origin) images.set(`${canonical.pathname}${canonical.search}${canonical.hash}`, img);
    }
  });
  return images;
};

const prepareCanvasImages = async (cards, cancelContext, onProgress) => {
  const urls = new Set();
  for (const card of cards) {
    if (card?.avatar) urls.add(card.avatar);
    for (const song of card?.songs || []) {
      if (song?.jacketUrl) urls.add(song.jacketUrl);
    }
  }

  const displayedImages = getDisplayedCanvasExportImages();
  const images = new Map();
  const mediaUrls = [];
  const ordinaryUrls = [];
  for (const url of urls) {
    const reusable = displayedImages.get(url) || canvasExportImageCache.get(url);
    if (reusable) images.set(url, reusable);
    else if (isMediaImageUrl(url)) mediaUrls.push(url);
    else ordinaryUrls.push(url);
  }

  const reused = images.size;
  let mediaProgress = { ready: 0, failed: 0, failedSources: [] };
  let ordinaryReady = 0;
  const ordinaryFailed = [];
  const notify = () => {
    if (cancelContext.isCancelled()) return;
    const ready = reused + mediaProgress.ready + ordinaryReady;
    const failed = mediaProgress.failed + ordinaryFailed.length;
    onProgress({
      total: urls.size,
      ready,
      failed,
      pending: urls.size - ready - failed,
      failedSources: [...mediaProgress.failedSources, ...ordinaryFailed]
    });
  };
  notify();

  const loadMedia = async () => {
    if (!mediaUrls.length) return;
    try {
      mediaProgress = await getSiteMediaRecovery().loadForCanvas(mediaUrls, cancelContext, {
        allowPartialFailure: true,
        onProgress: progress => {
          mediaProgress = progress;
          notify();
        }
      });
      for (const [url, image] of mediaProgress.images) {
        images.set(url, image);
        canvasExportImageCache.set(url, image);
      }
    } catch (error) {
      // A failed subset can still be drawn as placeholders if other images loaded.
      if (error?.code !== 'image-all-failed' || !error.imageResult) throw error;
      mediaProgress = error.imageResult;
    }
    notify();
  };
  await Promise.all([
    loadMedia(),
    ...ordinaryUrls.map(async url => {
      const image = await loadOrdinaryImage(url, 10000, cancelContext);
      if (cancelContext.isCancelled()) return;
      if (image) {
        images.set(url, image);
        canvasExportImageCache.set(url, image);
        ordinaryReady += 1;
      } else {
        ordinaryFailed.push(url);
      }
      notify();
    })
  ]);
  if (cancelContext.isCancelled()) throw new Error('export-cancelled');
  if (urls.size && !images.size) {
    throw Object.assign(new Error('所有导出图片均加载失败'), { code: 'image-all-failed' });
  }
  return images;
};

const drawCanvasRoundRectPath = (ctx, x, y, width, height, radius) => {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
};

const drawCanvasRoundedImage = (ctx, img, x, y, size, radius) => {
  if (!img) {
    drawCanvasRoundRectPath(ctx, x, y, size, size, radius);
    ctx.fillStyle = '#f1f5f9';
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('-', x + size / 2, y + size / 2);
    return;
  }

  const iw = img.naturalWidth || img.width || size;
  const ih = img.naturalHeight || img.height || size;
  const scale = Math.max(size / iw, size / ih);
  const sw = size / scale;
  const sh = size / scale;
  const sx = Math.max(0, (iw - sw) / 2);
  const sy = Math.max(0, (ih - sh) / 2);
  ctx.save();
  drawCanvasRoundRectPath(ctx, x, y, size, size, radius);
  ctx.clip();
  ctx.drawImage(img, sx, sy, sw, sh, x, y, size, size);
  ctx.restore();
};

const drawCanvasCircleImage = (ctx, img, cx, cy, radius) => {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img) {
    ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
  } else {
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();
};

const exportAnvoFillCanvasPng = async (title, { capture, cancelContext, showRendering, showEncoding }) => {
  const cards = anotherVocalCards.value || [];
  if (!cards.length) throw new Error('没有可导出的 Anvo 数据');
  const imageMap = await prepareCanvasImages(cards, cancelContext, capture.onImageProgress);
  capture.update({ stage: 'layout' });
  const width = getAnvoFillExportWidth();
  const metrics = getAnvoFillMetricsForWidth(width);
  const maxSongCount = Math.max(1, anvoMaxSongCount.value);
  const outerPad = 12;
  const titleHeight = 34;
  const cardTopPad = 4;
  const headHeight = Math.max(38, Math.min(48, metrics.size + 12));
  const rowHeight = metrics.size + metrics.dateHeight + metrics.gap + 2;
  const gridHeight = cardTopPad + headHeight + maxSongCount * rowHeight + 4;
  const height = outerPad * 2 + titleHeight + gridHeight;

  return renderCapturePng(async pixelScale => {
      await new Promise(resolve => {
        if (document.visibilityState === 'hidden') setTimeout(resolve, 0);
        else requestAnimationFrame(() => setTimeout(resolve, 0));
      });
      if (cancelContext.isCancelled()) throw new Error('export-cancelled');
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(width * pixelScale);
      canvas.height = Math.ceil(height * pixelScale);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      try {
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas context unavailable');
        ctx.scale(pixelScale, pixelScale);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);

        ctx.fillStyle = '#0f172a';
        ctx.font = '800 20px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(title || 'Anvo', outerPad, outerPad + titleHeight / 2);

        const gridX = outerPad;
        const gridY = outerPad + titleHeight;
        const gridWidth = width - outerPad * 2;
        const gap = metrics.columnGap;
        const columnWidth = (gridWidth - gap * Math.max(0, cards.length - 1)) / cards.length;
        const jacketSize = Math.max(10, Math.min(metrics.size, columnWidth - metrics.columnPadding * 2));

        cards.forEach((card, index) => {
          const x = gridX + index * (columnWidth + gap);
          const y = gridY;
          drawCanvasRoundRectPath(ctx, x, y, columnWidth, gridHeight, 5);
          ctx.fillStyle = card?.tint || '#ffffff';
          ctx.fill();
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
          ctx.lineWidth = 1;
          ctx.stroke();

          const centerX = x + columnWidth / 2;
          const avatarSize = Math.max(16, Math.min(28, jacketSize));
          drawCanvasCircleImage(ctx, imageMap.get(card?.avatar) || null, centerX, y + cardTopPad + avatarSize / 2, avatarSize / 2);

          ctx.fillStyle = '#475569';
          ctx.font = `800 ${Math.max(10, Math.min(16, jacketSize / 2.2))}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(card?.count ?? 0), centerX, y + cardTopPad + avatarSize + 12);

          let rowY = y + cardTopPad + headHeight;
          (card?.songs || []).forEach((song) => {
            const imgX = x + (columnWidth - jacketSize) / 2;
            drawCanvasRoundedImage(ctx, imageMap.get(song?.jacketUrl) || null, imgX, rowY, jacketSize, Math.min(6, jacketSize / 5));
            if (song?.releasedAtText) {
              ctx.fillStyle = '#334155';
              ctx.font = `700 ${Math.max(7, Math.min(10, metrics.dateHeight * 0.9))}px system-ui, sans-serif`;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'top';
              ctx.fillText(String(song.releasedAtText), centerX, rowY + jacketSize + 1, columnWidth - 2);
            }
            rowY += rowHeight;
          });
        });

        return canvas;
      } catch (error) {
        canvas.width = canvas.height = 0;
        throw error;
      }
  }, cancelContext.isCancelled, {
    onAttemptStart({ current, total, pixelRatio }) {
      capture.startAttempt({
        current, total, width, height, pixelRatio,
        canvasWidth: Math.ceil(width * pixelRatio),
        canvasHeight: Math.ceil(height * pixelRatio),
        engine: 'Canvas2D'
      });
      showRendering(current);
    },
    onAttemptEncoding() {
      capture.update({ stage: 'encoding' });
      showEncoding();
    },
    onAttemptError(error) {
      capture.attemptFailed(error);
    }
  });
};

return { loadImageForCanvasExport, getDisplayedCanvasExportImages, exportAnvoFillCanvasPng };
}
