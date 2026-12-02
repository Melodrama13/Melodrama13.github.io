import { nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, readonly, ref } from 'vue';

export function useProgressivePanelMount(panelIds, { initialCount = 2 } = {}) {
  const indices = new Map(panelIds.map((id, index) => [id, index]));
  const count = ref(Math.max(0, Math.min(panelIds.length, Math.trunc(initialCount))));
  let active = false;
  let frame = null;
  let timer = null;
  let navigationSequence = 0;

  const isPanelMounted = (id) => indices.get(id) < count.value;

  function cancelScheduledMount() {
    if (frame !== null) cancelAnimationFrame(frame);
    if (timer !== null) clearTimeout(timer);
    frame = timer = null;
  }

  function schedule() {
    if (!active || count.value >= panelIds.length || frame !== null || timer !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      // Leave this frame's paint ahead of the next Vue render.
      timer = setTimeout(() => {
        timer = null;
        count.value += 1;
        schedule();
      }, 0);
    });
  }

  function mountAll() {
    count.value = panelIds.length;
    cancelScheduledMount();
  }

  function mountUpTo(id) {
    const index = indices.get(id);
    if (index === undefined) return false;
    count.value = Math.max(count.value, index + 1);
    if (count.value === panelIds.length) cancelScheduledMount();
    return true;
  }

  function preparePanel(id) {
    if (!mountUpTo(id)) mountAll();
    return nextTick();
  }

  function withNavTarget(id, findTarget, resolvePanel, navigate) {
    const sequence = ++navigationSequence;
    if (findTarget(id)) return navigate();
    return preparePanel(resolvePanel(id)).then(() =>
      active && sequence === navigationSequence ? navigate() : false
    );
  }

  function pause() {
    active = false;
    navigationSequence += 1;
    cancelScheduledMount();
  }

  function resume() {
    active = true;
    schedule();
  }

  onMounted(resume);
  onActivated(resume);
  onDeactivated(pause);
  onBeforeUnmount(pause);
  return { mountedCount: readonly(count), isPanelMounted, mountUpTo, mountAll, preparePanel, withNavTarget, pause, resume };
}
