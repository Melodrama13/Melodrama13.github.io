<template>
  <div class="precedent-export-header">
    <HistoryEventOverviewHeader :event="event" :presentation="presentation" :attribute-labels="attributeLabels" />
    <section class="export-summary event-detail-surface" aria-label="导出范围与口径">
      <strong>本期纪录 · {{ category }} · {{ count }} 项</strong>
      <div v-for="group in ruleGroups" :key="group.label" class="export-rule-group">
        <strong>{{ group.label }}</strong>
        <div class="export-rule-options">
          <span v-for="option in group.options" :key="option.key" class="export-rule"
            :class="{ 'is-enabled': option.enabled, 'is-changed': option.isChanged }">{{ option.enabled ? '✓' : '✕' }} {{ option.label }}</span>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import HistoryEventOverviewHeader from './HistoryEventOverviewHeader.vue';
import { buildExpandedMilestoneRuleGroups } from './historyPrecedentCaptureClone.js';

const props = defineProps({
  event: { type: Object, required: true }, presentation: { type: Object, required: true },
  attributeLabels: { type: Object, required: true }, category: { type: String, required: true },
  count: { type: Number, required: true }, rules: { type: Object, required: true }
});
const ruleGroups = computed(() => buildExpandedMilestoneRuleGroups(props.rules));
</script>

<style scoped>
.precedent-export-header {
  display: grid;
  gap: 10px;
  margin-bottom: 14px;
}
.export-summary {
  display: grid;
  gap: 5px;
  padding: 10px 14px;
  border: 1px solid var(--ui-control-border);
  border-radius: 14px;
  background: var(--precedent-surface-fill);
  color: var(--precedent-ink);
  font-size: 0.75rem;
  line-height: 1.5;
}
.export-rule-group { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); align-items: baseline; gap: 3px; }
.export-rule-group > strong { white-space: nowrap; }
.export-rule-options { display: flex; flex-wrap: wrap; gap: 3px 6px; }
.export-rule {
  padding: 1px 5px; border: 1px solid transparent; border-radius: 6px;
  color: color-mix(in srgb, var(--precedent-muted) 65%, var(--precedent-ink));
  white-space: nowrap;
}
.export-rule.is-enabled {
  color: var(--precedent-ink); font-weight: 600;
  background: color-mix(in srgb, var(--precedent-accent) 12%, transparent);
}
.export-rule.is-changed {
  border-style: dashed;
  border-color: color-mix(in srgb, var(--precedent-accent) 65%, transparent);
}
@container history-precedent (max-width: 520px) {
  .export-rule-group { grid-template-columns: minmax(0, 1fr); }
  .export-rule-options { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(10em, 100%), 1fr)); justify-items: start; }
}
</style>
