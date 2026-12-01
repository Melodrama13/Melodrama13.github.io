<template>
  <div class="ui-capture-status" :class="[stateClass, { 'is-inline': inline }]">
    <div class="ui-capture-status-head" :class="legacy('head')">
      <div class="ui-capture-status-heading" :class="legacy('head-main')">
        <span v-if="running" class="ui-capture-status-spinner" aria-hidden="true"></span>
        <span v-else class="ui-capture-status-dot" aria-hidden="true"></span>
        <strong class="ui-capture-status-title" :class="legacy('title')">{{ heading }}</strong>
      </div>
      <button
        v-if="running && canCancel"
        type="button"
        class="pjsk-ui-action pjsk-ui-btn-pill ui-capture-status-button ui-capture-status-cancel"
        :class="legacy('close-btn')"
        @click="$emit('cancel')"
      >取消</button>
    </div>

    <div v-if="running && details" class="ui-capture-status-progress">
      <div class="ui-capture-status-progress-line">
        <span class="ui-capture-status-progress-context">
          <span v-if="metrics.target" class="ui-capture-status-target" :title="metrics.target">{{ metrics.target }}</span>
          <span v-if="metrics.target && keyProgress" aria-hidden="true">·</span>
          <span v-if="keyProgress">{{ keyProgress }}</span>
        </span>
        <span class="ui-capture-status-progress-value" aria-live="off">{{ percent === null ? elapsed : percent + '%' }}</span>
      </div>
      <div
        class="ui-capture-status-track"
        role="progressbar"
        :aria-label="keyProgress || heading"
        :aria-valuenow="percent ?? undefined"
      >
        <div :class="{ 'is-indeterminate': percent === null }" :style="percent === null ? undefined : { width: percent + '%' }"></div>
      </div>
    </div>

    <p v-else-if="running && message" class="ui-capture-status-fallback">{{ message }}</p>

    <ul v-if="warnings.length" class="ui-capture-status-alert" aria-label="缺图提醒">
      <li v-for="warning in warnings" :key="warning">{{ warning }}</li>
    </ul>

    <div v-if="state === 'failed' && (details?.errorInfo || message)" class="ui-capture-status-error">
      <p>{{ details?.errorInfo?.reason || message }}</p>
      <p v-if="details?.errorInfo?.suggestion">{{ details.errorInfo.suggestion }}</p>
    </div>

    <p v-if="summary" class="ui-capture-status-summary" aria-live="off">{{ summary }}</p>

    <details v-if="terminal && details?.diagnosticText" class="ui-capture-status-diagnostic">
      <summary class="pjsk-ui-action">查看诊断详情</summary>
      <pre tabindex="0" aria-label="导出诊断报告">{{ details.diagnosticText }}</pre>
    </details>

    <div v-if="terminal" class="ui-capture-status-actions" :class="legacy('actions')">
      <button v-if="canRetry" type="button" class="pjsk-ui-action pjsk-ui-btn-pill ui-capture-status-button ui-capture-status-primary" :class="legacy('btn')" @click="$emit('retry')">{{ inline ? '重试' : '重新截图' }}</button>
      <button v-if="details?.diagnosticText" type="button" class="pjsk-ui-action pjsk-ui-btn-pill ui-capture-status-button" @click="copyDiagnostic">
        {{ copyFeedback || '复制诊断' }}
      </button>
      <button type="button" class="pjsk-ui-action pjsk-ui-btn-pill ui-capture-status-button" :class="legacy('btn')" @click="$emit('close')">关闭</button>
    </div>
  </div>
</template>

<script setup>
import { computed, onUnmounted, ref, watch } from 'vue';
import { formatCaptureMetrics } from '../../services/capture/captureDiagnostics.js';

const props = defineProps({
  state: { type: String, required: true },
  title: { type: String, default: '' },
  message: { type: String, default: '' },
  details: { type: Object, default: null },
  canRetry: Boolean,
  canCancel: Boolean,
  inline: Boolean,
  legacyClassPrefix: { type: String, default: '' }
});
defineEmits(['cancel', 'retry', 'close']);

