<template>
<div data-feature-view="card-festival-panel" data-feature-page="cards" id="panel-festival" data-scroll-anchor="panel-festival" class="stats-section card-panel festival-panel">
          <div class="section-head">
            <div class="section-head-left">
              <h2>节日人选</h2>
              <label class="festival-card-mode-toggle stats-checkbox" title="勾选后，可按年份、团体或角色展示节日卡面。">
                <input aria-label="显示卡面" class="pjsk-ui-choice" v-model="festivalShowCardImages" type="checkbox" />
                <UiCompactLabel text="显示卡面" compact="卡面" />
              </label>
              <label v-if="!festivalShowCardImages && showDesktopNameControls" class="festival-hide-name-toggle stats-checkbox export-hide" title="勾选后不显示角色头像下方名称。">
                <input class="pjsk-ui-choice" v-model="hideFestivalCharNames" type="checkbox" />
                隐藏角色名
              </label>
              <label v-if="!festivalShowCardImages" class="festival-merge-toggle stats-checkbox" title="勾选后，若角色已在更高星级出现，则不在低星级重复显示。">
                <input class="pjsk-ui-choice"
                  :checked="festivalMergeHigherRanks"
                  :indeterminate="festivalMergeHigherRanksIndeterminate"
                  type="checkbox"
                  @change="onFestivalMergeHigherRanksChange"
                />
                高星合并低星
              </label>
            </div>
            <button class="pjsk-ui-action card-export-btn" :disabled="isExportingPng" @click="exportElementPng('panel-festival', '节日人选')">PNG</button>
          </div>
          <div v-if="festivalShowCardImages" class="festival-card-controls">
            <UiGlassTabs v-model="festivalCardViewMode" contained :items="viewOptions" label="节日人选视图" />
            <label class="stats-checkbox" :title="festivalCardViewMode === 'year' ? '每个节日只显示最近一个年份' : '每个角色在每个节日只显示筛选后最新的一张卡，角标为符合条件的总张数'">
              <input v-model="festivalCardLatestOnly" class="pjsk-ui-choice" type="checkbox" />
              仅显示最新
            </label>
            <label class="festival-fes-toggle stats-checkbox" :class="{ 'is-disabled': fesDisabled }"
              :title="fesDisabled ? '仅在勾选四星时生效' : '统计半周年和周年的 FES 卡'">
              <input aria-label="统计FES" class="pjsk-ui-choice" type="checkbox" :disabled="fesDisabled"
                :checked="festivalFesEnabled" :indeterminate="festivalFesEnabledIndeterminate" @change="onFestivalFesEnabledChange" />
              统计FES
            </label>
            <div v-if="festivalCardViewMode !== 'year'" class="festival-card-filter" role="group" aria-label="稀有度">
              <span>稀有度</span>
              <label v-for="option in FESTIVAL_RARITIES" :key="option.value" class="stats-checkbox">
                <input v-model="festivalCardRarities" class="pjsk-ui-choice" type="checkbox" :value="option.value" />
                {{ option.label }}
              </label>
            </div>
          </div>
          <p v-if="showFilteredCards && !festivalCardRarities.length" class="festival-card-empty" role="status">请至少选择一项稀有度</p>
          <div v-else-if="showFilteredCards && festivalCardViewMode === 'unit'" class="festival-grid is-unit-card-view"
            :class="{ 'is-latest-only': festivalCardLatestOnly }">
            <div v-for="fest in festivalUnitViews" :key="fest.festival" :id="fest.anchorId"
              :data-scroll-anchor="fest.anchorId" class="festival-card card-panel festival-unit-card">
              <div class="festival-card-head">
                <div class="festival-head-left">
                  <h3>{{ fest.festival }}</h3>
                  <span class="festival-unit-caption">{{ fest.caption }}</span>
                  <label v-if="canToggleFestivalFes(fest.festival)" class="festival-fes-toggle stats-checkbox" :class="{ 'is-disabled': fesDisabled }"
                    :title="fesDisabled ? '仅在勾选四星时生效' : undefined">
                    <input aria-label="统计FES" class="pjsk-ui-choice" type="checkbox" :disabled="fesDisabled"
                      :checked="festivalFesEnabled" :indeterminate="festivalFesEnabledIndeterminate" @change="onFestivalFesEnabledChange" />
                    <UiCompactLabel text="统计FES" compact="FES" />
                  </label>
                </div>
                <button class="pjsk-ui-action card-export-btn" :disabled="isExportingPng" @click="exportElementPng(fest.anchorId, `节日人选_${fest.festival}`)">PNG</button>
              </div>
              <div class="festival-unit-table-wrap">
                <table class="festival-unit-table" :class="{ 'is-latest-only': festivalCardLatestOnly }" :aria-label="fest.festival">
                  <thead>
                    <tr>
                      <th v-for="group in fest.groups" :key="group.unit" scope="col" :style="{ backgroundColor: group.tint }">
                        <img class="festival-view-logo" :src="unitLogoMap[group.unit]" :alt="group.unit" :title="group.unit" />
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr v-for="(row, index) in fest.rows" :key="index">
                      <td v-if="index === 4" class="festival-unit-blank" colspan="5" rowspan="2"></td>
                      <template v-for="(char, column) in row" :key="column">
                        <td v-if="char" :style="{ backgroundColor: char.cards.length ? char.softTint : char.emptyTint }">
                          <div v-if="char.cards.length" class="festival-unit-cards">
                            <CardArtwork v-for="card in char.cards" :key="card.key" v-bind="artworkProps(card)"
                              @load="onMediaImageLoad" @error="onMediaImageError" />
                            <span v-if="festivalCardLatestOnly && char.totalCount > 1" class="festival-latest-count"
                              :aria-label="`共 ${char.totalCount} 张`">{{ char.totalCount }}</span>
                          </div>
                          <img v-else class="festival-unit-absent" :src="`/chibi_s/${getCharAbbr(char.name)}.webp`"
                            :style="{ borderColor: char.color }" :alt="char.name" :title="`${char.name} · 暂无符合条件的节日卡`" />
                        </td>
                      </template>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div v-else-if="showFilteredCards && festivalCardViewMode === 'character'" class="festival-char-panel">
            <div class="festival-char-matrix" :class="{ 'is-latest-only': festivalCardLatestOnly }">
              <template v-for="segment in festivalCharacterMatrix" :key="segment.unit">
                <span v-for="br in segment.breakBeforeClasses" :key="br" class="festival-char-line-break" :class="br" aria-hidden="true"></span>
                <div class="festival-char-unit-segment" :class="`festival-char-segment-${segment.index}`" :style="segment.style">
                  <div class="festival-char-spacer" aria-hidden="true"></div>
                  <div class="festival-char-unit-band" :style="{ backgroundColor: segment.tint }">
                    <img class="festival-view-logo" :src="unitLogoMap[segment.unit]" :alt="segment.unit" :title="segment.unit" />
                  </div>
                  <div class="festival-char-spacer" aria-hidden="true"></div>
                  <div v-for="char in segment.characters" :key="char.name" class="festival-char-head"
                    :style="{ '--fc-tint': char.tint }" :title="char.name">
                    <img class="festival-char-avatar" :src="`/chibi_s/${getCharAbbr(char.name)}.webp`"
                      :style="{ borderColor: char.color }" :alt="char.name" />
                  </div>
                  <template v-for="row in segment.rows" :key="row.festival">
                    <div class="festival-char-row-label" :id="segment.index === 1 ? row.anchorId : undefined"
                      :data-scroll-anchor="segment.index === 1 ? row.anchorId : undefined">{{ row.festival }}</div>
                    <div v-for="cell in row.cells" :key="cell.name" class="festival-char-data-cell"
                      :style="{ backgroundColor: cell.cards.length ? cell.softTint : cell.emptyTint }">
                      <CardArtwork v-for="card in cell.cards" :key="card.key" v-bind="artworkProps(card)"
                        @load="onMediaImageLoad" @error="onMediaImageError" />
                      <span v-if="festivalCardLatestOnly && cell.totalCount > 1" class="festival-latest-count"
                        :aria-label="`共 ${cell.totalCount} 张`">{{ cell.totalCount }}</span>
                      <img v-if="!cell.cards.length" class="festival-unit-absent" :src="`/chibi_s/${getCharAbbr(cell.name)}.webp`"
                        :style="{ borderColor: cell.color }" :alt="cell.name" :title="`${cell.name} · 暂无符合条件的节日卡`" />
                    </div>
                  </template>
                </div>
              </template>
            </div>
          </div>
          <div v-else class="festival-grid">
            <div
              v-for="fest in festivalCharStats"
              :key="fest.festival"
              :id="fest.anchorId"
              :data-scroll-anchor="fest.anchorId"
              class="festival-card card-panel"
            >
              <div class="festival-card-head">
                <div class="festival-head-left">
                  <h3>{{ fest.festival }}</h3>
                  <label v-if="!festivalShowCardImages" class="festival-merge-toggle stats-checkbox festival-card-merge-toggle" title="勾选后，若角色已在更高星级出现，则不在低星级重复显示。">
                    <input class="pjsk-ui-choice" v-model="festivalMergeToggles[fest.festival]" type="checkbox" />
                    高星合并低星
                  </label>
                  <label v-if="canToggleFestivalFes(fest.festival)" class="festival-fes-toggle stats-checkbox">
                    <input aria-label="统计FES" class="pjsk-ui-choice"
                      :checked="festivalFesEnabled"
                      :indeterminate="festivalFesEnabledIndeterminate"
                      type="checkbox"
                      @change="onFestivalFesEnabledChange"
                    />
                    <UiCompactLabel text="统计FES" compact="FES" />
                  </label>
                </div>
                <button class="pjsk-ui-action card-export-btn" :disabled="isExportingPng" @click="exportElementPng(fest.anchorId, `节日人选_${fest.festival}`)">PNG</button>
              </div>
              <table v-if="!festivalShowCardImages" class="count-table" :class="{ 'compact-char-table': hideFestivalCharNames }">
                <tbody>
                  <tr v-for="row in fest.rows" :key="`${fest.festival}-${row.key}`">
                    <td class="count-cell festival-tier-cell" :class="`festival-tier-${row.key}`">
                      <div v-if="row.key !== 'none'" class="festival-star-stack">
                        <img
                          v-for="idx in getFestivalTierCount(row.key)"
                          :key="`${fest.festival}-${row.key}-star-${idx}`"
                          :src="getFestivalTierIcon(row.key)"
                          class="festival-star-icon"
                        />
                      </div>
                      <span v-else class="festival-none-text">无</span>
                    </td>
                    <td class="chars-cell" :class="{ 'festival-chars-empty-cell': !row.chars.length }">
                      <template v-if="row.chars.length">
                        <div
                          v-for="char in row.chars"
                          :key="`${fest.festival}-${row.key}-${char.name}`"
                          class="char-avatar-box festival-avatar-box"
                        >
                          <div class="festival-avatar-wrap">
                            <span v-if="char.count > 1" class="festival-count-badge">{{ char.count }}</span>
                            <img
                              :src="`/chibi_s/${getCharAbbr(char.name)}.webp`"
                              :title="char.name"
                              class="avatar-img"
                              :style="getStepFestivalAvatarStyle(char.name)"
                            />
                            <img
                              v-if="getFestivalUnitLogoByName(char.name)"
                              :src="getFestivalUnitLogoByName(char.name)"
                              class="festival-unit-logo"
                            />
                            <span v-if="row.key === 'four' && char.isPermOnly" class="festival-perm-mark">普</span>
                          </div>
                          <span v-if="!hideFestivalCharNames" class="abbr-text">{{ getFestivalDisplayNameLabel(char.name) }}</span>
                        </div>
                      </template>
                      <span v-else class="festival-empty">-</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <table v-else class="festival-card-table" :style="{ '--festival-card-column-count': fest.fourSlotCount + 2 }">
                <colgroup>
                  <col class="festival-card-year-col" />
                  <col v-for="idx in fest.fourSlotCount" :key="`${fest.festival}-four-col-${idx}`" class="festival-card-four-col" />
                  <col class="festival-card-minor-col" />
                  <col class="festival-card-minor-col" />
                </colgroup>
                <thead>
                  <tr>
                    <th class="festival-card-year-head">年份</th>
                    <th :colspan="fest.fourSlotCount" class="festival-card-tier-head festival-card-tier-head-four">
                      <span class="festival-star-stack festival-star-stack-row">
                        <img
                          v-for="idx in 4"
                          :key="`${fest.festival}-card-head-four-${idx}`"
                          :src="getFestivalTierIcon('four')"
                          class="festival-star-icon"
                        />
                      </span>
                    </th>
                    <th class="festival-card-tier-head festival-card-tier-head-three">
                      <span class="festival-star-stack festival-star-stack-row">
                        <img
                          v-for="idx in 3"
                          :key="`${fest.festival}-card-head-three-${idx}`"
                          :src="getFestivalTierIcon('three')"
                          class="festival-star-icon"
                        />
                      </span>
                    </th>
                    <th class="festival-card-tier-head festival-card-tier-head-two">
                      <span class="festival-star-stack festival-star-stack-row">
                        <img
                          v-for="idx in 2"
                          :key="`${fest.festival}-card-head-two-${idx}`"
                          :src="getFestivalTierIcon('two')"
                          class="festival-star-icon"
                        />
                      </span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <template v-for="yearRow in visibleYears(fest.yearRows)" :key="`${fest.festival}-year-${yearRow.year}`">
                  <tr>
                    <td class="festival-card-year-cell" :rowspan="yearRow.fes.length ? 2 : 1">{{ yearRow.year }}</td>
                    <td :colspan="fest.fourSlotCount" class="festival-card-tier-cell festival-card-tier-cell-four">
                      <div class="festival-card-image-list festival-card-image-list-four" :style="{ '--festival-card-slot-count': fest.fourSlotCount, '--festival-card-cell-span': fest.fourSlotCount }">
                        <div
                          v-for="slot in yearRow.fourSlots"
                          :key="slot.key"
                          class="festival-card-image-item"
                          :class="{ 'is-empty': slot.type === 'empty' }"
                          :title="slot.card?.title || ''"
                        >
                          <div v-if="slot.type === 'card'" class="festival-card-image-thumb">
                            <CardArtwork
                              :src="slot.card.imageSrc"
                              :alt="`${slot.card.label} 卡面`"
                              :rarity="slot.card.frameRarity"
                              :attribute="slot.card.attr"
                              :show-attribute="ATTRS.includes(slot.card.attr)"
                              :fallback-src="`/chibi_s/${getCharAbbr(slot.card.name)}.webp`"
                              :unit="slot.card.unit"
                              :show-unit="Boolean(slot.card.unitLogo)"
                              :is-permanent="Boolean(slot.card.isPermOnly)"
                              show-permanent-ribbon
                              @load="onMediaImageLoad"
                              @error="onMediaImageError"
                            />
                          </div>
                        </div>
                        <span v-if="!yearRow.four.length" class="festival-empty">-</span>
                      </div>
                    </td>
                    <td class="festival-card-tier-cell festival-card-tier-cell-three">
                      <div class="festival-card-image-list festival-card-image-list-minor" style="--festival-card-slot-count: 1; --festival-card-cell-span: 1;">
                        <div
                          v-for="card in yearRow.three"
                          :key="card.key"
                          class="festival-card-image-item"
                          :title="card.title"
                        >
                          <div class="festival-card-image-thumb">
                            <CardArtwork
                              :src="card.imageSrc"
                              :alt="`${card.label} 卡面`"
                              :rarity="card.frameRarity"
                              :attribute="card.attr"
                              :show-attribute="ATTRS.includes(card.attr)"
                              :fallback-src="`/chibi_s/${getCharAbbr(card.name)}.webp`"
                              :unit="card.unit"
                              :show-unit="Boolean(card.unitLogo)"
                              :is-permanent="Boolean(card.isPermOnly)"
                              show-permanent-ribbon
                              @load="onMediaImageLoad"
                              @error="onMediaImageError"
                            />
                          </div>
                        </div>
                        <span v-if="!yearRow.three.length" class="festival-empty">-</span>
                      </div>
                    </td>
                    <td class="festival-card-tier-cell festival-card-tier-cell-two">
                      <div class="festival-card-image-list festival-card-image-list-minor" style="--festival-card-slot-count: 1; --festival-card-cell-span: 1;">
                        <div
                          v-for="card in yearRow.two"
                          :key="card.key"
                          class="festival-card-image-item"
                          :title="card.title"
                        >
                          <div class="festival-card-image-thumb">
                            <CardArtwork
                              :src="card.imageSrc"
                              :alt="`${card.label} 卡面`"
                              :rarity="card.frameRarity"
                              :attribute="card.attr"
                              :show-attribute="ATTRS.includes(card.attr)"
                              :fallback-src="`/chibi_s/${getCharAbbr(card.name)}.webp`"
                              :unit="card.unit"
                              :show-unit="Boolean(card.unitLogo)"
                              :is-permanent="Boolean(card.isPermOnly)"
                              show-permanent-ribbon
                              @load="onMediaImageLoad"
                              @error="onMediaImageError"
                            />
                          </div>
                        </div>
                        <span v-if="!yearRow.two.length" class="festival-empty">-</span>
                      </div>
                    </td>
                  </tr>
                  <tr v-if="yearRow.fes.length" class="festival-card-fes-row" :class="{ 'is-latest-year': festivalCardLatestOnly }">
                    <td :colspan="fest.fourSlotCount + 2" class="festival-card-tier-cell festival-card-tier-cell-four festival-card-tier-cell-fes">
                      <div class="festival-card-image-list festival-card-image-list-four festival-card-image-list-fes" :style="{ '--festival-card-slot-count': fest.fourSlotCount + 2, '--festival-card-cell-span': fest.fourSlotCount + 2 }">
                        <div
                          v-for="slot in yearRow.fesSlots"
                          :key="slot.key"
                          class="festival-card-image-item"
                          :class="{ 'is-empty': slot.type === 'empty', 'is-logo': slot.type === 'logo' }"
                          :title="slot.card?.title || slot.label || ''"
                        >
                          <div v-if="slot.type === 'logo'" class="festival-card-fes-logo-box">
                            <img :src="slot.logo" class="festival-card-fes-logo" :alt="slot.label" />
                          </div>
                          <div v-else-if="slot.type === 'card'" class="festival-card-image-thumb">
                            <CardArtwork
                              :src="slot.card.imageSrc"
                              :alt="`${slot.card.label} 卡面`"
                              :rarity="slot.card.frameRarity"
                              :attribute="slot.card.attr"
                              :show-attribute="ATTRS.includes(slot.card.attr)"
                              :fallback-src="`/chibi_s/${getCharAbbr(slot.card.name)}.webp`"
                              :unit="slot.card.unit"
                              :show-unit="Boolean(slot.card.unitLogo)"
                              :is-permanent="Boolean(slot.card.isPermOnly)"
                              show-permanent-ribbon
                              @load="onMediaImageLoad"
                              @error="onMediaImageError"
                            />
                          </div>
                        </div>
                      </div>
                    </td>
                  </tr>
                  </template>
                  <tr v-if="!festivalCardLatestOnly || !fest.yearRows.length" class="festival-card-none-row festival-card-no-four-row">
                    <td class="festival-card-year-cell festival-card-none-label">仅低星</td>
                    <td :colspan="fest.fourSlotCount + 2" class="festival-card-none-cell">
                      <div class="chars-cell festival-card-none-avatars" :class="{ 'festival-chars-empty-cell': !(festivalNoFourCharsByFestival?.[fest.festival] || []).length }">
                        <template v-if="(festivalNoFourCharsByFestival?.[fest.festival] || []).length">
                          <div
                            v-for="char in festivalNoFourCharsByFestival[fest.festival]"
                            :key="`${fest.festival}-no-four-card-mode-${char.name}`"
                            class="char-avatar-box festival-avatar-box"
                          >
                            <div class="festival-avatar-wrap">
                              <img
                                :src="`/chibi_s/${getCharAbbr(char.name)}.webp`"
                                :title="char.name"
                                class="avatar-img"
                                :style="getStepFestivalAvatarStyle(char.name)"
                              />
                            </div>
                          </div>
                        </template>
                        <span v-else class="festival-empty">-</span>
                      </div>
                    </td>
                  </tr>
                  <tr v-if="!festivalCardLatestOnly || !fest.yearRows.length" class="festival-card-none-row">
                    <td class="festival-card-year-cell festival-card-none-label">无</td>
                    <td :colspan="fest.fourSlotCount + 2" class="festival-card-none-cell">
                      <div class="chars-cell festival-card-none-avatars" :class="{ 'festival-chars-empty-cell': !fest.noneChars.length }">
                        <template v-if="fest.noneChars.length">
                          <div
                            v-for="char in fest.noneChars"
                            :key="`${fest.festival}-none-card-mode-${char.name}`"
                            class="char-avatar-box festival-avatar-box"
                          >
                            <div class="festival-avatar-wrap">
                              <img
                                :src="`/chibi_s/${getCharAbbr(char.name)}.webp`"
                                :title="char.name"
                                class="avatar-img"
                                :style="getStepFestivalAvatarStyle(char.name)"
                              />
                            </div>
                          </div>
                        </template>
                        <span v-else class="festival-empty">-</span>
                      </div>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
