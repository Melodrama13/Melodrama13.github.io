<template>
<div data-feature-view="card-attribute-summary-panel" data-feature-page="cards" id="panel-attr-summary" data-scroll-anchor="panel-attr-summary" class="stats-section card-panel matrix-panel attr-summary-panel">
          <div class="section-head">
            <div class="section-head-left">
              <h2>花色技能统计</h2>
              <label class="stats-checkbox">
                <input v-model="showCards" class="pjsk-ui-choice" type="checkbox" aria-label="显示卡面" />
                <UiCompactLabel text="显示卡面" compact="卡面" />
              </label>
            </div>
            <button class="pjsk-ui-action card-export-btn" :disabled="isExportingPng" @click="exportSummary('panel-attr-summary', '花色技能统计')">PNG</button>
          </div>
          <div v-if="showCards" class="attr-summary-controls">
            <UiGlassTabs v-model="viewMode" contained :items="viewOptions" label="花色技能统计视图" />
            <label class="stats-checkbox">
              <input v-model="latestOnly" class="pjsk-ui-choice" type="checkbox" />
              仅显示最新
            </label>
            <div class="attr-summary-filter" role="group" aria-label="稀有度">
              <span>稀有度</span>
              <label v-for="option in ATTR_SUMMARY_RARITIES" :key="option.value" class="stats-checkbox"
                :class="{ 'is-disabled': isOptionDisabled(option) }"
                :title="isOptionDisabled(option) ? '按技能且仅显示最新时不包含生日卡' : undefined">
                <input class="pjsk-ui-choice" type="checkbox" :value="option.value"
                  :checked="isOptionChecked(option)" :disabled="isOptionDisabled(option)"
                  @change="toggleRarity(option.value, $event.target.checked)" />
                {{ option.label }}
              </label>
            </div>
          </div>
          <p v-if="showCards && !attrSummaryCards.length" class="attr-summary-empty" role="status">
            {{ !effectiveRarities.length
              ? (isBirthdayDisabled && rarities.includes('birthday') ? '当前视图不包含生日卡，请选择其他稀有度' : '请至少选择一项稀有度')
              : '当前范围内没有符合条件的卡片' }}
          </p>
          <div v-else class="attr-summary-grid" :class="showCards && gridClass" :style="matrixSizing">
            <div
              v-for="card in attrSummaryCards"
              :key="`attr-summary-${card.name}`"
              :id="card.anchorId"
              :data-scroll-anchor="card.anchorId"
              class="attr-summary-card"
              :class="{ 'has-artwork': showCards }"
              :style="{
                backgroundColor: getCharTint(card.name),
                '--unit-card-accent-color': getMatrixUnitColor(card.name)
              }"
            >
              <div class="attr-summary-card-head">
                <div class="attr-summary-head-left">
                  <img
                    :src="`/chibi_s/${getCharAbbr(card.name)}.webp`"
                    class="attr-summary-avatar"
                    :title="card.name"
                    :alt="card.name"
                    :style="{ borderColor: getCharColor(card.name) }"
                  />
                  <span class="attr-summary-name">{{ card.name }}</span>
                  <span v-if="showCards" class="attr-summary-caption" :title="card.summary">{{ card.summary }}</span>
                </div>
                <button
                  class="pjsk-ui-action card-export-btn"
                  :disabled="isExportingPng"
                  @click="exportSummary(card.anchorId, `花色技能统计_${card.name}`)"
                >PNG</button>
              </div>

              <table v-if="!showCards" class="attr-summary-table">
                <thead>
                  <tr>
                    <th>属性</th>
                    <th>{{ card.mainScoreLabel }}</th>
                    <th>普分</th>
                    <th>P 分</th>
                    <th>判卡</th>
                    <th>奶卡</th>
                    <th>四星</th>
                    <th>三星</th>
                    <th>二星</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in card.rows" :key="`attr-summary-${card.name}-${row.attr}`" class="attr-summary-data-row" :style="getAttrSummaryAttrRowStyle(row.attr)">
                    <td class="attr-summary-attr-cell">
                      <img :src="`/elements/attr_${String(row.attr).toLowerCase()}_v1.png`" class="attr-summary-attr-icon" :alt="ATTR_LABELS[row.attr]" :title="ATTR_LABELS[row.attr]" />
                    </td>
                    <td class="attr-summary-num">{{ row.mainScoreCount }}</td>
                    <td class="attr-summary-num">{{ row.scoreUpCount }}</td>
                    <td class="attr-summary-num">{{ row.pScoreCount }}</td>
                    <td class="attr-summary-num">{{ row.accuracyCount }}</td>
                    <td class="attr-summary-num">{{ row.recoveryCount }}</td>
                    <td class="attr-summary-num">{{ row.fourStarCount }}</td>
                    <td class="attr-summary-num">{{ row.threeStarCount }}</td>
                    <td class="attr-summary-num">{{ row.twoStarCount }}</td>
                  </tr>
                  <tr class="attr-summary-total-row">
                    <td class="attr-summary-attr-cell">总计</td>
                    <td class="attr-summary-num">{{ card.totalRow.mainScoreCount }}</td>
                    <td class="attr-summary-num">{{ card.totalRow.scoreUpCount }}</td>
                    <td class="attr-summary-num">{{ card.totalRow.pScoreCount }}</td>
                    <td class="attr-summary-num">{{ card.totalRow.accuracyCount }}</td>
                    <td class="attr-summary-num">{{ card.totalRow.recoveryCount }}</td>
                    <td class="attr-summary-num">{{ card.totalRow.fourStarCount }}</td>
                    <td class="attr-summary-num">{{ card.totalRow.threeStarCount }}</td>
                    <td class="attr-summary-num">{{ card.totalRow.twoStarCount }}</td>
                  </tr>
                </tbody>
              </table>
              <div v-else v-artwork-visible="card.anchorId" class="attr-summary-card-wrap matrix-wrap"
                :class="{ 'is-matrix-view': isMatrix, 'is-axis-view': !isMatrix, 'is-latest-strip': isStrip }">
                <div class="ui-static-corner-scroll">
                  <table class="attr-summary-card-table" :class="'by-' + viewMode" :aria-label="card.name + '花色技能统计'">
                    <thead v-if="isMatrix">
                      <tr>
                        <th scope="col">属性</th>
                        <th v-for="col in card.columns" :key="col.key" scope="col" :class="{ 'is-sparse-col': col.maxVisible <= 1 }"
                          :style="{ '--ideal-cards': Math.max(1, col.maxVisible), '--min-cards': Math.ceil(col.maxVisible / 2) }">
                          {{ col.label }} <span>{{ col.totalCount }}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody :style="isStrip ? { '--strip-count': card.rows.length } : null">
                      <tr v-for="row in card.rows" :key="row.key" :style="isMatrix && row.attr ? getAttrSummaryAttrRowStyle(row.attr) : null">
                        <th scope="row">
                          <div class="attr-summary-axis">
                            <img v-if="row.attr" :src="`/elements/attr_${row.attr.toLowerCase()}_v1.png`"
                              :alt="ATTR_LABELS[row.attr]" :title="ATTR_LABELS[row.attr]" />
                            <template v-else>{{ row.label }}</template>
                            <span>{{ row.totalCount }}</span>
                          </div>
                        </th>
                        <td v-for="cell in row.cells" :key="cell.key">
                          <div class="attr-summary-flow">
                            <div v-for="item in cell.items" :key="item.cardId" class="attr-summary-tile" :title="item.title">
                              <CardArtwork v-if="isArtworkVisible(card.anchorId)" :deferred-src="getAttrSummaryImageSrc(item)" :alt="item.title"
                                :fallback-src="`/chibi_s/${getCharAbbr(item.name)}.webp`"
                                :rarity="item.rarity" :attribute="item.attribute" :trained="item.trained"
                                :unit="item.unit" :show-unit="Boolean(item.unit)"
                                show-ribbon :ribbon-label="item.limitedLabel"
                                :show-attribute="true" :show-stars="card.hasMultipleRarities"
                                @load="onMediaImageLoad" @error="onMediaImageError" />
                              <span v-else class="attr-summary-placeholder"></span>
                              <span v-if="isMatrix && latestOnly && cell.totalCount > 1"
                                class="attr-summary-count-badge"
                                :aria-label="`共 ${cell.totalCount} 张`">{{ cell.totalCount }}</span>
                              <span v-if="viewMode === 'attribute'" class="attr-summary-tag" :data-skill="item.group">{{ item.detailLabel }}</span>
                            </div>
                            <span v-if="!cell.totalCount" class="attr-summary-dash">–</span>
                          </div>
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, reactive, ref } from 'vue';
import CardArtwork from '../../components/ui/CardArtwork.vue';
import UiCompactLabel from '../../components/ui/UiCompactLabel.vue';
import UiGlassTabs from '../../components/ui/UiGlassTabs.vue';
import { ATTR_SUMMARY_RARITIES } from './cardAttributeCardViews.js';

