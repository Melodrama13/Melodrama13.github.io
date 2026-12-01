<template>
  <article data-feature-view="song-book-round-stats-panel" data-feature-page="songs" id="panel-book-round-stats" class="stats-section card-panel" data-scroll-anchor="panel-book-round-stats">
    <div class="section-head section-head-sub">
      <div class="section-head-left">
        <h2>{{ title }}</h2>
        <label class="song-duo-image-toggle">
          <input v-model="showSongNames" class="pjsk-ui-choice" type="checkbox">
          <span>显示歌名</span>
        </label>
      </div>
      <button type="button" class="pjsk-ui-action pjsk-ui-btn-pill card-export-btn song-export-btn" :disabled="isExportingPng" @click="emit('export-panel', 'panel-book-round-stats', title)">PNG</button>
    </div>

    <div v-if="bookRoundStats.length" class="song-book-round-filters">
      <div class="song-book-round-filter-bar">
        <div class="song-book-round-filter-group" role="group" aria-label="团体高亮">
          <button
            v-for="unit in OC_UNIT_OPTIONS"
            :key="unit.key"
            type="button"
            class="pjsk-ui-action song-book-round-filter-button is-icon"
            :class="{ 'is-muted': filters.unit && filters.unit !== unit.key }"
            :aria-label="unit.label"
            :title="unit.label"
            :aria-pressed="filters.unit === unit.key"
            @click="toggleFilter('unit', unit.key)"
          ><img :src="UNIT_TAG_ICON_MAP[unit.key]" alt=""></button>
        </div>

        <button
          ref="ocPickerButton"
          type="button"
          class="pjsk-ui-action song-book-round-filter-button"
          :aria-label="selectedOc ? `选择 OC，当前为${selectedOc.name}` : '选择 OC'"
          :aria-pressed="Boolean(selectedOc)"
          :aria-expanded="ocPickerOpen"
          aria-controls="book-round-oc-picker"
          @click="ocPickerOpen = !ocPickerOpen"
          @keydown.esc="closeOcPicker"
        >
          <img v-if="selectedOc" :src="getCharacterAvatarSrc(selectedOc.name)" alt="">
          <span>{{ selectedOc?.abbr || 'OC' }}</span>
          <span aria-hidden="true">▾</span>
        </button>

        <div class="song-book-round-filter-group" role="group" aria-label="虚拟歌手高亮">
          <button
            v-for="name in vsNames"
            :key="name"
            type="button"
            class="pjsk-ui-action song-book-round-filter-button is-icon"
            :class="{ 'is-muted': filters.vs && filters.vs !== name }"
            :aria-label="name"
            :title="name"
            :aria-pressed="filters.vs === name"
            @click="toggleFilter('vs', name)"
          ><img :src="getCharacterAvatarSrc(name)" alt=""></button>
        </div>

        <div class="song-book-round-filter-group" role="group" aria-label="MV 类型高亮">
          <button
            v-for="mv in mvOptions"
            :key="mv"
            type="button"
            class="pjsk-ui-action song-book-round-filter-button"
            :class="mv === '3D' ? 'is-3d' : 'is-2d'"
            :aria-pressed="filters.mv === mv"
            @click="toggleFilter('mv', mv)"
          >{{ mv }}</button>
        </div>

        <div v-if="hasHighlights" class="song-book-round-filter-summary">
          <span role="status">{{ matchingCells.size }}首</span>
          <button type="button" class="pjsk-ui-action song-book-round-filter-button" @click="clearHighlights">清除</button>
        </div>
      </div>

      <div
        v-show="visibleOcGroups.length"
        id="book-round-oc-picker"
        class="song-book-round-oc-groups"
        @keydown.esc.stop="closeOcPicker"
      >
        <div
          v-for="unit in visibleOcGroups"
          :key="unit.key"
          class="song-book-round-filter-group"
          :style="{ '--book-round-picker-unit-color': BASE_UNIT_COLOR_MAP[unit.key] }"
          role="group"
          :aria-label="`${unit.label} 成员`"
        >
          <img v-if="ocPickerOpen" class="song-book-round-picker-unit" :src="UNIT_TAG_ICON_MAP[unit.key]" alt="" :title="unit.label">
          <button
            v-for="member in charactersByUnit[unit.key]"
            :key="member.name"
            type="button"
            class="pjsk-ui-action song-book-round-filter-button is-icon"
            :aria-label="member.name"
            :title="member.name"
            :aria-pressed="filters.oc === member.name"
            @click="selectOc(member)"
          ><img :src="getCharacterAvatarSrc(member.name)" alt=""></button>
        </div>
      </div>
    </div>

    <div
      v-if="bookRoundStats.length"
      class="song-book-round-layout"
      :class="{ 'shows-song-names': showSongNames, 'is-round-cards': useRoundCards, 'is-split-matrix': !useRoundCards && roundGroups.length > 1 }"
    >
      <div v-for="group in roundGroups" :key="group[0].round" class="song-book-round-table-card" :class="{ 'song-book-round-matrix': !useRoundCards }">
        <div v-if="!useRoundCards" class="song-book-round-head" aria-hidden="true">
          <span>轮</span>
          <span v-for="position in BOOK_ROUND_POSITION_KEYS" :key="position">{{ position }}</span>
          <span>缺失</span>
        </div>

        <div
          v-for="round in group"
          :key="round.round"
          class="song-book-round-row"
          role="group"
          :aria-label="`第 ${round.round} 轮`"
        >
          <span class="song-book-round-index" aria-hidden="true">{{ useRoundCards ? `第 ${round.round} 轮` : round.round }}</span>

          <template v-for="(cell, index) in round.cells" :key="index">
            <button
              v-if="cell"
              type="button"
              class="pjsk-ui-action song-book-round-slot"
              :class="{ 'is-highlighted': hasHighlights && matchingCells.has(cell), 'is-dimmed': hasHighlights && !matchingCells.has(cell) }"
              :style="{ '--book-round-unit-color': cell.unitColor }"
              :aria-label="describeSlot(round.round, index + 1, cell)"
              @mouseenter="emit('show-song-title', $event, cell.songName, { songId: cell.songId })"
              @mouseleave="emit('clear-song-title', $event)"
              @click="emit('show-song-title', $event, cell.songName, { songId: cell.songId })"
            >
              <span class="song-book-round-position" aria-hidden="true">{{ index + 1 }}</span>
              <span class="song-book-round-voices" :class="{ 'has-multiple-vs': cell.vsIcons.length > 1 }">
                <img v-if="cell.ocIcon" class="song-book-round-oc-icon" :src="cell.ocIcon" alt="">
                <img v-for="vs in cell.vsIcons" :key="vs.name" class="song-book-round-vs-icon" :src="vs.icon" alt="">
              </span>
              <span v-if="showSongNames" class="song-book-round-song-name">{{ cell.songName }}</span>
              <span class="song-book-round-badge" :class="cell.has3d ? 'is-3d' : 'is-2d'">{{ cell.has3d ? '3D' : '2D' }}</span>
            </button>
            <div v-else class="song-book-round-slot is-empty" :class="{ 'is-dimmed': hasHighlights }" role="group" :aria-label="`第 ${index + 1} 位待开`">
              <span class="song-book-round-position" aria-hidden="true">{{ index + 1 }}</span>
              <span class="song-book-round-empty-caption" aria-hidden="true">{{ useRoundCards && showSongNames ? '待开' : '—' }}</span>
            </div>
          </template>

          <div class="song-book-round-missing" role="group" aria-label="缺失 VS">
            <span v-if="useRoundCards" aria-hidden="true">缺失</span>
            <img
              v-for="vs in round.missingVsIcons"
              :key="vs.name"
              class="song-book-round-missing-icon"
              :src="vs.icon"
              :alt="vs.name"
              :title="vs.name"
              :class="{ 'is-highlighted': filters.vs === vs.name, 'is-dimmed': hasHighlights && filters.vs !== vs.name }"
            >
            <span v-if="!round.missingVsIcons.length">—</span>
          </div>
        </div>
      </div>
    </div>

    <div v-else class="song-empty">暂无书下轮次数据</div>
  </article>
