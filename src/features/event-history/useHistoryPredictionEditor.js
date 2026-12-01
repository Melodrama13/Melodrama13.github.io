import { ref, nextTick } from 'vue';
import { dismissTransientOverlays } from '../../ui/transientOverlays.js';

/** Prediction Editor owns its per-instance state and behavior.
 * Named peer ports are explicit, lazy references to preserve cross-feature initialization.
 * Dependencies: emit, deletePredictEvent, Tooltips, ProgressiveRender, PreviewSelections, Formatting, Navigation, PredictionEligibility.
 */
export function useHistoryPredictionEditor(ports) {
const isEditorOpen = ref(false);
let editorOpenRequest = 0;
let lastRequestedEditorEvent = null;

const cancelPendingEditorOpen = () => {
  editorOpenRequest += 1;
  lastRequestedEditorEvent = null;
  ports.editorLoading.cancelEditorLoadRequest();
};

const retryPredictEditor = () => {
  if (lastRequestedEditorEvent) void openPredictEditor(lastRequestedEditorEvent);
};

const currentEditingEvent = ref(null);

const lastFocusedEventId = ref(null);

const predictEditorRef = ref(null);

const predictSwitchSaveBtnRef = ref(null);

const predictSwitchDialog = ref({
  visible: false,
  currentEventKey: '',
  nextEventKey: ''
});

let pendingPredictSwitchResolve = null;
let predictSwitchReturnFocus = null;

const setPredictEditorEvent = (event) => {
  dismissTransientOverlays();
  const wasOpen = isEditorOpen.value;
  ports.tooltips.closeInlineTooltips();
  ports.progressiveRender.forceRenderEventRow(event.id);
  lastFocusedEventId.value = event.id;
  currentEditingEvent.value = event;
  ports.previewSelections.currentEditingSelectionNames.value = Array.isArray(event?.memberCards)
    ? [...new Set(event.memberCards.map((card) => ports.previewSelections.normalizeCharName(card?.Name)).filter((name) => !!ports.previewSelections.CHAR_MAP.value[name]))]
    : [];
  ports.previewSelections.currentEditingSelectionCards.value = Array.isArray(event?.memberCards)
    ? event.memberCards.map((card) => ({
      name: ports.previewSelections.normalizeCharName(card?.Name),
      rarity: String(card?.Rarity || '').trim(),
      attr: ports.formatting.normalizeEventHistoryAttribute(card?.Attribute),
      skillType: String(card?.Skill || '').trim().toLowerCase(),
      selectedUnit: String(card?.Affiliation || '').trim().toLowerCase()
    })).filter((card) => card.name && !!ports.previewSelections.CHAR_MAP.value[card.name])
    : [];
  const numericEventId = Number(event.id);
  ports.emit('sync-preview-event-id', Number.isFinite(numericEventId) ? numericEventId : null);
  if (wasOpen) return;
  ports.navigation.preserveAnchorWhileLayoutChanges(event.id, () => { isEditorOpen.value = true; }, true);
};

const resolvePredictSwitchDialog = (decision = 'cancel', { restoreFocus = true } = {}) => {
  const resolve = pendingPredictSwitchResolve;
  const returnFocus = predictSwitchReturnFocus;
  pendingPredictSwitchResolve = null;
  predictSwitchReturnFocus = null;
  predictSwitchDialog.value = {
    visible: false,
    currentEventKey: '',
    nextEventKey: ''
  };
  if (typeof resolve === 'function') resolve(decision);
  if (decision === 'cancel' && restoreFocus && returnFocus) {
    void nextTick(() => {
      if (!predictSwitchDialog.value.visible && returnFocus.isConnected && returnFocus.getClientRects().length) {
        returnFocus.focus({ preventScroll: true });
      }
    });
  }
};

const requestPredictSwitchDecision = (currentEventKey, nextEventKey) => new Promise((resolve) => {
  if (pendingPredictSwitchResolve) pendingPredictSwitchResolve('cancel');
  else predictSwitchReturnFocus = globalThis.document?.activeElement ?? null;
  pendingPredictSwitchResolve = resolve;
  predictSwitchDialog.value = {
    visible: true,
    currentEventKey,
    nextEventKey
  };
  nextTick(() => {
    if (pendingPredictSwitchResolve === resolve) predictSwitchSaveBtnRef.value?.focus?.({ preventScroll: true });
  });
});

const openPredictEditor = async (event) => {
  if (!ports.predictionEligibility.canOpenPredictEditor(event)) return false;

  const request = ++editorOpenRequest;
  lastRequestedEditorEvent = event;
  if (ports.tooltips.hasAnyInlineTooltipOpen()) {
    ports.tooltips.closeInlineTooltips();
    await nextTick();
    await new Promise((resolve) => requestAnimationFrame(resolve));
    if (request !== editorOpenRequest || !ports.predictionEligibility.canOpenPredictEditor(event)) return false;
  }
  try {
    await ports.editorLoading.ensureEditorLoaded();
  } catch (_) {
    return false;
  }
  if (request !== editorOpenRequest) return false;

  const nextEventKey = ports.formatting.normalizeEventId(event?.id);
  const currentEventKey = ports.formatting.normalizeEventId(currentEditingEvent.value?.id);
  if (isEditorOpen.value && nextEventKey === currentEventKey) return true;

  if (isEditorOpen.value) {
    const editor = predictEditorRef.value;
    const hasChanges = editor?.hasUnsavedChanges?.() === true;
    if (hasChanges) {
      const decision = await requestPredictSwitchDecision(currentEventKey, nextEventKey);
      if (request !== editorOpenRequest || decision === 'cancel') return false;
      if (decision === 'save') {
        const saved = editor?.saveForEventSwitch?.();
        if (saved !== true) return false;
      } else if (decision === 'discard') {
        editor?.discardDraftForEventSwitch?.();
      }
    } else {
      editor?.discardDraftForEventSwitch?.();
    }
  }

  setPredictEditorEvent(event);
  return true;
};

const handleEventRowClick = (event, domEvent = null) => {
  const target = domEvent?.target;
  if (target && typeof Element !== 'undefined' && target instanceof Element && target.closest('.avatar-container, .song-tooltip, .predict-delete-btn')) {
    return;
  }
  if (!ports.predictionEligibility.canOpenPredictEditor(event)) {
    ports.tooltips.closeInlineTooltips();
    return;
  }
  void openPredictEditor(event);
};

const handleCloseEditor = () => {
  cancelPendingEditorOpen();
  if (pendingPredictSwitchResolve) resolvePredictSwitchDialog('cancel', { restoreFocus: false });
  const anchorId = currentEditingEvent.value?.id || lastFocusedEventId.value;
  if (!anchorId) {
    isEditorOpen.value = false;
    ports.previewSelections.currentEditingSelectionNames.value = [];
    ports.previewSelections.currentEditingSelectionCards.value = [];
    return;
  }

  ports.navigation.preserveAnchorWhileLayoutChanges(anchorId, () => {
    isEditorOpen.value = false;
  }, false);
  ports.previewSelections.currentEditingSelectionNames.value = [];
  ports.previewSelections.currentEditingSelectionCards.value = [];
  ports.emit('sync-preview-event-id', null);
};

const removePredict = (event) => {
  if (!event || ports.predictionEligibility.getPredictStatus(event) !== 'predicted') return;
  const ok = confirm(`确定删除活动 #${event.id} 的预测吗？`);
  if (!ok) return;
  if (typeof ports.deletePredictEvent === 'function') {
    ports.deletePredictEvent(event.id);
  }
};


return {
  cancelPendingEditorOpen,
  retryPredictEditor,
  isEditorOpen,
  currentEditingEvent,
  predictEditorRef,
  predictSwitchSaveBtnRef,
  predictSwitchDialog,
  resolvePredictSwitchDialog,
  handleEventRowClick,
  handleCloseEditor,
  removePredict,
};
}
