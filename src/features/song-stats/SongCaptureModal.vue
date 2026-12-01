<template>
  <UiSurfaceTransition kind="dialog">
    <div
      v-if="screenshotModalVisible"
      data-feature-view="song-capture-modal"
      data-feature-page="songs"
      class="song-screenshot-modal-mask"
      @click.self="closeScreenshotModal"
    >
      <div class="song-screenshot-modal ui-motion-dialog-panel" :class="`is-${screenshotModalState}`" role="status" aria-live="polite">
        <UiCaptureStatusPanel
          legacy-class-prefix="song-screenshot-modal"
          :state="screenshotModalState"
          :title="screenshotModalTitle"
          :message="screenshotModalMessage"
          :details="screenshotModalDetails"
          :can-cancel="canCancel"
          :can-retry="canRetry"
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
  canCancel: Boolean,
  canRetry: Boolean,
  forceCancelScreenshotExport: Function,
  retryScreenshotExport: Function,
  closeScreenshotModal: Function
});
</script>
