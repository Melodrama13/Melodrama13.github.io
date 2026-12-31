export const EXPORT_STATUS_EVENT = 'pjsk:export-status';

export const emitCaptureStatusEvent = ({
  scope = 'app',
  state = 'idle',
  title = '',
  message = '',
  details = null,
} = {}) => {
  const payload = {
    scope: String(scope || 'app'),
    state: String(state || 'idle'),
    title: String(title || ''),
    message: String(message || ''),
    partial: state === 'warning',
    stage: String(details?.stage || state || ''),
    timestamp: Date.now(),
  };
  if (typeof window !== 'undefined') {
    window.__pjskLastExportStatus = payload;
    if (typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent(EXPORT_STATUS_EVENT, { detail: payload }));
    }
  }
  return payload;
};