const props = defineProps([
  'isExportingPng', 'exportElementPng', 'attrSummaryCards', 'getCharTint', 'getMatrixUnitColor',
  'getCharAbbr', 'getCharColor', 'getAttrSummaryAttrRowStyle', 'ATTR_LABELS',
  'getAttrSummaryImageSrc', 'onMediaImageLoad', 'onMediaImageError',
]);
const showCards = defineModel('attrSummaryShowCardImages');
const viewMode = defineModel('attrSummaryViewMode');
const latestOnly = defineModel('attrSummaryLatestOnly');
const rarities = defineModel('attrSummaryRarities');

// Keep the table geometry and static continuous corners native. Only nearby
// characters mount live image components, frames, ribbons and recovery observers.
const nearbyCards = reactive({});
const supportsObserver = typeof IntersectionObserver !== 'undefined';
const observedIds = new WeakMap();
const observer = supportsObserver ? new IntersectionObserver((entries) => {
  for (const entry of entries) {
    const id = observedIds.get(entry.target);
    if (id) nearbyCards[id] = entry.isIntersecting;
  }
}, { rootMargin: '480px 0px' }) : null;

const vArtworkVisible = {
  mounted(el, binding) {
    const id = binding.value;
    if (!supportsObserver) {
      nearbyCards[id] = true;
      return;
    }
    observedIds.set(el, id);
    observer.observe(el);
  },
  updated(el, binding) {
    const id = binding.value;
    observedIds.set(el, id);
    if (!supportsObserver) nearbyCards[id] = true;
  },
  beforeUnmount(el) {
    const id = observedIds.get(el);
    observedIds.delete(el);
    observer?.unobserve(el);
    if (id) delete nearbyCards[id];
  },
};
onBeforeUnmount(() => observer?.disconnect());

