<template>
<div data-feature-view="vs-card-unit-score-record" data-feature-page="cards" id="rel-vs-unit-score" data-scroll-anchor="rel-vs-unit-score" class="record-block">
              <div class="block-head">
                <div class="block-head-left">
                  <h3>{{ getRelatedRecordTitle('rel-vs-unit-score') }}</h3>
                  <label class="fes-card-mode-toggle stats-checkbox">
                    <input aria-label="显示卡面" class="pjsk-ui-choice" :checked="vsUnitScoreShowCardImages" type="checkbox" @change="onVsUnitScoreShowCardImagesChange" />
                    <span><UiCompactLabel text="显示卡面" compact="卡面" /></span>
                  </label>
                </div>
                <button class="pjsk-ui-action card-export-btn" :disabled="isExportingPng" @click="exportElementPng('rel-vs-unit-score', '特殊统计_团分统计')">PNG</button>
              </div>
              <div class="vs-score-controls">
                <UiGlassTabs v-model="vsUnitScoreViewMode" :items="views" contained label="团分统计视图" />
              </div>
              <table v-if="vsUnitScoreViewMode === 'char-unit'" :class="['record-table', 'vs-unit-score-table', { 'is-card-mode': vsUnitScoreShowCardImages }]">
                <thead>
                  <tr>
                    <th>团体</th>
                    <th v-for="name in VS_NAMES" :key="`score-head-${name}`" :style="getVsScoreVsHeadStyle(name)">
                      <img :src="`/chibi_s/${getCharAbbr(name)}.webp`" class="record-avatar" :style="{ borderColor: getCharColor(name) }" />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in vsUnitScoreAttrByUnitRows" :key="`score-row-${row.unit}`">
                    <td class="record-char vs-score-char-cell" :style="getVsScoreUnitHeadStyle(row.unit)">
                      <img :src="unitLogoMap[row.unit]" class="mini-unit-logo" :alt="row.unit" />
                    </td>
                    <td v-for="name in VS_NAMES" :key="`score-cell-${row.unit}-${name}`" :style="getVsScoreCellStyle(name, row.unit)">
                      <div v-if="vsUnitScoreShowCardImages && row.cardsByVs[name]?.length" class="score-card-wrap">
                        <div
                          v-for="(card, idx) in row.cardsByVs[name]"
                          :key="`score-card-${row.unit}-${name}-${card.cardId || 'na'}-${idx}`"
                          class="fes-card-thumb"
                          :title="`${name} #${card.cardId || '-'}`"
                        >
                          <CardArtwork
                            :src="card.imageSrc"
                            :alt="`${name} 卡面`"
                            :attribute="card.attr"
                            :show-attribute="ATTRS.includes(card.attr)"
                            @load="onMediaImageLoad"
                            @error="onMediaImageError"
                          />
                        </div>
                      </div>
                      <div v-else-if="row.attrsByVs[name]?.length" class="score-attr-wrap">
                        <img
                          v-for="(attr, idx) in row.attrsByVs[name]"
                          :key="`score-attr-${row.unit}-${name}-${idx}`"
                          :src="`/elements/attr_${String(attr).toLowerCase()}_v1.png`"
                          :title="attr"
                          class="score-attr-icon"
                        />
                      </div>
                      <span v-else class="score-empty">-</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <table v-else class="record-table vs-unit-score-table vs-score-projection"
                :class="{ 'is-card-mode': vsUnitScoreShowCardImages, 'is-attr-unit': !byCharacter }">
                <thead>
                  <tr>
                    <th>{{ byCharacter ? '花色' : '团体' }}</th>
                    <th v-for="column in byCharacter ? VS_NAMES : ATTRS" :key="column"
                      :style="byCharacter ? getVsScoreVsHeadStyle(column) : getVsScoreAttrHeadStyle(column)">
                      <img v-if="byCharacter" class="record-avatar" :src="`/chibi_s/${getCharAbbr(column)}.webp`"
                        :style="{ borderColor: getCharColor(column) }" :alt="column" />
                      <img v-else class="vs-score-head-attr" :src="attrIcon(column)" :alt="ATTR_LABELS[column]" />
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="row in byCharacter ? vsUnitScoreCharAttrRows : vsUnitScoreAttrUnitRows" :key="row.attr || row.unit">
                    <td class="record-char vs-score-char-cell"
                      :style="byCharacter ? getVsScoreAttrHeadStyle(row.attr) : getVsScoreUnitHeadStyle(row.unit)">
                      <img v-if="byCharacter" class="vs-score-head-attr" :src="attrIcon(row.attr)" :alt="ATTR_LABELS[row.attr]" />
                      <img v-else class="mini-unit-logo" :src="unitLogoMap[row.unit]" :alt="row.unit" />
                    </td>
                    <td v-for="cell in row.cells" :key="cell.name || cell.attr"
                      :style="byCharacter ? getVsScoreCharAttrCellStyle(cell.name, row.attr) : getVsScoreAttrUnitCellStyle(cell.attr, row.unit)">
                      <span v-if="!cell.cards.length" class="score-empty">-</span>
                      <div v-else-if="vsUnitScoreShowCardImages" class="score-card-wrap">
                        <div v-for="card in cell.cards" :key="card.cardId" class="fes-card-thumb" :title="card.title">
                          <CardArtwork
                            :src="card.imageSrc" :alt="`${card.name} 卡面`"
                            :attribute="card.attr" :show-attribute="ATTRS.includes(card.attr)"
                            :unit="card.unit" :show-unit="byCharacter"
                            :fallback-src="`/chibi_s/${getCharAbbr(card.name)}.webp`"
                            @load="onMediaImageLoad" @error="onMediaImageError"
                          />
                        </div>
                      </div>
                      <div v-else-if="byCharacter" class="vs-score-unit-wrap">
                        <img v-for="card in cell.cards" :key="card.cardId" class="vs-score-cell-unit-logo"
                          :src="unitLogoMap[card.unit]" :alt="card.unit" :title="card.title" />
                      </div>
                      <div v-else class="vs-score-avatar-wrap">
                        <img v-for="card in cell.cards" :key="card.cardId" class="vs-score-cell-avatar"
                          :src="getVsUnitVariantAvatarSrc(`${card.name} ${row.unit}`, card.name)"
                          :alt="card.name" :title="card.title" :style="{ borderColor: getCharColor(card.name) }"
                          @error="onVsUnitVariantAvatarError" />
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
</template>