</template>

<script setup>
import { computed, reactive, ref } from 'vue';
import { isViewportAbove, isViewportAtMost, UI_BREAKPOINTS } from '../../ui/breakpoints.js';
import { BASE_UNIT_COLOR_MAP, BOOK_ROUND_POSITION_KEYS, getSongSectionTitle, OC_UNIT_OPTIONS, UNIT_TAG_ICON_MAP } from './songDisplayConstants.js';

const props = defineProps({
  isExportingPng: Boolean,
  bookRoundStats: { type: Array, required: true },
  viewportWidth: { type: Number, required: true },
  charactersByUnit: { type: Object, required: true },
  vsNames: { type: Array, required: true },
  getCharacterAvatarSrc: { type: Function, required: true },
});
const emit = defineEmits(['export-panel', 'show-song-title', 'clear-song-title']);

const title = getSongSectionTitle('panel-book-round-stats');
const mvOptions = ['3D', '2D'];
const showSongNames = ref(false);
const ocPickerOpen = ref(false);
const ocPickerButton = ref(null);
const filters = reactive({ unit: '', oc: '', vs: '', mv: '' });

const useRoundCards = computed(() => isViewportAtMost(
  props.viewportWidth, showSongNames.value ? UI_BREAKPOINTS.smallTabletMax : UI_BREAKPOINTS.phoneXsMax
));
const roundGroups = computed(() => {
  const rounds = props.bookRoundStats;
  if (useRoundCards.value) return rounds.map(round => [round]);
  if (rounds.length <= 1 || showSongNames.value || !isViewportAbove(props.viewportWidth, UI_BREAKPOINTS.tabletMax)) {
    return rounds.length ? [rounds] : [];
  }
  const midpoint = Math.ceil(rounds.length / 2);
  return [rounds.slice(0, midpoint), rounds.slice(midpoint)];
});

