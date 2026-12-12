<template>
  <Transition :css="false" :appear="appear" :persisted="shown !== undefined"
    @before-enter="enableSurface" @enter="motion.enter" @leave="motion.leave"
    @enter-cancelled="motion.cancel" @leave-cancelled="cancelLeavingSurface"
    @before-leave="disableSurface" @after-leave="releaseSurface">
    <slot :present="retained" />
  </Transition>
</template>

<script setup>
import { ref, watch } from 'vue';
import { useUiSurfaceMotion } from '../../ui/useUiSurfaceMotion.js';
const props = defineProps({
  kind: { type: String, default: 'popover', validator: value => ['popover', 'dialog', 'feedback', 'navigation', 'drawer', 'fade'].includes(value) },
  edge: { type: String, default: 'right', validator: value => ['right', 'bottom', 'top', 'left'].includes(value) },
  appear: { type: Boolean, default: false },
  anchor: { type: [Object, Function, String], default: undefined },
  shown: { type: Boolean, default: undefined },
});
const motion = useUiSurfaceMotion(() => props.kind, () => props.edge, () => props.anchor);
// Lazily mount the slot and retain its v-show node only through the leave.
// A reopening declaratively cancels the leave on the same DOM element.
const retained = ref(props.shown === true);
watch(() => props.shown, visible => { if (visible) retained.value = true; }, { flush: 'sync' });
const releaseSurface = () => { if (props.shown === false) retained.value = false; };
// A responsive drawer can change edges during rotation or resize. Settle its
// old direction before letting the new layout accept input.
watch(() => [props.kind, props.edge], motion.finish);

// Leaving surfaces stop accepting pointer and keyboard input immediately.
// Vue owns cancellation and v-show display; reopening remains interruptible.
const enableSurface = element => { element.inert = false; };
const disableSurface = element => { element.inert = true; };
const cancelLeavingSurface = element => { motion.cancel(element); enableSurface(element); };
</script>
