<template>
<button
            v-if="getPredictStatus(row.event) === 'predicted'"
            class="pjsk-ui-action predict-delete-btn"
            title="删除这条预测"
            @click.stop="removePredict(row.event)"
          >
            ×
          </button>
          <button v-if="isPrecedentEventAvailable(row.event, historyNow, { includeOfficialRevealed: true })" type="button" class="pjsk-ui-action event-precedent-entry" data-html2canvas-ignore="true" title="活动详情" :aria-label="`查看活动 ${row.event.id} 的详情`" @click.stop="$emit('open-precedents', $event)"><Info :size="18" :stroke-width="1.7" aria-hidden="true" /></button>
          <div class="event-basic">
            <span class="event-id">#{{ row.event.id }}</span>
            <span class="event-date">{{ formatEventDatePadded(row.event.start_date) }}</span>
            <span v-if="row.event.end_date" class="event-end-date">{{ formatEventDatePadded(row.event.end_date) }}</span>
            <span v-if="getBoxTurnInRound(row.event)" class="box-turn-tag">轮{{ getBoxTurnInRound(row.event) }}</span>
            <div v-if="isSpecialFestival(row.event.festival)" class="fest-tag">
              {{ row.event.festival }}
            </div>
          </div>

          <div class="banner-section">
            <div class="avatar-wrapper">
              <template v-if="['World Link', '总集篇'].includes(row.event.event_type) && row.event.unit">
                <img :src="`/elements/unit_mini_${row.event.unit.toLowerCase()}.png`" class="unit-logo-banner" :title="row.event.unit" />
              </template>
              <template v-else-if="row.event.banner">
                <img :src="`/chibi_s/${getCharAbbr(row.event.banner)}.webp`" class="banner-avatar" :title="'Ban主: ' + row.event.banner" />
                <span class="banner-tag" :style="{ backgroundColor: getCharColor(row.event.banner) }">BAN</span>
              </template>
            </div>
            <div
              v-if="formatSeriesCompact(row.event)"
              class="editor-series-chip"
              :style="getEditorSeriesStyle(row.event)"
            >
              {{ formatSeriesCompact(row.event) }}
            </div>
          </div>

          <div class="event-main-content">
            <div class="event-title-row">
              <span class="event-title">{{ row.event.event_title || (isCompilationEvent(row.event) ? `${row.event.unit} 总集篇` : '') }}</span>
            </div>

            <div class="type-indicator">
              <span class="type-tag" :style="getTypeTagStyle(row.event)">
                {{ getEventTypeLabel(row.event) }}
              </span>
              <span class="series-text">{{ formatSeries(row.event) }}</span>
            </div>
          </div>

          <div class="event-members">
            <template v-if="renderRowContents">
              <div v-for="group in memberGroups" :key="group.key" class="member-row" :class="{ 'fes-row': group.key === 'f' }">
                <img v-if="group.key === 'f'" :src="`/elements/fes_${getFesType(row.event.memberCards) === 'bfes' ? 'bloom' : 'colorful'}.webp`" class="fes-type-icon" />
                <div v-for="{ card, slotKey } in group.cards" :key="`${card.CardID}-${slotKey}`" class="member-card-box">
                  <div
                    class="avatar-container"
                    :data-unit="String(card.Affiliation || '').trim().toLowerCase()"
                    :class="{ 'is-open': isCardTooltipOpen(row.key, card, slotKey) }"
                    :style="{ borderColor: getUnitColor(card.Affiliation) }"
                    @mouseenter="handleCardTooltipEnter(row.key, card, slotKey, $event)"
                    @mouseleave="clearTooltipRaisedEvent(row.key)"
                    @focusin="focusCard(card, slotKey, $event)"
                    @focusout="clearTooltipRaisedEvent(row.key)"
                    @click.stop="toggleCardTooltip(row.key, card, slotKey, $event)"
                    tabindex="0"
                  >
                    <img :src="`/chars/${getCharAbbr(card.Name)}.png`" class="member-avatar" />
                    <img v-if="renderCardDecorations && hasAttributeIcon(card.Attribute)" :src="`/elements/attr_${card.Attribute.toLowerCase()}_v1.png`" class="card-attr-icon" />
                    <img v-if="renderCardDecorations && isVirtualSinger(card.Name)" :src="`/elements/unit_mini_${card.Affiliation.toLowerCase()}.png`" class="sub-unit-logo" />
                    <div v-if="getMemberRibbonLabel(card)" class="lim-tag"><span class="lim-tag-text">{{ getMemberRibbonLabel(card) }}</span></div>
                    <div v-if="renderCardDecorations" class="stars-overlay">
                      <img v-for="n in parseInt(card.Rarity)" :key="n" :src="group.key === 'f' || card.Rarity == 4 ? '/elements/rarity_rstar.png' : '/elements/rarity_ystar.png'" class="star-icon" />
                    </div>
                    <div class="card-detail-tooltip" :aria-hidden="!isCardTooltipOpen(row.key, card, slotKey)">
                      <div v-if="shouldRenderCardTooltipContent(row.key, card, slotKey)" class="card-tooltip-hero" :class="{ 'is-text-only': getVisibleCardTooltipImageList(card).length === 0 }">
                        <div v-if="getVisibleCardTooltipImageList(card).length > 0" class="card-tooltip-media" :class="{ 'is-dual': getVisibleCardTooltipImageList(card).length > 1 }">
                          <div
                            v-for="src in getVisibleCardTooltipImageList(card)"
                            :key="`card-tip-${row.key}-${card.CardID}-${slotKey}-${src}`"
                            class="card-tooltip-jacket-item"
                          >
                            <CardArtwork
                              :src="src"
                              class="card-tooltip-jacket"
                              :show-frame="false"
                              :show-attribute="false"
                              :show-unit="false"
                              :show-stars="false"
                              :show-ribbon="false"
                              :alt="`${card.Name || '角色'} 卡面`"
                              @load="onCardTooltipImageLoad"
                              @error="onCardTooltipImageError($event, card, src)"
                            />
                          </div>
                        </div>
                        <div class="card-tooltip-grid">
                          <p class="card-tooltip-row"><strong class="card-tooltip-label">ID</strong><span class="card-tooltip-value">{{ card.CardID }}</span></p>
                          <p class="card-tooltip-row"><strong class="card-tooltip-label">类型</strong><span class="card-tooltip-value">{{ translateType(card.Type) }}</span></p>
                          <p class="card-tooltip-row"><strong class="card-tooltip-label">技能</strong><span class="card-tooltip-value">{{ translateSkill(card.Skill) }}</span></p>
                          <p class="card-tooltip-row"><strong class="card-tooltip-label">属性</strong><span class="card-tooltip-value">{{ translateAttr(card.Attribute) }}</span></p>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </template>
            <template v-else>
              <div class="member-row member-row-placeholder" aria-hidden="true">
                <span
                  v-for="n in getEventPlaceholderMemberCount(row.event, 'normal')"
                  :key="`member-placeholder-${row.key}-${n}`"
                  class="member-card-placeholder"
                ></span>
              </div>
              <div v-if="getEventPlaceholderMemberCount(row.event, 'fes') > 0" class="member-row fes-row member-row-placeholder" aria-hidden="true">
                <span class="fes-type-icon-placeholder"></span>
                <span
                  v-for="n in getEventPlaceholderMemberCount(row.event, 'fes')"
                  :key="`fes-placeholder-${row.key}-${n}`"
                  class="member-card-placeholder"
                ></span>
              </div>
            </template>
          </div>

          <div class="vs-section">
            <template v-if="renderRowContents">
              <div class="vs-top-row">
                <div v-if="row.event.virtual_singer" class="vs-list">
                  <img v-for="vs in parseVS(row.event.virtual_singer)" :key="vs" :src="`/chars/${getCharAbbr(vs)}.png`" :title="vs" class="vs-avatar" />
                </div>
                <div
                  class="song-tooltip"
                  :class="{ 'is-open': isSongTooltipOpen(row.key) }"
                  v-if="hasSongTooltip(row.event)"
                  tabindex="0"
                  @mouseenter="handleSongTooltipEnter(row.key, $event)"
                  @mouseleave="clearTooltipRaisedEvent(row.key)"
                  @focusin="handleSongTooltipEnter(row.key, $event)"
                  @focusout="clearTooltipRaisedEvent(row.key)"
                  @click.stop="toggleSongTooltip(row.key, $event)"
                >
                  <span class="info-icon" aria-hidden="true"><Music2 :size="14" :stroke-width="1.85" /></span>
                  <div class="tooltip-content" :aria-hidden="!isSongTooltipOpen(row.key)">
                    <div v-if="shouldRenderSongTooltipContent(row.key)" class="song-tooltip-hero">
                      <div class="song-tooltip-jacket-wrap" :class="{ 'is-failed': !getSongTooltipImageSrc(row.event) }">
                        <img crossorigin="anonymous" loading="lazy" decoding="async"
                          :src="getSongTooltipImageSrc(row.event)"
                          class="song-tooltip-jacket media-load-shimmer"
                          :alt="`${getSongTitleText(row.event) || '歌曲'} 曲绘`"
                          @load="onSongTooltipImageLoad"
                          @error="onSongTooltipImageError"
                        />
                        <span class="song-tooltip-jacket-fallback">曲绘加载失败</span>
                      </div>
                      <div class="song-tooltip-grid">
                        <p v-if="getSongIdText(row.event)" class="song-tooltip-row"><strong class="song-tooltip-label">歌曲ID</strong><span class="song-tooltip-value">{{ getSongIdText(row.event) }}</span></p>
                        <p class="song-tooltip-row"><strong class="song-tooltip-label">书下曲</strong><span class="song-tooltip-value">{{ getSongTitleText(row.event) }}</span></p>
                        <p v-if="row.event.song_alias" class="song-tooltip-row"><strong class="song-tooltip-label">别名</strong><span class="song-tooltip-value">{{ row.event.song_alias }}</span></p>
                        <p class="song-tooltip-row"><strong class="song-tooltip-label">作曲</strong><span class="song-tooltip-value">{{ getSongComposerText(row.event) }}</span></p>
                        <p class="song-tooltip-row"><strong class="song-tooltip-label">作词</strong><span class="song-tooltip-value">{{ getSongLyricistText(row.event) }}</span></p>
                        <p class="song-tooltip-row"><strong class="song-tooltip-label">编曲</strong><span class="song-tooltip-value">{{ getSongArrangerText(row.event) }}</span></p>
                      </div>
                    </div>
                  </div>
                </div>
                <img
                  v-if="hasAttributeIcon(row.event.event_attribute)"
                  :src="`/elements/attr_${row.event.event_attribute.toLowerCase()}_v1.png`"
                  class="attr-icon attr-icon-inline"
                  :title="translateAttr(row.event.event_attribute)"
                />
              </div>
              <div class="song-mv-grid" v-if="hasSongTooltip(row.event)">
                <span class="song-mv-pill is-3d" :class="{ 'is-empty': !hasSong3DMV(row.event) }">3D</span>
                <span class="song-mv-pill is-2d" :class="{ 'is-empty': !hasSong2DMV(row.event) }">2D</span>
              </div>
            </template>
            <div v-else class="vs-section-placeholder" aria-hidden="true">
              <div class="vs-placeholder-row">
                <span
                  v-for="n in getEventPlaceholderVsCount(row.event)"
                  :key="`vs-placeholder-${row.key}-${n}`"
                  class="vs-avatar-placeholder"
                ></span>
              </div>
              <div class="song-mv-grid song-mv-grid-placeholder" v-if="hasSongTooltip(row.event)">
                <span class="song-mv-pill-placeholder"></span>
                <span class="song-mv-pill-placeholder"></span>
              </div>
            </div>
          </div>