const legacy = name => props.legacyClassPrefix ? props.legacyClassPrefix + '-' + name : undefined;
const running = computed(() => ['capturing', 'retrying', 'exporting'].includes(props.state));
const terminal = computed(() => props.state === 'warning' || props.state === 'failed');
const stateClass = computed(() => running.value ? 'is-running' : 'is-' + props.state);
const stages = {
  preparing: '正在准备图片',
  layout: '正在整理布局',
  rendering: '正在渲染画布',
  encoding: '正在生成 PNG'
};
const percent = computed(() => props.details?.progress?.percent ?? null);
const metrics = computed(() => props.details?.metrics || {});
const attempt = computed(() => metrics.value.attempt?.current || 1);
const heading = computed(() => {
  if (props.state === 'failed') return props.details?.errorInfo?.title || props.title || '导出失败';
  if (props.state === 'warning' || props.state === 'success') return '导出完成';
  if (props.details?.stage === 'rendering' && attempt.value > 1) return '正在降级重试';
  return stages[props.details?.stage] || props.title;
});
const now = ref(Date.now());
const copyFeedback = ref('');
const summaryValues = computed(() => {
  const { pixelRatio, elapsedMs, fileSizeBytes } = metrics.value;
  const startedAt = props.details?.startedAt;
  const liveElapsed = running.value && startedAt ? Math.max(elapsedMs ?? 0, now.value - startedAt) : elapsedMs;
  return Object.fromEntries(formatCaptureMetrics({ pixelRatio, elapsedMs: liveElapsed, fileSizeBytes }));
});
const elapsed = computed(() => summaryValues.value['耗时']);
const keyProgress = computed(() => {
  const { images, section, page } = metrics.value;
  if (props.details?.stage === 'preparing' && images?.total) {
    return '已处理 ' + (images.ready + images.failed) + '/' + images.total + ' 张';
  }
  if (props.details?.stage === 'rendering' && section) return '区块 ' + section.current + '/' + section.total;
  return page?.total > 1 ? '第 ' + page.current + '/' + page.total + ' 页' : '';
});
const warnings = computed(() => {
  if (props.state !== 'warning') return [];
  const failed = metrics.value.images?.failed;
  return failed ? ['有 ' + failed + ' 张图片未加载，已使用占位图。'] : props.details?.warnings || [];
});
const summary = computed(() => {
  const { '像素比': ratio, 'PNG 体积': size } = summaryValues.value;
  const { dimensions, page } = metrics.value;
  const duration = elapsed.value && '用时 ' + elapsed.value;
  const retry = attempt.value > 1 && '第 ' + (attempt.value - 1) + ' 次重试';
  if (running.value) {
    if (props.inline) return '';
    const resolution = dimensions?.canvasWidth && dimensions.canvasHeight
      ? dimensions.canvasWidth + '×' + dimensions.canvasHeight : '';
    return [ratio && '清晰度 ' + ratio, resolution, retry || (percent.value !== null && duration)].filter(Boolean).join(' · ');
  }
  if (props.state === 'failed') {
    return [props.details?.errorInfo && props.message, duration].filter(Boolean).join(' · ');
  }
  return [page?.total > 1 && page.total + ' 张 PNG', size, duration].filter(Boolean).join(' · ');
});

let elapsedTimer;
watch(running, active => {
  clearInterval(elapsedTimer);
  if (!active) return;
  now.value = Date.now();
  elapsedTimer = setInterval(() => { now.value = Date.now(); }, 1000);
}, { immediate: true });
onUnmounted(() => clearInterval(elapsedTimer));
watch(() => props.details?.diagnosticText, () => { copyFeedback.value = ''; });

