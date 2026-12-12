<template>
<UiSurfaceTransition kind="navigation">
<aside v-show="!navCollapsed" :inert="navCollapsed" data-feature-view="song-navigation-panel" data-feature-page="songs" v-liquid-glass="!navCollapsed" class="stats-nav card-panel ui-liquid-glass ui-liquid-glass--prominent ui-glass-optical-detail" :class="{ 'mobile-floating': isNavTopLayout, 'is-collapsed': navCollapsed, 'is-open': !navCollapsed }">
        <button class="pjsk-ui-action nav-collapse-fab" data-ui-motion-swell="true" @click="setNavCollapsed(true)" title="收起统计菜单">
          <PanelLeftClose :size="16" :stroke-width="1.85" aria-hidden="true" />
        </button>

        <div class="nav-quick-wrap">
          <div ref="navScroll" class="nav-scroll" :class="{ 'has-active-glider': indicatorStyle }">
              <span class="nav-active-glider" :class="{ 'is-ready': indicatorReady }" :style="indicatorStyle" aria-hidden="true"></span>
            <div v-for="group in navGroups" :key="group.id" class="nav-group">
              <button
                class="pjsk-ui-action nav-link nav-link-main"
                :class="{ active: isGroupActive(group) }"
                :title="group.title"
                  :data-nav-target="group.id"
                @click="handleParentNavClick(group)"
              >
                {{ group.title }}
              </button>
              <div v-if="group.children?.length && isGroupExpanded(group)" class="nav-sub-list">
                <button
                  v-for="item in group.children"
                  :key="item.id"
                  class="pjsk-ui-action nav-link nav-link-sub"
                  :class="{ active: activeNavId === item.id, 'is-duo-subanchor': isNestedNavChild(item) }"
                  v-show="shouldShowNavChild(item)"
                  :title="item.title"
                  :data-nav-target="item.id"
                  @click="handleChildNavClick(group, item)"
                >
                  {{ item.title }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </aside>
</UiSurfaceTransition>
</template>

<script setup>
import { PanelLeftClose } from 'lucide-vue-next';
import UiSurfaceTransition from '../../components/ui/UiSurfaceTransition.vue';
import { useStatsNavIndicator } from '../../composables/useStatsNavIndicator.js';


/** Feature view: native markup and callbacks are preserved; state remains in its controller. */
const props = defineProps(["isNavTopLayout","navCollapsed","setNavCollapsed","navGroups","isGroupActive","handleParentNavClick","isGroupExpanded","activeNavId","isNestedNavChild","handleChildNavClick","shouldShowNavChild"]);

const { navScroll, indicatorReady, indicatorStyle } = useStatsNavIndicator({
  getActiveId: () => props.activeNavId,
  isCollapsed: () => props.navCollapsed,
  getGroups: () => props.navGroups,
  isGroupExpanded: group => props.isGroupExpanded(group),
  isChildVisible: item => props.shouldShowNavChild(item),
});
</script>
