<template>
  <header class="precedent-export-header" :style="{ '--event-detail-tint': tint }">
    <div class="export-overview">
      <img v-if="event.banner" class="export-banner" :src="`/${bannerFailed ? 'chibi_s' : 'chibi'}/${presentation.getCharAbbr(event.banner)}.webp`"
        :alt="`Ban 主：${event.banner}`" @error="bannerFailed = true" />
      <div class="export-copy">
        <div class="export-labels">
          <strong>#{{ event.id }}</strong>
          <span v-if="event.event_type" :data-event-type="event.event_type"
            :style="presentation.getEditorSeriesStyle(event, { glass: true })">{{ event.event_type }}{{ series ? ' · ' + series : '' }}</span>
          <span v-if="event.festival" class="export-festival">{{ event.festival }}</span>
          <img v-if="unitLogo" :src="unitLogo" :alt="event.unit" />
          <img v-if="attributeLabels[event.event_attribute]" :src="`/elements/attr_${event.event_attribute.toLowerCase()}_v1.png`" :alt="attributeLabels[event.event_attribute]" />
        </div>
        <h3>{{ event.event_title || event.event_type || '活动名称未收录' }}</h3>
      </div>
    </div>
    <div class="export-period">
      <time :datetime="period.start.dateTime">{{ period.start.date || '未收录' }} {{ period.start.time }}</time> –
      <time :datetime="period.end.dateTime">{{ period.end.date || '未收录' }} {{ period.end.time }}</time> UTC+8
    </div>
    <div class="export-summary">
      <strong>本期纪录 · {{ category }} · {{ count }} 项</strong>
      <div v-for="group in ruleGroups" :key="group.label" class="export-rule-group">
        <strong>{{ group.label }}</strong>
        <div class="export-rule-options">
          <span v-for="option in group.options" :key="option.key" class="export-rule"
            :class="{ 'is-enabled': option.enabled, 'is-changed': option.isChanged }">{{ option.enabled ? '✓' : '✕' }} {{ option.label }}</span>
        </div>
      </div>
    </div>
  </header>
</template>

<script setup>
import { computed, ref } from 'vue';
import { UNIT_TITLE_LOGO_MAP } from '../song-stats/songDisplayConstants.js';
import { getHistoryEventPeriod } from './useHistoryFormatting.js';
import { buildExpandedMilestoneRuleGroups } from './historyPrecedentCaptureClone.js';

const props = defineProps({
  event: { type: Object, required: true }, presentation: { type: Object, required: true },
  attributeLabels: { type: Object, required: true }, category: { type: String, required: true },
  count: { type: Number, required: true }, rules: { type: Object, required: true }
});
const bannerFailed = ref(false);
const tint = computed(() => props.event.banner ? props.presentation.getCharColor(props.event.banner)
  : props.event.unit ? props.presentation.getUnitColor(props.event.unit) : 'var(--precedent-accent)');
const unitLogo = computed(() => UNIT_TITLE_LOGO_MAP[String(props.event.unit || '').toLowerCase()]);
const series = computed(() => props.presentation.formatSeries(props.event));
const period = computed(() => getHistoryEventPeriod(props.event));
const ruleGroups = computed(() => buildExpandedMilestoneRuleGroups(props.rules));
</script>

<style scoped>
.precedent-export-header {
  --event-detail-surface-fill: var(--precedent-surface-fill);
  margin-bottom: 14px; padding: 12px 14px; border-radius: 16px;
  background: color-mix(in srgb, var(--event-detail-tint) 12%, var(--precedent-surface-fill));
  border: 1px solid color-mix(in srgb, var(--event-detail-tint) 30%, var(--ui-control-border));
  color: var(--precedent-ink); font-size: 0.75rem; line-height: 1.5;
}
.export-overview, .export-labels, .export-period { display: flex; align-items: center; gap: 4px 9px; }
.export-banner { width: 48px; height: 58px; object-fit: contain; }
.export-copy { min-width: 0; }
.export-copy h3 { margin: 3px 0 0; font-size: 1.0625rem; overflow-wrap: anywhere; }
.export-labels, .export-period { flex-wrap: wrap; }
.export-labels span { padding: 1px 6px; border: 1px solid transparent; border-radius: 999px; font-weight: 650; background: var(--event-detail-surface-fill); }
.export-labels [data-event-type="联动"] { color: #be185d; background: #fce7f3; }
.export-labels .export-festival { color: #9a3412; background: #ffedd5; }
.export-labels img { height: 22px; max-width: 76px; object-fit: contain; }
.export-period { margin-top: 5px; font-size: 0.6875rem; gap: 3px; font-variant-numeric: tabular-nums; }
.export-summary { display: grid; gap: 5px; margin-top: 8px; padding-top: 7px; border-top: 1px solid var(--precedent-divider); }
.export-rule-group { display: grid; grid-template-columns: 6.5em minmax(0, 1fr); align-items: baseline; gap: 3px; }
.export-rule-options { display: flex; flex-wrap: wrap; gap: 3px 6px; }
.export-rule {
  padding: 1px 5px; border: 1px solid transparent; border-radius: 6px;
  color: color-mix(in srgb, var(--precedent-muted) 65%, var(--precedent-ink));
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
