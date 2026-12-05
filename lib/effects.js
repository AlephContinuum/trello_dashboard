// Visual effects rules. Pure (no DOM), so they are unit-tested; components/effects.jsx reads the real device.

/**
 * How much motion this device gets:
 * "off"  — the person asked for reduced motion: no particles, no jelly, no animated reveal.
 * "low"  — phones, touch screens, small screens, data saver, or weak hardware: static fallbacks only.
 * "high" — a capable desktop with WebGL: everything.
 */
export function effectsTier({ reducedMotion, coarsePointer, width, saveData, memory, cores, webgl }) {
  if (reducedMotion) return "off";
  if (coarsePointer || width < 768 || saveData || (memory && memory < 4) || (cores && cores < 4) || !webgl) return "low";
  return "high";
}

/**
 * One frame of the jelly spring: `v` chases `target` with a little overshoot, so a widget lags behind a
 * scroll and wobbles back. Under-damped on purpose (that is the jelly), and always comes to rest.
 */
export function jellyStep({ v, w }, target, stiffness = 0.14, damping = 0.74) {
  const nw = (w + (target - v) * stiffness) * damping;
  return { v: v + nw, w: nw };
}

/** True once the spring has stopped and nothing is pushing it, so the animation loop can end. */
export const jellySettled = ({ v, w }, target) => Math.abs(v) < 0.02 && Math.abs(w) < 0.02 && Math.abs(target) < 0.02;

/** Scroll distance in one event → how far widgets lag, capped so a fling never throws them across the page. */
export const jellyPush = (push, delta, gain = 0.35, max = 12) => Math.max(-max, Math.min(max, push + delta * gain));