</template>

<script setup>
import { isCompilationEvent } from '../../utils/compilationEvents.js';
import { isPrecedentEventAvailable } from './precedentRecords.js';
import { Info, Music2 } from 'lucide-vue-next';
import { computed } from 'vue';
import CardArtwork from '../../components/ui/CardArtwork.vue';

defineEmits(['open-precedents']);

const props = defineProps({
  formatting: { type: Object, required: true },
  tooltips: { type: Object, required: true },
  songMedia: { type: Object, required: true },
  predictionEligibility: { type: Object, required: true },
  predictionEditor: { type: Object, required: true },
  eventOrdering: { type: Object, required: true },
  progressiveRender: { type: Object, required: true },
  presentation: { type: Object, required: true },
  cardMedia: { type: Object, required: true },
  row: { type: Object, required: true },
  historyNow: { type: Date, default: () => new Date() },
});
const { hasAttributeIcon, formatEventDatePadded } = props.formatting;
const { handleCardTooltipEnter, handleSongTooltipEnter, clearTooltipRaisedEvent, toggleCardTooltip, isCardTooltipOpen, shouldRenderCardTooltipContent, toggleSongTooltip, isSongTooltipOpen, shouldRenderSongTooltipContent } = props.tooltips;
const { hasSong3DMV, hasSong2DMV, getSongIdText, getSongTooltipImageSrc, onCardTooltipImageLoad, onSongTooltipImageError, onSongTooltipImageLoad, getSongTitleText, getSongComposerText, getSongLyricistText, getSongArrangerText, hasSongTooltip } = props.songMedia;
const { getPredictStatus } = props.predictionEligibility;
const { removePredict } = props.predictionEditor;
const { getBoxTurnInRound } = props.eventOrdering;
const { shouldRenderEventHeavy, keepEventRowStructure, forceRenderEventRow } = props.progressiveRender;
const { getEventTypeLabel, translateType, translateSkill, translateAttr, getCharAbbr, getUnitColor, getCharColor, isVirtualSinger, isSpecialFestival, getNormalCards, getFesCards, getFesType, getMemberRibbonLabel, getTypeTagStyle, formatSeries, formatSeriesCompact, getEditorSeriesStyle, parseVS } = props.presentation;
const { getVisibleCardTooltipImageList, onCardTooltipImageError } = props.cardMedia;
const renderCardDecorations = computed(() => shouldRenderEventHeavy(props.row));
const renderRowContents = computed(() => keepEventRowStructure.value || renderCardDecorations.value);
const memberGroups = computed(() => {
  const cards = props.row.event.memberCards;
  const groups = [{ key: 'n', cards: getNormalCards(cards) }];
  const fesCards = getFesCards(cards);
  if (fesCards.length) groups.push({ key: 'f', cards: fesCards });
  return groups.map(({ key, cards }) => ({
    key,
    cards: cards.map((card, index) => ({ card, slotKey: `${key}-${index}` })),
  }));
});

