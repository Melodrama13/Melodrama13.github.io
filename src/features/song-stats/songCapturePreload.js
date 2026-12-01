import { waitForCaptureAssetsReady } from '../../services/capture/captureAssetReadiness.js';

// Wait for pending DOM assets once. A new Image can repeat the browser's own request
// with different CORS credentials, and recovered URLs already point to local bytes.
export const preloadImageUrlsForCapture = (rootEl, { failedImages, ...options } = {}) => (
  waitForCaptureAssetsReady(rootEl, {
    ...options,
    filterImage: image => {
      if (failedImages?.has(image) || image.dataset.failed === '1') return false;
      const source = image.currentSrc || image.getAttribute('src') || '';
      return Boolean(source) && !/^(?:blob|data):/i.test(source);
    }
  })
);
