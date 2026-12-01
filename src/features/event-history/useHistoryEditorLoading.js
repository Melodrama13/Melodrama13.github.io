import { ref, shallowRef, markRaw } from 'vue';
import { createRetryableModuleImporter } from '../../services/lazyModuleRecovery.js';

/** Lazy editor resource belongs to one history page; rejected imports remain retryable. */
export function useHistoryEditorLoading(importEditor = createRetryableModuleImporter('predictionEditor', () => import('../../components/PredictEditor.vue'))) {
  const editorComponent = shallowRef(null);
  const isEditorLoading = ref(false);
  const editorLoadError = ref('');
  let pendingImport = null;
  let loadRequestVersion = 0;
  let cancelScheduledPreload = null;

  const loadEditor = () => {
    if (editorComponent.value) return editorComponent.value;
    if (!pendingImport) {
      pendingImport = importEditor().then(module => {
        if (!module.default) throw new Error('Prediction editor module has no component');
        editorComponent.value = markRaw(module.default);
        return editorComponent.value;
      }).catch(error => {
        pendingImport = null;
        throw error;
      });
    }
    return pendingImport;
  };

  const preloadEditor = async () => {
    try { await loadEditor(); } catch {
      // The click handler still owns feedback and retries.
    }
  };

  const cancelEditorPreload = () => {
    cancelScheduledPreload?.();
    cancelScheduledPreload = null;
  };

  const scheduleEditorPreload = () => {
    if (editorComponent.value || pendingImport || cancelScheduledPreload || navigator.connection?.saveData) return;
    const run = () => {
      cancelScheduledPreload = null;
      void preloadEditor();
    };
    // Give the history page's first render and data cache writes priority.
    const timer = window.setTimeout(() => {
      if (typeof window.requestIdleCallback !== 'function') {
        run();
        return;
      }
      const idle = window.requestIdleCallback(run, { timeout: 2000 });
      cancelScheduledPreload = () => window.cancelIdleCallback(idle);
    }, 1200);
    cancelScheduledPreload = () => window.clearTimeout(timer);
  };

  // Cancelling a page request dismisses its feedback; a useful download
  // can still finish and populate the resource cache for the next opening.
  const cancelEditorLoadRequest = () => {
    loadRequestVersion += 1;
    isEditorLoading.value = false;
    editorLoadError.value = '';
  };

  const ensureEditorLoaded = async () => {
    if (editorComponent.value) return editorComponent.value;
    cancelEditorPreload();
    const requestVersion = ++loadRequestVersion;
    isEditorLoading.value = true;
    editorLoadError.value = '';
    try {
      return await loadEditor();
    } catch (error) {
      if (requestVersion === loadRequestVersion) {
        editorLoadError.value = '预测编辑器加载失败，请重试。';
      }
      throw error;
    } finally {
      if (requestVersion === loadRequestVersion) isEditorLoading.value = false;
    }
  };

  return {
    editorComponent, isEditorLoading, editorLoadError, preloadEditor,
    scheduleEditorPreload, cancelEditorPreload, ensureEditorLoaded, cancelEditorLoadRequest
  };
}
