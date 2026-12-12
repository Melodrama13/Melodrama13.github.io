import { onActivated, onBeforeUnmount, onDeactivated, onMounted, ref, shallowRef, watch } from 'vue';

function getTargetBox(container) {
  const target = [...container.querySelectorAll('.nav-link-sub.active')]
    .find(link => link.offsetHeight > 0)
    ?? container.querySelector('.nav-link-main.active');
  if (!target?.offsetHeight) return null;

  const width = target.offsetWidth;
  const height = target.offsetHeight;
  let x = 0;
  let y = 0;
  let node = target;
  // The indicator and links use the same scrolling content coordinates.
  // Decorative transforms and the current scroll offset are irrelevant here.
  while (node && node !== container) {
    x += node.offsetLeft;
    y += node.offsetTop;
    node = node.offsetParent;
  }
  return node === container ? { x, y, width, height } : null;
}

/** Position one indicator on committed rows, outside of animation frames. */
export function useStatsNavIndicator({
  getActiveId, isCollapsed, getGroups, isGroupExpanded, isChildVisible = () => true
}) {
  const navScroll = shallowRef(null);
  const indicatorStyle = shallowRef(null);
  const indicatorReady = ref(false);
  let observer;
  let active = false;
  let readyFrame = 0;
  let previousBox;

  const stopTransition = () => {
    if (readyFrame) cancelAnimationFrame(readyFrame);
    readyFrame = 0;
    indicatorReady.value = false;
  };

  const update = (travel) => {
    const container = navScroll.value;
    if (!active || !container || isCollapsed()) {
      stopTransition();
      previousBox = undefined;
      return;
    }
    const box = getTargetBox(container);
    if (!box) {
      stopTransition();
      previousBox = undefined;
      indicatorStyle.value = null;
      return;
    }
    if (previousBox && box.x === previousBox.x && box.y === previousBox.y
      && box.width === previousBox.width && box.height === previousBox.height) return;

    if (!travel || !previousBox || !indicatorReady.value) {
      stopTransition();
      // Paint the static placement before enabling transitions. Neither
      // callback reads layout.
      readyFrame = requestAnimationFrame(() => {
        readyFrame = requestAnimationFrame(() => {
          readyFrame = 0;
          indicatorReady.value = true;
        });
      });
    }
    previousBox = box;
    indicatorStyle.value = {
      translate: `${box.x}px ${box.y}px`, width: `${box.width}px`, height: `${box.height}px`
    };
  };

  const connect = () => {
    observer?.disconnect();
    if (active && navScroll.value && typeof ResizeObserver === 'function') {
      observer ??= new ResizeObserver(() => update(false));
      observer.observe(navScroll.value);
    }
    update(false);
  };

  const activate = () => {
    if (active) return;
    active = true;
    connect();
  };
  const deactivate = () => {
    active = false;
    observer?.disconnect();
    stopTransition();
    previousBox = undefined;
  };

  const renderedChildren = () => getGroups().map(group =>
    isGroupExpanded(group) ? group.children?.filter(isChildVisible) : null);
  watch([getActiveId, isCollapsed, renderedChildren], () => update(true), { flush: 'post' });
  watch(navScroll, connect, { flush: 'post' });
  onMounted(activate);
  onActivated(activate);
  onDeactivated(deactivate);
  onBeforeUnmount(deactivate);

  return { navScroll, indicatorStyle, indicatorReady };
}
