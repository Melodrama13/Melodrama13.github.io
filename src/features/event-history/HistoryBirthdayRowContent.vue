<template>
  <div class="birthday-date">{{ row.date }}</div>
  <div class="birthday-name">{{ row.name }}</div>
  <div class="birthday-main-icon">
    <img src="/elements/rarity_birthday.png" class="birthday-row-icon" :title="schedule.occasion + '限定'" />
  </div>
  <span v-if="status" class="birthday-stage export-hide" :title="status.detail">{{ status.badge }}</span>
  <div class="birthday-attr-end">
    <img
      v-if="hasAttributeIcon(row.attribute)"
      :src="`/elements/attr_${row.attribute.toLowerCase()}_v1.png`"
      class="birthday-row-icon"
      :title="translateAttr(row.attribute)"
    />
  </div>
  <UiSurfaceTransition kind="feedback">
    <div v-if="isBirthdayInfoOpen(row)" ref="popup" class="birthday-info-popover" :style="paletteStyle"
      @click.stop @wheel.stop.passive>
      <div class="birthday-scroll"
        @touchstart.stop.passive="startScroll" @touchmove.stop="moveScroll"
        @touchend.stop.passive="endScroll" @touchcancel.stop.passive="endScroll">
        <header class="birthday-header">
          <CardArtwork
            class="birthday-info-card"
            :src="imageSrc"
            :fallback-src="`/chars/${getCharAbbr(row.name)}.png`"
            :size="68"
            rarity="birthday"
            show-stars
            :attribute="row.attribute"
            :alt="imageSrc ? `${row.name} ${schedule.occasion}卡面` : `${row.name}，暂无可展示卡面`"
            @load="onBirthdayCardImageLoad($event, row)"
            @error="onBirthdayCardImageError($event, row)"
          />
          <div class="birthday-info-title">
            {{ row.name }}<span class="birthday-occasion">{{ schedule.occasion }}</span>
          </div>
          <UiGlassTabs class="birthday-zones" label="显示时区" contained
            :items="zones" :model-value="zone" @update:model-value="clock.setBirthdayZone" />
          <div class="birthday-info-meta">{{ row.date }}</div>
          <div v-if="row.cardId && row.cardId !== '-'" class="birthday-card-id">ID {{ row.cardId }}</div>
        </header>
        <div v-if="status" class="birthday-status" role="status">{{ status.detail }}</div>
        <div class="birthday-axis">
          <div class="birthday-days" :style="{ '--count': timeline.dates.length }">
            <div v-for="date in timeline.dates" :key="date.month + '/' + date.day"
              :class="{ 'is-birthday': date.birthday, 'is-today': date.today }">
              <span>
                <img v-if="date.birthday" src="/elements/rarity_birthday.png" :alt="schedule.occasion" width="11" height="11" />
                <template v-else-if="date.showMonth">{{ date.month }}月</template>
              </span>
              <b :aria-current="date.today ? 'date' : undefined">{{ date.day }}</b>
            </div>
          </div>
          <button v-for="track in timeline.tracks" :key="track.id" type="button" class="birthday-track"
            :class="track.state" :title="track.hint" :aria-pressed="selectedTrack === track.id"
            @click="selectedTrack = selectedTrack === track.id ? null : track.id">
            <strong>{{ track.label }}</strong>
            <span class="birthday-period">
              <span class="birthday-rail">
                <i :style="{ left: track.left + '%', width: track.width + '%' }"></i>
              </span>
              <span>{{ track.range }}</span>
            </span>
          </button>
        </div>
        <footer class="birthday-notes">
          <div class="birthday-exchange" :class="timeline.exchange.state">
            <strong>{{ timeline.exchange.label }}</strong><span>{{ timeline.exchange.range }}</span>
          </div>
          <div class="birthday-live">
            <span>Live {{ timeline.rhythm }}</span>
            <span v-if="timeline.room">等候室 {{ timeline.room.range }}</span>
            <span v-if="timeline.nextShow">下一场 {{ timeline.nextShow }}</span>
          </div>
          <div class="birthday-tip" aria-live="polite">{{ hint }}</div>
        </footer>
      </div>
    </div>
  </UiSurfaceTransition>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import CardArtwork from '../../components/ui/CardArtwork.vue';
import UiGlassTabs from '../../components/ui/UiGlassTabs.vue';
import UiSurfaceTransition from '../../components/ui/UiSurfaceTransition.vue';
import { birthdayPalette, birthdayStatus, birthdayTimeline, buildBirthdaySchedule } from '../../domain/birthdaySchedule.js';