const selectedUnit = computed(() => OC_UNIT_OPTIONS.find(unit => unit.key === filters.unit));
const selectedOc = computed(() => Object.values(props.charactersByUnit).flat().find(member => member.name === filters.oc));
const visibleOcGroups = computed(() => {
  if (ocPickerOpen.value) return OC_UNIT_OPTIONS;
  return selectedUnit.value ? [selectedUnit.value] : [];
});
const hasHighlights = computed(() => Object.values(filters).some(Boolean));
const matchingCells = computed(() => {
  if (!hasHighlights.value) return new Set();
  return new Set(props.bookRoundStats.flatMap(round => round.cells.filter(cell => cell
    && (!filters.unit || cell.unit === filters.unit)
    && (!filters.oc || cell.ocName === filters.oc)
    && (!filters.vs || cell.vsIcons.some(vs => vs.name === filters.vs))
    && (!filters.mv || cell.has3d === (filters.mv === '3D'))
  )));
});

function toggleFilter(key, value) {
  filters[key] = filters[key] === value ? '' : value;
  if (key === 'unit' && filters.oc && selectedOc.value?.unit !== filters.unit) {
    filters.oc = '';
  }
}

function closeOcPicker() {
  if (!ocPickerOpen.value) return;
  ocPickerOpen.value = false;
  ocPickerButton.value?.focus({ preventScroll: true });
}

function selectOc(member) {
  toggleFilter('oc', member.name);
  if (filters.oc) filters.unit = member.unit;
  closeOcPicker();
}

function clearHighlights() {
  filters.unit = '';
  filters.oc = '';
  filters.vs = '';
  filters.mv = '';
  ocPickerOpen.value = false;
  ocPickerButton.value?.focus({ preventScroll: true });
}

function describeSlot(round, position, cell) {
  const singers = cell.vsIcons.map(vs => vs.name).join('、');
  return `第 ${round} 轮第 ${position} 位，${cell.ocName || 'OC 未知'}，${singers ? `VS ${singers}` : '无 VS'}，${cell.songName}，${cell.has3d ? '3D' : '2D'}`;
}
</script>

<style scoped>
.song-book-round-slot {
  border: 1px solid color-mix(in srgb, var(--book-round-unit-color) var(--book-round-slot-outline), transparent);
  background: color-mix(in srgb, var(--book-round-unit-color) var(--book-round-slot-tint), var(--book-round-slot-base));
}

.song-book-round-slot.is-highlighted {
  border-color: color-mix(in srgb, var(--book-round-unit-color) var(--book-round-highlight-outline), transparent);
  background: color-mix(in srgb, var(--book-round-unit-color) var(--book-round-highlight-tint), var(--book-round-slot-base));
}

.song-book-round-slot.is-empty {
  border: 1px dashed var(--ui-surface-outline-inner);
  background: var(--book-round-muted-surface);
}

.song-book-round-missing {
  background: var(--book-round-muted-surface);
}
</style>
