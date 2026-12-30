import { runCaptureRenderAttempts } from './captureRenderAttempts.js';
import { applyCaptureScaleLimit } from '../singlePanelMode.js';

/** Encode and release the pixel buffer so a smaller attempt can reuse its memory. */
export async function encodeCapturePng(canvas, isCancelled = () => false) {
  try {
    if (isCancelled()) throw new Error('export-cancelled');
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    if (isCancelled()) throw new Error('export-cancelled');
    if (!blob) throw new Error('toBlob failed');
    return blob;
  } finally {
    canvas.width = canvas.height = 0;
  }
}

export function downloadCapturePng(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
/** Render full quality first, then retry at 1x if the browser cannot export it. */
export function renderCapturePng(render, isCancelled = () => false, {
  onAttemptStart, onAttemptEncoding, onAttemptError
} = {}) {
  const scales = applyCaptureScaleLimit([2, 1]);
  return runCaptureRenderAttempts({
    attemptCount: scales.length,
    prepareAttempt: index => {
      if (isCancelled()) throw new Error('export-cancelled');
      const pixelRatio = scales[index];
      onAttemptStart?.({ current: index + 1, total: scales.length, pixelRatio });
      return pixelRatio;
    },
    renderAttempt: render,
    finishAttempt: canvas => {
      onAttemptEncoding?.(canvas);
      return encodeCapturePng(canvas, isCancelled);
    },
    handleAttemptError: error => {
      onAttemptError?.(error);
      if (error?.name === 'SecurityError') throw error;
    }
  });
}
