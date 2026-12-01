export function isWebKitCapture(element) {
  const agent = element.ownerDocument.defaultView.navigator.userAgent;
  return /AppleWebKit/.test(agent) && (/iPhone|iPad|iPod/.test(agent) || !/Chrome|Chromium|Edg/.test(agent));
}

export { isWebKitCapture as shouldSplitCapture };

const yieldSectionFrame = element => new Promise(resolve => {
  const view = element.ownerDocument?.defaultView;
  if (view?.requestAnimationFrame && element.ownerDocument.visibilityState !== 'hidden') view.requestAnimationFrame(resolve);
  else setTimeout(resolve, 0);
});

/** Render independently positioned sections without serializing their assets together. */
export async function renderCaptureSections(element, options, sections, renderToCanvas, isCancelled, onSectionProgress) {
  const checkCancelled = () => {
    if (isCancelled()) throw new Error('export-cancelled');
  };
  checkCancelled();
  if (!sections.length) {
    const canvas = await renderToCanvas(element, options);
    if (!isCancelled()) return canvas;
    if (canvas) canvas.width = canvas.height = 0;
    checkCancelled();
  }

  const rootRect = element.getBoundingClientRect();
  const validSections = sections.map(section => ({ section, rect: section.getBoundingClientRect() }))
    .filter(({ rect }) => rect.width && rect.height);
  const excluded = new Set(sections);
  const canvas = await renderToCanvas(element, {
    ...options,
    filter: node => !excluded.has(node) && (!options.filter || options.filter(node))
  });
  try {
    checkCancelled();
    const context = canvas.getContext('2d');
    if (!context) throw Object.assign(new Error('Export canvas context is unavailable'), { code: 'canvas-allocation' });
    const scaleX = canvas.width / options.width;
    const scaleY = canvas.height / options.height;
    for (let index = 0; index < validSections.length; index += 1) {
      if (index > 0) await yieldSectionFrame(element);
      checkCancelled();
      if (typeof onSectionProgress === 'function') onSectionProgress({ index: index + 1, total: validSections.length });
      const { section, rect } = validSections[index];
      const width = Math.ceil(rect.width);
      const height = Math.ceil(rect.height);
      const left = Math.round((rect.left - rootRect.left) * scaleX);
      const top = Math.round((rect.top - rootRect.top) * scaleY);
      const targetWidth = Math.max(1, Math.round((rect.right - rootRect.left) * scaleX) - left);
      const targetHeight = Math.max(1, Math.round((rect.bottom - rootRect.top) * scaleY) - top);
      const sectionCanvas = await renderToCanvas(section, {
        ...options,
        backgroundColor: undefined,
        width,
        height,
        canvasWidth: targetWidth,
        canvasHeight: targetHeight,
        pixelRatio: 1
      });
      try {
        checkCancelled();
        context.drawImage(sectionCanvas, left, top, targetWidth, targetHeight);
      } finally {
        sectionCanvas.width = sectionCanvas.height = 0;
      }
    }
    return canvas;
  } catch (error) {
    canvas.width = canvas.height = 0;
    throw error;
  }
}
