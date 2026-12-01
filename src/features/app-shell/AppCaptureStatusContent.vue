<template>
<div data-feature-view="app-capture-status-content" data-feature-page="app" class="app-screenshot-modal ui-motion-dialog-panel ui-liquid-glass ui-liquid-glass--modal" :class="`is-${screenshotExportModalState}`" role="status" aria-live="polite">
  <UiCaptureStatusPanel
    :state="screenshotExportModalState"
    :title="screenshotExportModalTitle"
    :message="screenshotExportModalMessage"
    :details="screenshotExportModalDetails"
    :can-retry="!!screenshotExportModalRetryTask"
    :can-cancel="!!screenshotExportModalCancelTask"
    legacy-class-prefix="app-screenshot-modal"
    @cancel="forceCancelScreenshotExport"
    @retry="retryScreenshotExport"
    @close="closeScreenshotExportModal"
  />
</div>
</template>

<script setup>
import UiCaptureStatusPanel from '../../components/ui/UiCaptureStatusPanel.vue';

const props = defineProps({
  historyCapture: { type: Object, required: true },
});
const {
  screenshotExportModalState, screenshotExportModalTitle, screenshotExportModalMessage,
  screenshotExportModalDetails, screenshotExportModalCancelTask, screenshotExportModalRetryTask,
  forceCancelScreenshotExport, retryScreenshotExport, closeScreenshotExportModal
} = props.historyCapture;
</script>