const captureId = ref('');
const isArtworkVisible = (anchorId) => !supportsObserver
  || captureId.value === 'panel-attr-summary'
  || captureId.value === anchorId
  || Boolean(nearbyCards[anchorId]);

async function exportSummary(id, title) {
  if (!showCards.value) return props.exportElementPng(id, title);
  if (captureId.value || props.isExportingPng) return;
  captureId.value = id;
  try {
    await nextTick();
    await props.exportElementPng(id, title);
  } finally {
    captureId.value = '';
  }
}

const viewOptions = [
  { value: 'matrix', label: '花色×技能' },
  { value: 'attribute', label: '按花色' },
  { value: 'skill', label: '按技能' },
];
const isMatrix = computed(() => viewMode.value === 'matrix');
const isStrip = computed(() => !isMatrix.value && latestOnly.value);
const isBirthdayDisabled = computed(() => viewMode.value === 'skill' && latestOnly.value);
const effectiveRarities = computed(() => isBirthdayDisabled.value
  ? rarities.value.filter(value => value !== 'birthday')
  : rarities.value);
const isOptionDisabled = (option) => option.value === 'birthday' && isBirthdayDisabled.value;
const isOptionChecked = (option) => !isOptionDisabled(option) && rarities.value.includes(option.value);
const toggleRarity = (value, checked) => {
  if (value === 'birthday' && isBirthdayDisabled.value) return;
  const next = new Set(rarities.value);
  if (checked) next.add(value);
  else next.delete(value);
  rarities.value = ATTR_SUMMARY_RARITIES.map(option => option.value).filter(item => next.has(item));
};
const gridClass = computed(() => {
  if (isStrip.value) return 'is-strip-grid';
  if (!isMatrix.value) return effectiveRarities.value.length >= 3 ? 'is-wide-grid' : 'is-axis-grid';
  return 'is-matrix-grid';
});

// Share one slot/column budget across the entire section so every character
// card in matrix mode renders tiles at the exact same pixel size.
const matrixSizing = computed(() => {
  if (!showCards.value || !isMatrix.value) return null;
  let slots = 0, columns = 0;
  for (const card of props.attrSummaryCards) {
    const widths = card.columns.map(col => Math.max(1, col.maxVisible));
    const full = widths.reduce((sum, n) => sum + n, 0);
    const wrapped = widths.reduce((sum, n) => sum + Math.ceil(n / 2), 0);
    slots = Math.max(slots, wrapped, full * 0.85);
    columns = Math.max(columns, widths.length);
  }
  return { '--matrix-slots': slots, '--matrix-columns': columns };
});
</script>

<style scoped src="./styles/cardAttrSummaryCards.css"></style>
