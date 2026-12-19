<template>
<div data-feature-view="app-data-loading-indicator" data-feature-page="app"
        v-if="!isAppDataReady"
        class="app-data-loading"
        :class="{ 'is-failed': appDataLoadFailed }"
        role="status"
        aria-live="polite"
        :aria-label="appDataLoadFailed ? '数据加载失败，请检查网络后重试' : '数据加载中'"
      >
        <div v-if="!appDataLoadFailed" class="app-data-loader" aria-hidden="true">
          <span></span>
          <span></span>
          <span></span>
          <span></span>
          <span></span>
        </div>
        <div v-else class="app-data-loading-error">
          <span>数据加载失败，请检查网络后重试</span>
          <button type="button" class="pjsk-ui-action app-data-retry" @click="retryLoadPublicData">重新加载</button>
        </div>
      </div>
</template>

<script setup>
const props = defineProps({
  resourceLoading: { type: Object, required: true },
});
const { isAppDataReady, appDataLoadFailed, retryLoadPublicData } = props.resourceLoading;
</script>
