import { computed, isRef, nextTick, onActivated, onBeforeUnmount, onDeactivated, onMounted, readonly, ref, watch } from 'vue';

export function useProgressivePanelMount(panelIds, { initialCount = 2, isolatedPanelId = null } = {}) {
  const indices = new Map(panelIds.map((id, index) => [id, index]));
  const count = ref(Math.max(0, Math.min(panelIds.length, Math.trunc(initialCount))));
  const isolatedId = computed(() => {
    const raw = typeof isolatedPanelId === 'function'
      ? isolatedPanelId()
      : isRef(isolatedPanelId)
        ? isolatedPanelId.value
        : isolatedPanelId;
    const id = String(raw || '').trim();
    return indices.has(id) ? id : '';
  });
  let active = false;
  let frame = null;
  let timer = null;
  let navigationSequence = 0;

  const isPanelMounted = (id) => (isolatedId.value ? id === isolatedId.value : indices.get(id) < count.value);
  const mountedCount = computed(() => (isolatedId.value ? 1 : count.value));

  function cancelScheduledMount() {
    if (frame !== null) cancelAnimationFrame(frame);
    if (timer !== null) clearTimeout(timer);
    frame = timer = null;
  }

  function schedule() {
    if (isolatedId.value || !active || count.value >= panelIds.length || frame !== null || timer !== null) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      // Leave this frame's paint ahead of the next Vue render.
      timer = setTimeout(() => {
        timer = null;
        if (isolatedId.value) return;
        count.value += 1;
        schedule();
      }, 0);
    });
  }

  function mountAll() {
    if (isolatedId.value) return;
    count.value = panelIds.length;
    cancelScheduledMount();
  }

  function mountUpTo(id) {
    if (isolatedId.value) return id === isolatedId.value;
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

  watch(isolatedId, (nextId) => {
    if (nextId) {
      cancelScheduledMount();
    } else if (active) {
      schedule();
    }
  });

  onMounted(resume);
  onActivated(resume);
  onDeactivated(pause);
  onBeforeUnmount(pause);
  return { mountedCount: readonly(mountedCount), isPanelMounted, mountUpTo, mountAll, preparePanel, withNavTarget, pause, resume };
}