</template>

<script setup>
import { computed } from 'vue';
import UiGlassTabs from '../../components/ui/UiGlassTabs.vue';
import { FESTIVAL_RARITIES } from './cardFestivalCardViews.js';
import UiCompactLabel from '../../components/ui/UiCompactLabel.vue';
import CardArtwork from '../../components/ui/CardArtwork.vue';
const props = defineProps([
  'festivalUnitViews', 'festivalCharacterMatrix', 'festivalNoFourCharsByFestival', 'getFestivalCardViewImageSrc', 'hasMultipleRarities',
  'unitLogoMap', 'getCharSingleMark',
  'showDesktopNameControls', 'festivalMergeHigherRanks', 'festivalMergeHigherRanksIndeterminate',
  'onFestivalMergeHigherRanksChange', 'isExportingPng', 'exportElementPng', 'festivalCharStats',
  'festivalMergeToggles', 'canToggleFestivalFes', 'festivalFesEnabled', 'festivalFesEnabledIndeterminate',
  'onFestivalFesEnabledChange', 'getFestivalTierCount', 'getFestivalTierIcon', 'getCharAbbr',
  'getStepFestivalAvatarStyle', 'getFestivalUnitLogoByName', 'getFestivalDisplayNameLabel',
  'onMediaImageLoad', 'onMediaImageError', 'ATTRS', 'ATTR_LABELS',
]);
const festivalCardViewMode = defineModel('festivalCardViewMode');
const festivalCardLatestOnly = defineModel('festivalCardLatestOnly');
const festivalCardRarities = defineModel('festivalCardRarities');
const festivalShowCardImages = defineModel('festivalShowCardImages');
const hideFestivalCharNames = defineModel('hideFestivalCharNames');
const viewOptions = [
  { value: 'year', label: '按年份' },
  { value: 'unit', label: '按团体' },
  { value: 'character', label: '按角色' },
];
const showFilteredCards = computed(() => festivalShowCardImages.value && festivalCardViewMode.value !== 'year');
const fesDisabled = computed(() => showFilteredCards.value && !festivalCardRarities.value.includes('4'));
function visibleYears(rows) {
  if (!festivalCardLatestOnly.value || rows.length < 2) return rows;
  return [rows.findLast(row => Number(row.year) > 0) ?? rows.at(-1)];
}
const artworkProps = card => ({
  title: card.title,
  alt: `${card.baseName} 卡面`,
  deferredSrc: props.getFestivalCardViewImageSrc(card),
  rarity: card.frameRarity,
  attribute: card.attr,
  showAttribute: props.ATTRS.includes(card.attr),
  trained: card.trained,
  showStars: props.hasMultipleRarities,
  unit: card.unit,
  showUnit: Boolean(card.unit),
  showRibbon: true,
  ribbonLabel: card.ribbonLabel,
  showPermanentRibbon: true,
  isPermanent: card.isPermanent,
  fallbackSrc: `/chibi_s/${props.getCharAbbr(card.name)}.webp`,
  fallbackText: props.getCharSingleMark(card.baseName),
  size: 'var(--fc-card-size)',
});
</script>

<style scoped src="./styles/cardFestivalCardViews.css"></style>
