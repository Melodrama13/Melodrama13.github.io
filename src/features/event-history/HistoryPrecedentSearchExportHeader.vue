<template>
  <header class="precedent-export-header precedent-search-export-header export-summary">
    <div class="export-title">
      <strong>查先例 · {{ summary.familyLabel }} · {{ summary.projectLabel }}</strong>
      <span>{{ summary.orderLabel }}</span>
      <span>{{ range }}</span>
    </div>
    <div class="export-chips">
      <span v-for="chip in summary.chips" :key="chip">{{ chip }}</span>
    </div>
    <div v-if="summary.slotChips.length" class="export-chips export-slots">
      <span v-for="slot in summary.slotChips" :key="slot">{{ slot }}</span>
    </div>
    <div v-for="group in summary.ruleGroups" :key="group.label" class="export-rule-group">
      <strong>{{ group.label }}</strong>
      <div class="export-rule-options">
        <span v-for="option in group.options" :key="option.key" class="export-rule"
          :class="{ 'is-enabled': option.enabled, 'is-changed': option.isChanged }">{{ option.enabled ? '✓' : '✕' }} {{ option.label }}</span>
      </div>
    </div>
  </header>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  summary: { type: Object, required: true },
  page: { type: Object, required: true },
  total: { type: Number, required: true }
});
const range = computed(() => {
  const { page, total } = props;
  if (!total) return '进度统计';
  if (page.totalPages > 1) return `第 ${page.page} / ${page.totalPages} 页 · 第 ${page.start + 1}–${page.end} / 共 ${total} 项`;
  if (page.truncatedTo != null) return `已展开前 ${page.truncatedTo} / 共 ${total} 项`;
  return `共 ${total} 项`;
});
</script>

<style scoped>
.export-summary {
  display: grid; grid-template-columns: minmax(0, 1fr); gap: 7px; margin-bottom: 14px; padding: 12px 14px;
  border: 1px solid var(--ui-control-border); border-radius: 14px; background: var(--precedent-surface-fill);
  color: var(--precedent-ink); font-size: 0.75rem; line-height: 1.5;
}
.export-title, .export-chips, .export-rule-options { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 6px; }
.export-title strong { margin-right: auto; font-size: 0.9375rem; }
.export-title span, .export-chips span {
  padding: 2px 7px; border-radius: 7px; font-variant-numeric: tabular-nums; max-width: 100%; box-sizing: border-box;
  background: color-mix(in srgb, var(--precedent-ink) 6%, transparent);
}
.export-title span, .export-rule.is-enabled {
  font-weight: 600; color: var(--precedent-ink); background: color-mix(in srgb, var(--precedent-accent) 12%, transparent);
}
.export-title span, .export-chips span, .export-rule, .export-rule-group strong { white-space: nowrap; }
.export-slots span { white-space: normal; overflow-wrap: anywhere; }
.export-rule-group { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); align-items: baseline; gap: 3px; }
.export-chips + .export-rule-group { border-top: 1px solid var(--precedent-divider); padding-top: 6px; }
.export-rule {
  border: 1px solid transparent; border-radius: 6px; padding: 1px 5px;
  color: color-mix(in srgb, var(--precedent-muted) 65%, var(--precedent-ink));
}
.export-rule.is-changed { border: 1px dashed var(--precedent-accent); }
@container history-precedent (max-width: 520px) {
  .export-summary { padding: 10px; }
  .export-title strong { flex-basis: 100%; }
  .export-rule-group { grid-template-columns: minmax(0, 1fr); }
  .export-title span, .export-chips span { font-size: 0.6875rem; padding-inline: 5px; }
}
</style>