const copyDiagnostic = async () => {
  const report = props.details?.diagnosticText;
  if (!report) return;
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(report);
      copied = true;
    }
  } catch {
    // Clipboard permissions vary by browser and page context.
  }
  if (!copied) {
    const activeElement = document.activeElement;
    const field = document.createElement('textarea');
    field.value = report;
    field.readOnly = true;
    Object.assign(field.style, { position: 'fixed', top: 0, left: '-9999px' });
    document.body.append(field);
    try {
      field.select();
      copied = document.execCommand('copy');
    } catch {
      copied = false;
    } finally {
      field.remove();
      activeElement?.focus();
    }
  }
  if (props.details?.diagnosticText === report) copyFeedback.value = copied ? '已复制' : '复制失败';
};
</script>

<style scoped>
.ui-capture-status {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.65rem;
  min-width: 0;
  max-height: min(75vh, calc(100dvh - 4rem));
  overflow: auto;
  padding: 0.25rem;
  color: var(--ui-capture-label, #172735);
  text-align: left;
  overflow-wrap: anywhere;
}

.ui-capture-status.is-inline {
  max-height: none;
  max-width: 48rem;
  gap: 0.4rem 0.8rem;
}

.ui-capture-status.is-inline:is(.is-success, .is-warning) {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
}

.ui-capture-status.is-inline .ui-capture-status-diagnostic[open] {
  flex-basis: 100%;
  min-width: 0;
}

.ui-capture-status-head,
.ui-capture-status-heading,
.ui-capture-status-progress-line,
.ui-capture-status-actions {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.ui-capture-status > .ui-capture-status-head,
.ui-capture-status-progress-line {
  justify-content: space-between;
}

.ui-capture-status-heading {
  min-width: 0;
}

.ui-capture-status-heading > .ui-capture-status-title {
  color: inherit;
  font-size: 1.04rem;
  font-weight: 700;
  line-height: 1.35;
}

.is-inline .ui-capture-status-heading > .ui-capture-status-title {
  font-size: 0.9rem;
}

.ui-capture-status > .ui-capture-status-actions {
  flex-wrap: wrap;
  justify-content: flex-start;
  margin: 0.15rem 0 0;
}

.ui-capture-status-spinner {
  box-sizing: border-box;
  width: 0.95rem;
  height: 0.95rem;
  flex: 0 0 auto;
  border: 2px solid var(--ui-capture-track, #d4e1e9);
  border-top-color: var(--ui-capture-progress, #176b68);
  border-radius: 50%;
  animation: ui-capture-spinner var(--ui-motion-spin-duration) linear infinite;
}

.ui-capture-status-dot {
  width: 0.5rem;
  height: 0.5rem;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--ui-capture-progress, #176b68);
}

.is-warning .ui-capture-status-dot {
  background: var(--ui-capture-warning-dot, #c18632);
}

.is-failed .ui-capture-status-dot {
  background: var(--ui-capture-failed-dot, #c95672);
}

.ui-capture-status-progress-line,
.ui-capture-status-summary,
.ui-capture-status-diagnostic,
.ui-capture-status-fallback {
  font-size: 0.82rem;
  line-height: 1.45;
  color: var(--ui-capture-muted, #3c4e5e);
}

.ui-capture-status-progress-value,
.ui-capture-status-summary {
  font-variant-numeric: tabular-nums;
}

.ui-capture-status-summary {
  color: var(--ui-capture-meta, #435564);
  font-size: 0.79rem;
}

.ui-capture-status-progress-value {
  flex: 0 0 auto;
}

.ui-capture-status-progress-context {
  display: flex;
  align-items: baseline;
  gap: 0.3em;
  min-width: 0;
  white-space: nowrap;
}

.ui-capture-status-target {
  overflow: hidden;
  text-overflow: ellipsis;
}

.ui-capture-status-track {
  height: 0.35rem;
  margin-top: 0.4rem;
  overflow: hidden;
  border-radius: var(--ui-control-radius-pill);
  background: var(--ui-capture-track, #d4e1e9);
}

.ui-capture-status-track > div {
  height: 100%;
  border-radius: inherit;
  background: var(--ui-capture-progress, #176b68);
  transition: width var(--ui-motion-feedback);
}

.ui-capture-status-track > .is-indeterminate {
  width: 36%;
  animation: ui-capture-loader var(--ui-motion-image-shimmer-duration) ease-in-out infinite alternate;
}

.ui-capture-status-summary,
.ui-capture-status-fallback,
.ui-capture-status-error > p,
.ui-capture-status-diagnostic > pre {
  margin: 0;
}

.ui-capture-status-alert {
  margin: 0;
  padding: 0.45rem 0.65rem;
  list-style: none;
  border: 1px solid var(--ui-capture-warning-border, rgba(166, 100, 20, 0.27));
  border-radius: 0.65rem;
  background: var(--ui-capture-warning-fill, rgba(245, 158, 11, 0.12));
  color: var(--ui-capture-warning-label, #67410d);
  font-size: 0.87rem;
  line-height: 1.45;
}

.ui-capture-status-error {
  display: grid;
  gap: 0.3rem;
  padding: 0.65rem 0.8rem;
  border: 1px solid var(--ui-capture-failed-border, rgba(185, 28, 65, 0.24));
  border-radius: 0.65rem;
  background: var(--ui-capture-failed-fill, rgba(185, 28, 65, 0.07));
  font-size: 0.9rem;
  line-height: 1.5;
}

.ui-capture-status-error > p:first-child {
  font-weight: 650;
}

.ui-capture-status-error > p + p {
  color: var(--ui-capture-muted, #3c4e5e);
  font-size: 0.82rem;
}

.is-failed .ui-capture-status-diagnostic {
  padding-block-start: 0.35rem;
  border-block-start: 1px solid var(--ui-capture-border, #bacbd6);
}

.ui-capture-status-diagnostic > summary {
  width: fit-content;
  max-width: 100%;
  padding: 0.2rem 0;
  border-radius: 0.25rem;
  cursor: pointer;
}

.ui-capture-status-diagnostic > pre {
  max-height: 12rem;
  overflow: auto;
  margin-top: 0.35rem;
  padding: 0.55rem 0.7rem;
  border: 1px solid var(--ui-capture-border, #bacbd6);
  border-radius: 0.6rem;
  background: var(--ui-capture-fill, rgba(255, 255, 255, 0.42));
  font: 0.78rem/1.45 ui-monospace, Consolas, monospace;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.ui-capture-status-diagnostic > pre:focus-visible {
  outline: var(--ui-control-focus-width) solid var(--ui-control-focus-color);
  outline-offset: var(--ui-control-focus-offset);
}

.ui-capture-status .ui-capture-status-button {
  flex: 0 0 auto;
  min-width: 0;
  min-height: 2.125rem;
  padding: 0.25rem 0.75rem;
  border: 1px solid var(--ui-capture-border, #bacbd6);
  border-radius: var(--ui-control-radius-pill);
  background: var(--ui-capture-action-bg, rgba(255, 255, 255, 0.42));
  color: var(--ui-capture-label, #172735);
  font: inherit;
  font-size: 0.82rem;
  font-weight: 650;
}

.ui-capture-status .ui-capture-status-button:hover {
  background: var(--ui-capture-action-hover, rgba(255, 255, 255, 0.7));
}

.ui-capture-status .ui-capture-status-cancel {
  color: var(--ui-capture-muted, #3c4e5e);
}

.ui-capture-status .ui-capture-status-primary {
  border-color: transparent;
  background: var(--ui-capture-primary, #0f766e);
  color: #fff;
}

.ui-capture-status .ui-capture-status-primary:hover {
  background: var(--ui-capture-primary-hover, #115e59);
}

@keyframes ui-capture-spinner {
  to { transform: rotate(360deg); }
}

@keyframes ui-capture-loader {
  to { transform: translateX(178%); }
}

@media (prefers-reduced-motion: reduce) {
  .ui-capture-status-spinner,
  .ui-capture-status-track > .is-indeterminate {
    animation: none;
  }

  .ui-capture-status-track > div {
    transition: none;
  }
}
</style>