const getEventPlaceholderMemberCount = (event, group = 'normal') => {
  const cards = Array.isArray(event?.memberCards) ? event.memberCards : [];
  return Math.min((group === 'fes' ? getFesCards(cards) : getNormalCards(cards)).length, 5);
};
const getEventPlaceholderVsCount = (event) => Math.min(parseVS(event?.virtual_singer).length, 3);

const focusCard = (card, slotKey, event) => {
  forceRenderEventRow(props.row.event.id);
  handleCardTooltipEnter(props.row.key, card, slotKey, event);
};
</script>

<style scoped>
.event-precedent-entry {
  /* Overlay the inner corner so the original row keeps its full width. */
  position: absolute;
  bottom: -2px;
  right: 2px;
  z-index: 2;
  width: 24px;
  height: 24px;
  padding: 0;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--ui-control-label-muted);
  cursor: pointer;
}
.event-precedent-entry :deep(circle) { fill: var(--ui-glass-optical-control-bg); }
.event-precedent-entry :deep(svg) { pointer-events: none; }
@media (max-width: 900px) {
  /* Bias the hit area outward while keeping the small glyph inside the card. */
  .event-precedent-entry { bottom: -8px; right: -6px; }
  .event-precedent-entry :deep(svg) { transform: translate(-3px, -3px); }
}
</style>