const props = defineProps({
  formatting: { type: Object, required: true },
  tooltips: { type: Object, required: true },
  presentation: { type: Object, required: true },
  cardMedia: { type: Object, required: true },
  row: { type: Object, required: true },
  clock: { type: Object, required: true },
  isVs: Boolean,
});
const { hasAttributeIcon } = props.formatting;
const { isBirthdayInfoOpen, positionBirthdayInfo } = props.tooltips;
const { translateAttr, getCharColor, getCharAbbr } = props.presentation;
const paletteStyle = computed(() => {
  const { light, dark } = birthdayPalette(getCharColor(props.row.name));
  return {
    '--birthday-light-bar': light.bar, '--birthday-light-text': light.text,
    '--birthday-dark-bar': dark.bar, '--birthday-dark-text': dark.text,
  };
});
const { getBirthdayCardImageSrc, onBirthdayCardImageError, onBirthdayCardImageLoad } = props.cardMedia;
const imageSrc = computed(() => getBirthdayCardImageSrc(props.row));
const zones = [{ value: 'utc8', label: 'UTC+8' }, { value: 'jst', label: 'JST' }];
const zone = props.clock.birthdayZone;
const now = computed(() => props.clock.spoilerNow.value.getTime());
const schedule = computed(() => buildBirthdaySchedule(props.row, props.isVs));
const status = computed(() => birthdayStatus(schedule.value, now.value, zone.value));
const timeline = computed(() => birthdayTimeline(schedule.value, now.value, zone.value));
const selectedTrack = ref(null);
const hint = computed(() => {
  const track = timeline.value.tracks.find(t => t.id === selectedTrack.value);
  if (track?.id === 'live' && schedule.value.shows.length === 24) return '时间为首场至末场开演时间';
  return track?.hint ?? (schedule.value.modern ? '百景入选及限时商品等以当期公告为准' : '限时商品等以当期公告为准');
});

// A nested scroller in the history list can miss the native pan on iOS.
// Handle only single-finger vertical drags that the browser hasn't taken over.
let drag = null;
function startScroll(event) {
  const panel = event.currentTarget;
  const touch = event.touches[0];
  drag = event.touches.length === 1 && panel.scrollHeight > panel.clientHeight
    ? { x: touch.clientX, y: touch.clientY, top: panel.scrollTop, active: false }
    : null;
}
function endScroll() {
  drag = null;
}
function moveScroll(event) {
  if (!drag) return;
  if (!event.cancelable || event.touches.length !== 1) return endScroll();
  const panel = event.currentTarget;
  const touch = event.touches[0];
  const dy = drag.y - touch.clientY;
  if (!drag.active) {
    const dx = drag.x - touch.clientX;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 5) return;
    if (Math.abs(dx) >= Math.abs(dy) || panel.scrollTop !== drag.top) return endScroll();
    drag.active = true;
  }
  event.preventDefault();
  panel.scrollTop = drag.top + dy;
}

const popup = ref(null);
watch(popup, (element, _, onCleanup) => {
  selectedTrack.value = null;
  if (!element) return;
  const place = () => positionBirthdayInfo(element);
  place();
  window.addEventListener('resize', place);
  window.visualViewport?.addEventListener('resize', place);
  onCleanup(() => {
    endScroll();
    window.removeEventListener('resize', place);
    window.visualViewport?.removeEventListener('resize', place);
  });
}, { flush: 'post' });
</script>

