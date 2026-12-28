<template>
  <header class="event-detail-overview event-detail-surface ui-liquid-glass ui-liquid-glass--chip" :class="{ 'has-banner': event.banner, 'has-unit-logo': unitLogo }" :style="{ '--event-detail-tint': themeColor }">
    <img v-if="event.banner" class="event-detail-banner" :src="`/${bannerImageFailed ? 'chibi_s' : 'chibi'}/${presentation.getCharAbbr(event.banner)}.webp`" :alt="`Ban 主：${event.banner}`" :title="`Ban 主：${event.banner}`" @error="bannerImageFailed = true" />
    <div class="event-detail-heading-copy">
      <div class="event-detail-eyebrow">
        <span>#{{ event.id }}</span>
        <span v-if="event.event_type" class="event-detail-type event-detail-surface ui-liquid-glass ui-liquid-glass--chip" :data-event-type="event.event_type" :style="presentation.getEditorSeriesStyle(event, { glass: true })" :title="classification"><span class="event-detail-type-full">{{ classification }}</span><span class="event-detail-type-compact">{{ compactClassification }}</span></span>
        <span v-if="event.festival" class="event-detail-festival event-detail-surface ui-liquid-glass ui-liquid-glass--chip">{{ event.festival }}</span>
      </div>
      <h3>{{ event.event_title || event.event_type || '活动名称未收录' }}</h3>
    </div>
    <img v-if="unitLogo" class="event-detail-unit-logo" :src="unitLogo" :alt="event.unit" :title="event.unit" />
    <img v-if="unitLogo" class="event-detail-unit-mark" :src="`/elements/unit_mini_${event.unit.toLowerCase()}.png`" :alt="event.unit" :title="event.unit" />
    <img v-if="attributeLabels[event.event_attribute]" class="event-detail-attribute" :src="`/elements/attr_${event.event_attribute.toLowerCase()}_v1.png`" :alt="attributeLabels[event.event_attribute]" :title="attributeLabels[event.event_attribute]" />
    <div class="event-detail-period" aria-label="活动时间（UTC+8）"><CalendarDays :size="14" aria-hidden="true" /><time :datetime="period.start.dateTime">{{ period.start.date || '未收录' }}<span v-if="period.start.time"> {{ period.start.time }}</span></time><span aria-label="至">–</span><time :datetime="period.end.dateTime">{{ period.end.date || '未收录' }}<span v-if="period.end.time"> {{ period.end.time }}</span></time><small>UTC+8</small></div>
  </header>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { CalendarDays } from 'lucide-vue-next';
import { UNIT_TITLE_LOGO_MAP } from '../song-stats/songDisplayConstants.js';
import { getHistoryEventPeriod } from './useHistoryFormatting.js';

const props = defineProps({
  event: { type: Object, required: true },
  presentation: { type: Object, required: true },
  attributeLabels: { type: Object, required: true },
});
const isWorldLink = computed(() => /world\s*link|^wl(?:终章)?$/i.test(String(props.event.event_type || '')));
const classification = computed(() => {
  if (props.event.event_type === '总集篇') return props.event.unit ? `总集篇 · ${String(props.event.unit).toUpperCase()}` : '总集篇';
  const series = ['箱活', '混活'].includes(props.event.event_type) || isWorldLink.value ? props.presentation.formatSeries(props.event) : '';
  return series ? `${props.event.event_type} · ${series}` : props.event.event_type;
});
const compactClassification = computed(() => props.event.event_type === '总集篇' ? classification.value
  : ['箱活', '混活'].includes(props.event.event_type) || isWorldLink.value
    ? props.presentation.formatSeries(props.event) || props.event.event_type : props.event.event_type);
const unitLogo = computed(() => UNIT_TITLE_LOGO_MAP[String(props.event.unit || '').toLowerCase()] || '');
const themeColor = computed(() => props.event.banner ? props.presentation.getCharColor(props.event.banner) : props.event.unit ? props.presentation.getUnitColor(props.event.unit) : 'var(--precedent-accent)');
const period = computed(() => getHistoryEventPeriod(props.event));
const bannerImageFailed = ref(false);
watch(() => props.event?.banner, () => { bannerImageFailed.value = false; });
</script>

