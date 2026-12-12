const STEPS = 60;
const PEAK_OFFSET = 0.47;
const DAMPING = 0.74;
const FREQUENCY = Math.sqrt(1 - DAMPING ** 2);
const PEAK_TIME = Math.PI / FREQUENCY;
const PEAK = 1 + Math.exp(-DAMPING * PEAK_TIME);
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const mix = (from, to, progress) => from + (to - from) * progress;
const smooth = value => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };

function spring(offset) {
  if (offset >= PEAK_OFFSET) {
    const settle = smooth((offset - PEAK_OFFSET) / (1 - PEAK_OFFSET));
    return 1 + (PEAK - 1) * (1 - settle) ** 1.4;
  }
  const time = offset / PEAK_OFFSET * PEAK_TIME;
  const phase = FREQUENCY * time;
  return 1 - Math.exp(-DAMPING * time) * (Math.cos(phase) + DAMPING / FREQUENCY * Math.sin(phase));
}

const samples = Array.from({ length: STEPS + 1 }, (_, step) => {
  const offset = step / STEPS;
  return {
    offset,
    growX: spring(1 - (1 - offset) ** 1.22),
    growY: spring(offset),
    contract: 1 - (1 - offset) ** 2.8,
    shellIn: smooth(offset / 0.18),
    shellOut: smooth((offset - 0.16) / 0.84),
    contentIn: smooth((offset - 0.11) / 0.32),
    contentOut: smooth(offset / 0.48),
  };
});

export function resolveSurfaceAnchor(panel, trigger, edge) {
  const bottom = edge === 'bottom';
  const triggerX = trigger ? trigger.left + trigger.width / 2 - panel.left : edge === 'top' ? panel.width / 2 : edge === 'left' ? 0 : panel.width;
  const triggerY = trigger ? trigger.top + trigger.height / 2 - panel.top : bottom ? panel.height : 0;
  const x = clamp(triggerX, 0, panel.width);
  const y = edge === 'top' ? 0 : clamp(triggerY, 0, panel.height);
  // Distant activity rows still open from the top toolbar's space.
  const dy = edge === 'top'
    ? (triggerY <= 0 ? clamp(triggerY, -24, 0) : -10)
    : clamp(triggerY - y, -26, 26);
  return { x, y, dx: clamp(triggerX - x, -20, 20), dy, contentOffset: bottom ? 10 : -10 };
}

function readPreviousPose(previous, base) {
  if (!previous?.transform || previous.transform === 'none') return null;
  // Computed transforms exclude transform-origin. Remove any resting transform
  // before extracting the anchor motion from the interrupted matrix.
  const matrix = new DOMMatrixReadOnly(base === 'none' ? undefined : base).inverse()
    .multiply(new DOMMatrixReadOnly(previous.transform));
  return {
    scaleX: Math.hypot(matrix.a, matrix.b), scaleY: Math.hypot(matrix.c, matrix.d),
    x: matrix.m41, y: matrix.m42,
  };
}

function foldedScales(width, height, opening) {
  if (width <= 460) {
    if (height > width * 1.35) return opening ? [0.34, 0.24] : [0.42, 0.32];
    return opening ? [0.34, 0.28] : [0.44, 0.36];
  }
  if (width <= 960) return opening ? [0.78, 0.64] : [0.84, 0.74];
  return opening ? [0.88, 0.74] : [0.92, 0.82];
}

const rest = { scaleX: 1, scaleY: 1, x: 0, y: 0 };

export function createAnchoredSurfaceFrames({ width, height, anchor, opening, normal, previous, content = false }) {
  const [scaleX, scaleY] = content ? [1, 1] : foldedScales(width, height, opening);
  const folded = { scaleX, scaleY, x: content ? 0 : anchor.dx, y: content ? anchor.contentOffset : anchor.dy };
  const start = readPreviousPose(previous, normal.transform) ?? (opening ? folded : rest);
  const end = opening ? rest : folded;
  const startOpacity = Number(previous?.opacity ?? (opening ? 0 : normal.opacity));
  const endOpacity = opening ? Number(normal.opacity) : 0;
  const base = normal.transform === 'none' ? '' : `${normal.transform} `;
  return samples.map(sample => {
    const fade = opening ? content ? sample.contentIn : sample.shellIn : content ? sample.contentOut : sample.shellOut;
    // An axis already past its resting size settles directly on a reversal.
    const progressX = opening && start.scaleX <= 1 ? sample.growX : sample.contract;
    const progressY = opening && start.scaleY <= 1 ? sample.growY : sample.contract;
    const movement = content ? fade : progressY;
    const x = mix(start.x, end.x, movement);
    const y = mix(start.y, end.y, movement);
    const sx = mix(start.scaleX, end.scaleX, progressX);
    const sy = mix(start.scaleY, end.scaleY, progressY);
    return {
      offset: sample.offset,
      opacity: mix(startOpacity, endOpacity, fade),
      transform: `${base}translate3d(${x}px, ${y}px, 0px) scale(${sx}, ${sy})`,
    };
  });
}
