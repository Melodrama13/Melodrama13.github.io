<template>
  <UiSurfaceTransition kind="dialog">
    <div
      v-if="screenshotModalVisible"
      data-feature-view="card-capture-status"
      data-feature-page="cards"
      class="screenshot-export-modal-mask"
      @click.self="closeScreenshotModal"
    >
      <div class="screenshot-export-modal ui-motion-dialog-panel" :class="`is-${screenshotModalState}`" role="status" aria-live="polite">
        <UiCaptureStatusPanel
          legacy-class-prefix="screenshot-export-modal"
          :state="screenshotModalState"
          :title="screenshotModalTitle"
          :message="screenshotModalMessage"
          :details="screenshotModalDetails"
          :can-retry="!!screenshotModalRetryTask && !isExportingPng"
          :can-cancel="!!screenshotModalCancelTask"
          @cancel="forceCancelScreenshotExport"
          @retry="retryScreenshotExport"
          @close="closeScreenshotModal"
        />
      </div>
    </div>
  </UiSurfaceTransition>
</template>

<script setup>
import UiSurfaceTransition from '../../components/ui/UiSurfaceTransition.vue';
import UiCaptureStatusPanel from '../../components/ui/UiCaptureStatusPanel.vue';

defineProps({
  screenshotModalVisible: Boolean,
  screenshotModalState: String,
  screenshotModalTitle: String,
  screenshotModalMessage: String,
  screenshotModalDetails: Object,
  screenshotModalRetryTask: Function,
  screenshotModalCancelTask: Function,
  isExportingPng: Boolean,
  forceCancelScreenshotExport: Function,
  retryScreenshotExport: Function,
  closeScreenshotModal: Function,
});
</script>