<style scoped>
.event-detail-overview { --event-detail-surface-fill: var(--precedent-surface-fill); position: relative; display: grid; grid-template-columns: 76px minmax(0, 1fr) 140px; align-items: center; gap: 7px 10px; padding: var(--ui-surface-group-padding); border: 1px solid color-mix(in srgb, var(--event-detail-tint) 30%, var(--ui-control-border)); border-radius: 18px; background: color-mix(in srgb, var(--event-detail-tint) 14%, var(--event-detail-surface-fill)); color: var(--precedent-ink); }
.event-detail-overview:not(.has-unit-logo) { grid-template-columns: 76px minmax(0, 1fr); }
.event-detail-banner { grid-column: 1; grid-row: 1; width: 76px; height: 92px; object-fit: contain; }
.event-detail-heading-copy { grid-column: 2; grid-row: 1; min-width: 0; }
.event-detail-overview:not(.has-banner) .event-detail-heading-copy { grid-column: 1 / span 2; }
.event-detail-eyebrow { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 7px; min-height: 26px; margin-bottom: 4px; padding-inline-end: 34px; font-size: 0.6875rem; color: var(--precedent-muted); font-variant-numeric: tabular-nums; }
.event-detail-eyebrow > span { flex-shrink: 0; white-space: nowrap; }
.event-detail-heading-copy h3 { margin: 0; font-size: 1.25rem; font-weight: 800; line-height: 1.4; overflow-wrap: anywhere; }
.event-detail-attribute { position: absolute; top: 12px; right: 14px; width: 30px; height: 30px; object-fit: contain; }
.event-detail-eyebrow .event-detail-type, .event-detail-festival { padding: 3px 8px; border: 1px solid transparent; border-radius: 999px; font-weight: 650; }
.event-detail-type { color: #475569; background: #e2e8f0; }
.event-detail-type[data-event-type^="World Link"] { color: #0f766e; background: #ccfbf1; }
.event-detail-type[data-event-type="总集篇"] { color: #92400e; background: #fef3c7; }
.event-detail-type[data-event-type="联动"] { color: #be185d; background: #fce7f3; }
.event-detail-festival { color: #9a3412; background: #ffedd5; }
.event-detail-type-full, .event-detail-type-compact { white-space: nowrap; }
.event-detail-unit-logo { grid-column: 3; grid-row: 1; align-self: end; width: 140px; height: 46px; margin-top: 30px; object-fit: contain; }
.event-detail-unit-mark, .event-detail-type-compact { display: none; }
.event-detail-period { grid-column: 2 / -1; grid-row: 2; display: flex; align-items: center; flex-wrap: wrap; gap: 4px 7px; font-size: 0.75rem; color: var(--precedent-muted); font-variant-numeric: tabular-nums; }
.event-detail-overview:not(.has-banner) .event-detail-period { grid-column: 1 / -1; }
.event-detail-period > svg { flex: 0 0 auto; }
.event-detail-period time { color: var(--precedent-ink); white-space: nowrap; }
.event-detail-period time > span { margin-inline-start: 0.4em; }
.event-detail-period small { font-size: 0.625rem; }
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .event-detail-overview, .event-detail-overview :deep(.event-detail-surface) { color: var(--precedent-ink) !important; }
}
@media (forced-colors: active) {
  .event-detail-overview, .event-detail-overview :deep(.event-detail-surface) { color: CanvasText !important; }
}
@container history-precedent (max-width: 600px) {
  .event-detail-overview, .event-detail-overview:not(.has-unit-logo) { grid-template-columns: 60px minmax(0, 1fr); }
  .event-detail-banner { grid-row: 1; justify-self: center; width: 60px; height: 76px; }
  .event-detail-heading-copy { grid-column: 2; grid-row: 1; }
  .event-detail-eyebrow { gap: 4px; min-height: 22px; padding-inline-end: 22px; font-size: 0.625rem; }
  .event-detail-eyebrow .event-detail-type, .event-detail-festival { padding: 3px 6px; }
  .event-detail-type-full { display: none; }
  .event-detail-type-compact { display: inline; }
  .event-detail-heading-copy h3 { font-size: 1rem; text-wrap: balance; }
  .event-detail-unit-logo { display: none; }
  .event-detail-unit-mark { position: absolute; right: 12px; bottom: 12px; display: block; width: 24px; height: 24px; object-fit: contain; }
  .event-detail-period { grid-column: 1 / -1; grid-row: 2; padding-inline-end: 32px; }
  .event-detail-overview:not(.has-banner) .event-detail-heading-copy { grid-column: 1 / -1; }
}
@container history-precedent (max-width: 520px) {
  .event-detail-overview { padding: var(--ui-surface-group-padding); border-radius: 14px; }
  .event-detail-attribute { top: 10px; right: 10px; width: 26px; height: 26px; }
  .event-detail-period { gap: 3px 5px; font-size: 0.6875rem; }
}
</style>