<style scoped>
.birthday-stage {
  padding: 2px 8px;
  border-radius: 999px;
  color: var(--birthday-ink);
  background: color-mix(in srgb, var(--birthday-color) 23%, var(--birthday-base));
  font-size: 11px;
  font-weight: 700;
  line-height: 17px;
  white-space: nowrap;
}
.birthday-scroll {
  --label: 76px;
  max-height: var(--birthday-room, 80vh);
  overflow-y: auto;
  touch-action: pan-y pinch-zoom;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  padding: 11px 14px;
  box-sizing: border-box;
  color: var(--birthday-ink);
  font-size: 12px;
  line-height: 1.4;
  text-align: left;
  font-variant-numeric: tabular-nums;
}
.birthday-header {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-rows: 30px 18px;
  align-content: center;
  align-items: center;
  min-height: 68px;
  gap: 3px 12px;
}
.birthday-info-card { grid-row: 1 / 3; }
/* Size the single bow independently of the four-star strip. */
.birthday-info-card :deep(.card-artwork__stars) { width: 13px; height: 13px; }
.birthday-info-card :deep(.card-artwork__star) { flex-basis: 100%; width: 100%; }
.birthday-info-title {
  display: flex;
  align-items: center;
  gap: 7px;
  font-size: 16px;
  font-weight: 750;
  line-height: 1.25;
  white-space: nowrap;
}
.birthday-occasion {
  padding: 2px 6px;
  border-radius: 6px;
  background: color-mix(in srgb, var(--birthday-color) 22%, transparent);
  color: var(--birthday-ink);
  font-size: 10.5px;
  font-weight: 600;
}
.birthday-info-meta { font-size: 12px; color: var(--birthday-muted); }
.birthday-card-id {
  font-size: 11px;
  color: var(--birthday-muted);
  text-align: right;
}
.birthday-zones {
  justify-self: end;
  gap: 2px;
  padding: 2px;
  border-radius: 999px;
}
.birthday-zones :deep(.desktop-tab-track) { inset: 0; }
.birthday-zones :deep(.primary-tab-button) {
  z-index: 3;
  min-height: 26px;
  padding: 4px 8px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.25;
  color: var(--birthday-muted);
}
.birthday-zones :deep(.primary-tab-button.active) { color: var(--birthday-ink); }
.birthday-status {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-top: 7px;
  padding: 4px 10px;
  background: color-mix(in srgb, var(--birthday-accent) 13%, transparent);
  border-radius: 999px;
  font-size: 11.5px;
  line-height: 16px;
  font-weight: 600;
}
.birthday-status::before, .birthday-track.active strong::before {
  content: '';
  flex: none;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--birthday-accent);
}
.birthday-axis {
  position: relative;
  margin: 5px 0;
  padding: 36px 0 2px;
  border-block: 1px solid var(--birthday-line);
}
.birthday-days {
  display: grid;
  grid-template-columns: repeat(var(--count), minmax(0, 1fr));
  position: absolute;
  inset: 0 0 0 var(--label);
  font-size: 11px;
  color: var(--birthday-ink);
  text-align: center;
}
.birthday-days > div { padding-top: 2px; }
.birthday-days span { display: grid; place-items: center; font-size: 10px; line-height: 13px; height: 13px; margin-inline: -4px; }
.birthday-days b {
  display: grid;
  place-items: center;
  width: min(100%, 20px);
  aspect-ratio: 1;
  margin: auto;
  font-weight: 500;
}
.birthday-days .is-birthday {
  background: color-mix(in srgb, var(--birthday-accent) var(--birthday-glow), transparent);
  font-weight: 750;
}
.birthday-days .is-today b {
  border-radius: 50%;
  color: var(--birthday-today-ink);
  background: var(--birthday-accent);
  font-weight: 750;
}
.birthday-track, .birthday-exchange {
  display: grid;
  grid-template-columns: var(--label) minmax(0, 1fr);
  align-items: center;
  position: relative;
}
.birthday-track {
  width: 100%;
  min-height: 29px;
  padding: 0;
  background: transparent;
  border: 0;
  color: inherit;
  font: inherit;
  font-variant-numeric: tabular-nums;
  text-align: left;
  cursor: pointer;
}
.birthday-track strong, .birthday-exchange strong {
  font-size: 12px;
  font-weight: 550;
  padding-left: 10px;
}
.birthday-track.active strong, .birthday-track[aria-pressed=true] strong { font-weight: 750; }
.birthday-track.active strong::before { position: absolute; left: 0; top: calc(50% - 2.5px); }
.birthday-period { font-size: 11px; line-height: 14px; }
.birthday-rail {
  display: block;
  position: relative;
  height: 6px;
  background: color-mix(in srgb, var(--birthday-ink) 6%, transparent);
  border-radius: 4px;
  margin-bottom: 2px;
}
.birthday-rail i {
  position: absolute;
  height: 100%;
  border-radius: inherit;
  background: var(--birthday-accent);
  opacity: .5;
}
.active .birthday-rail i { opacity: 1; }
.past .birthday-rail i { opacity: .42; }
.past { opacity: .76; }
.birthday-notes { font-size: 11px; line-height: 16px; }
.birthday-exchange { margin-bottom: 2px; grid-template-columns: max-content 1fr; gap: 10px; }
.birthday-exchange strong { padding-left: 0; }
.birthday-live {
  display: flex;
  flex-wrap: wrap;
  column-gap: 10px;
  letter-spacing: -.15px;
  overflow: clip;
}
.birthday-live span { position: relative; }
.birthday-live span + span::before {
  content: '';
  position: absolute;
  left: -6px;
  top: 7px;
  width: 2px;
  height: 2px;
  border-radius: 50%;
  background: currentColor;
}
.birthday-tip { color: var(--birthday-muted); }
@media (max-width: 520px) {
  .birthday-scroll { --label: 70px; padding: 9px 10px; }
  .birthday-header { column-gap: clamp(6px, 3vw - 3px, 12px); }
  .birthday-info-title { gap: 5px; font-size: 15px; }
  .birthday-occasion { padding-inline: 4px; }
  .birthday-zones :deep(.primary-tab-button) { padding-inline: 5px; }
  .birthday-days span { font-size: 9px; white-space: nowrap; }
  .birthday-stage { padding-inline: 5px; font-size: 10px; }
}
</style>