<script setup>
import { computed } from 'vue';
import UiGlassTabs from '../../components/ui/UiGlassTabs.vue';
import UiCompactLabel from '../../components/ui/UiCompactLabel.vue';
import CardArtwork from '../../components/ui/CardArtwork.vue';

const views = [
  { value: 'char-unit', label: '角色×团体' },
  { value: 'char-attr', label: '角色×花色' },
  { value: 'attr-unit', label: '花色×团体' },
];
const vsUnitScoreViewMode = defineModel('vsUnitScoreViewMode', { type: String, required: true });
const byCharacter = computed(() => vsUnitScoreViewMode.value === 'char-attr');
const attrIcon = attr => `/elements/attr_${attr.toLowerCase()}_v1.png`;

defineProps([
  'getRelatedRecordTitle', 'vsUnitScoreShowCardImages', 'onVsUnitScoreShowCardImagesChange',
  'isExportingPng', 'exportElementPng', 'VS_NAMES', 'getVsScoreVsHeadStyle', 'getCharAbbr',
  'getCharColor', 'vsUnitScoreAttrByUnitRows', 'getVsScoreUnitHeadStyle', 'unitLogoMap',
  'getVsScoreCellStyle', 'onMediaImageLoad', 'onMediaImageError', 'ATTRS', 'ATTR_LABELS',
  'vsUnitScoreCharAttrRows', 'vsUnitScoreAttrUnitRows', 'getVsScoreAttrHeadStyle',
  'getVsScoreCharAttrCellStyle', 'getVsScoreAttrUnitCellStyle', 'getVsUnitVariantAvatarSrc',
  'onVsUnitVariantAvatarError',
]);
</script>

<style scoped src="./styles/vsUnitScoreViews.css"></style>
