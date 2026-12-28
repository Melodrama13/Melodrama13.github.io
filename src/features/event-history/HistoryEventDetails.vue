<template>
  <section v-if="details" class="history-event-details" :data-event-id="event.id" :style="{ '--event-detail-tint': themeColor }" aria-label="活动详情">
    <HistoryEventOverviewHeader :event="event" :presentation="presentation" :attribute-labels="attributeLabels" />

    <HistoryWorldLinkChapters v-if="isWorldLink" :event-id="event.id" :characters="characters" :presentation="presentation" />

    <section class="event-detail-section" aria-label="卡池信息">
      <div class="event-detail-section-heading"><h3><Layers :size="16" aria-hidden="true" />卡池信息</h3><span>{{ event.memberCards.length }} 张卡片</span></div>
      <div class="event-detail-pool-heading"><h4>{{ event.gacha_title || '卡池名称未收录' }}</h4><span v-if="event.gacha_type" class="event-detail-gacha-type event-detail-surface ui-liquid-glass ui-liquid-glass--chip" :data-gacha-type="event.gacha_type">{{ event.gacha_type === '联动_true' ? '联动限定' : event.gacha_type }}</span></div>
      <section v-for="group in details.groups" :key="group.key" class="event-detail-card-group" :data-card-group="group.key" :aria-label="group.label">
        <h4 class="event-detail-group-heading"><img v-if="group.icon" :src="`/elements/fes_${group.icon === 'bfes' ? 'bloom' : 'colorful'}.webp`" :alt="group.label" :title="group.label" loading="lazy" decoding="async" /><template v-else>{{ group.label }}</template><small>{{ group.cards.length }}</small></h4>
        <div class="event-detail-card-grid"><HistoryEventDetailCard v-for="card in group.cards" :key="`${card.CardID}-${card.Name}-${card.Affiliation}`" :card="card" :presentation="presentation" :card-media="cardMedia" :song-media="songMedia" :attribute-labels="attributeLabels" /></div>
      </section>
      <p v-if="!details.groups.length" class="event-detail-empty">暂无已实装卡片资料</p>
    </section>

    <section v-if="showReruns" class="event-detail-section" aria-label="卡池复刻">
      <div class="event-detail-section-heading"><h3><RotateCcw :size="16" aria-hidden="true" />卡池复刻</h3></div>
      <ol v-if="reruns.length" class="event-detail-reruns"><li v-for="rerun in reruns" :key="rerun.key" class="event-detail-surface ui-liquid-glass ui-liquid-glass--chip"><span>{{ rerun.label }}</span><time>{{ rerun.date }}</time></li></ol>
      <p v-else class="event-detail-empty">暂无复刻记录</p>
    </section>

    <HistoryEventSongDetails :key="event.song_id" :event="event" :presentation="presentation" :song-media="songMedia" />
  </section>
  <p v-else class="event-detail-empty">暂无活动资料</p>
</template>

<script setup>
import { computed } from 'vue';
import { Layers, RotateCcw } from 'lucide-vue-next';
import HistoryEventOverviewHeader from './HistoryEventOverviewHeader.vue';
import HistoryEventDetailCard from './HistoryEventDetailCard.vue';
import HistoryEventSongDetails from './HistoryEventSongDetails.vue';
import HistoryWorldLinkChapters from './HistoryWorldLinkChapters.vue';
const props = defineProps({ details: { type: Object, default: null }, presentation: { type: Object, required: true },
  cardMedia: { type: Object, required: true }, songMedia: { type: Object, required: true }, characters: { type: Array, default: () => [] }, attributeLabels: { type: Object, required: true } });
const event = computed(() => props.details?.event || {});
const isWorldLink = computed(() => /world\s*link|^wl(?:终章)?$/i.test(String(event.value.event_type || '')));
const themeColor = computed(() => event.value.banner ? props.presentation.getCharColor(event.value.banner) : event.value.unit ? props.presentation.getUnitColor(event.value.unit) : 'var(--precedent-accent)');
const showReruns = computed(() => /限定|联动/.test(String(event.value.gacha_type || '')));
const reruns = computed(() => ['rerun1', 'rerun2'].map((key, index) => ({ key, label: `第${index === 0 ? '一' : '二'}次复刻`, date: event.value[key] })).filter(item => item.date && item.date !== '-'));
</script>

<style scoped src="./styles/historyEventDetails.css"></style>
