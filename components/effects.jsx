"use client";
// The three "living floor" effects, sharing one device check:
//   ParticleField   — the hero's dot floor scatters under the pointer (WebGL, capable desktops only)
//   BlueprintReveal — a liquid blob under the pointer shows a tile's blueprint (CSS mask, any hover device)
//   useJelly        — widgets lag a scroll and wobble back (CSS variable, capable desktops only)
// Every fallback is the calm, static design: the CSS dot floor, the plain tile, still widgets.
import { useEffect, useRef, useState } from "react";
import { effectsTier, jellyPush, jellySettled, jellyStep } from "@lib/effects";

const REDUCED = "(prefers-reduced-motion: reduce)";

function readTier() {
  const canvas = document.createElement("canvas");
  let webgl = false;
  try {
    webgl = Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
  } catch {}
  return effectsTier({
    reducedMotion: matchMedia(REDUCED).matches,
    coarsePointer: matchMedia("(pointer: coarse)").matches,
    width: innerWidth,
    saveData: navigator.connection?.saveData === true,
    memory: navigator.deviceMemory,
    cores: navigator.hardwareConcurrency,
    webgl,
  });
}

let cachedTier = null; // the device doesn't change during a visit; reduced motion can, and is re-checked
const tier = () => (matchMedia(REDUCED).matches ? "off" : (cachedTier ??= readTier()));

/** "high" | "low" | "off", or null before the first render on the client. */
export function useEffectsTier() {
  const [value, setValue] = useState(null);
  useEffect(() => {
    setValue(tier());
    const mq = matchMedia(REDUCED);
    const onChange = () => setValue(tier());
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return value;
}

/**
 * The page's particle floor. Behind its siblings, never catches the pointer. On anything but a capable desktop
 * it renders nothing, and the page's own CSS dot floor shows through: the same picture, standing still.
 * Measured (5 Dec, 1440×900 viewport, 1.25× DPR, 60 Hz): the full-page layer holds about 10,900 dots and a
 * 3 s pointer sweep across it dropped no frames (median 16.4 ms, p95 17.1 ms). The count follows the viewport
 * on the 11 px half-grid, capped at 14,000, and a 60-frame benchmark during the intro thins the extra dots on
 * devices that can't hold about 50 fps. Scrolling only moves a uniform; nothing is rebuilt.
 */
export function ParticleField() {
  const ref = useRef(null);
  const level = useEffectsTier();
  useEffect(() => {
    if (level !== "high") return;
    let stop = () => {};
    let cancelled = false;
    import("./particles")
      .then(({ startParticles }) => {
        if (!cancelled) stop = startParticles(ref.current);
      })
      .catch(() => {}); // no WebGL after all: the CSS floor stays
    return () => {
      cancelled = true;
      stop();
    };
  }, [level]);
  // Fixed to the viewport, behind everything: the whole page's floor, not one section
  return <div ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10" />;
}

/**
 * A blueprint drawing (children) revealed through a liquid blob that follows the pointer over the parent
 * element. Two blobs on springs of different stiffness: the trailing one stretches the shape like a drop.
 * Decorative only (aria-hidden); the parent stays fully clickable.
 */
export function BlueprintReveal({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    const layer = ref.current;
    const host = layer?.parentElement;
    if (!host || !matchMedia("(hover: hover) and (pointer: fine)").matches || matchMedia(REDUCED).matches) return;
    const RADIUS = 74;
    const s = { ax: 0, ay: 0, bx: 0, by: 0, tx: 0, ty: 0, r: 0 };
    let inside = false;
    let raf = 0;
    const tick = () => {
      s.ax += (s.tx - s.ax) * 0.32;
      s.ay += (s.ty - s.ay) * 0.32;
      s.bx += (s.ax - s.bx) * 0.11;
      s.by += (s.ay - s.by) * 0.11;
      const speed = Math.hypot(s.ax - s.bx, s.ay - s.by);
      s.r += ((inside ? RADIUS + Math.min(speed * 0.25, 18) : 0) - s.r) * 0.16;
      const st = layer.style;
      st.setProperty("--ax", `${s.ax.toFixed(1)}px`);
      st.setProperty("--ay", `${s.ay.toFixed(1)}px`);
      st.setProperty("--bx", `${s.bx.toFixed(1)}px`);
      st.setProperty("--by", `${s.by.toFixed(1)}px`);
      st.setProperty("--r", `${s.r.toFixed(1)}px`);
      const resting = inside ? speed < 0.3 && Math.abs(s.tx - s.ax) < 0.3 && Math.abs(s.ty - s.ay) < 0.3 : s.r < 0.5;
      if (!inside && resting) st.setProperty("--r", "0px");
      raf = resting ? 0 : requestAnimationFrame(tick);
    };
    const start = () => {
      if (!raf) raf = requestAnimationFrame(tick);
    };
    const move = (e) => {
      const r = host.getBoundingClientRect();
      s.tx = e.clientX - r.left;
      s.ty = e.clientY - r.top;
      if (!inside && s.r < 1) Object.assign(s, { ax: s.tx, ay: s.ty, bx: s.tx, by: s.ty });
      inside = true;
      start();
    };
    const leave = () => {
      inside = false;
      start();
    };
    host.addEventListener("pointermove", move);
    host.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      host.removeEventListener("pointermove", move);
      host.removeEventListener("pointerleave", leave);
    };
  }, []);
  return (
    <span ref={ref} className="blueprint" aria-hidden="true">
      {children}
    </span>
  );
}

/**
 * Card tilt: one listener on the board scroller (not one per card) tips the card under the pointer toward it
 * in 3D and moves a soft light across it (--tx, --ty, --sx, --sy on its .tilt wrapper). The wrapper sits
 * inside the drag handle, so the drag library never measures a tilted element. Capable desktops only;
 * `pausedRef.current` true (a drag) flattens every card.
 */
export function useCardTilt(scrollerRef, { pausedRef, ready = true } = {}) {
  useEffect(() => {
    const root = scrollerRef.current;
    if (!ready || !root || tier() !== "high" || !matchMedia("(hover: hover) and (pointer: fine)").matches) return;
    let current = null;
    let raf = 0;
    let last = null;
    const flatten = (el) => {
      el.style.removeProperty("--tx");
      el.style.removeProperty("--ty");
      el.removeAttribute("data-tilt");
    };
    const apply = () => {
      raf = 0;
      const e = last;
      const el = pausedRef?.current ? null : e.target.closest?.(".tilt");
      if (current && current !== el) flatten(current);
      current = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width; // 0..1 across the card
      const y = (e.clientY - r.top) / r.height;
      el.style.setProperty("--tx", ((0.5 - y) * 7).toFixed(2)); // tip up to about 3.5 degrees
      el.style.setProperty("--ty", ((x - 0.5) * 9).toFixed(2));
      el.style.setProperty("--sx", `${(x * 100).toFixed(1)}%`);
      el.style.setProperty("--sy", `${(y * 100).toFixed(1)}%`);
      el.setAttribute("data-tilt", "on");
    };
    const move = (e) => {
      last = e;
      if (!raf) raf = requestAnimationFrame(apply); // at most one update per frame
    };
    const leave = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      if (current) flatten(current);
      current = null;
    };
    root.addEventListener("pointermove", move, { passive: true });
    root.addEventListener("pointerleave", leave);
    root.addEventListener("pointerdown", leave); // a press may start a drag: stand the card up first
    return () => {
      leave();
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerleave", leave);
      root.removeEventListener("pointerdown", leave);
    };
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps -- refs are stable
}

/**
 * Jelly scroll: while `source` scrolls (the window when no sourceRef), writes a springy --jelly value
 * (px, about ±12) on `target`. Widgets with .jelly-x / .jelly-y read it, so they lag and wobble back.
 * No loop runs unless something scrolled. `pausedRef.current` true (a card being dragged) freezes it at 0.
 */
export function useJelly(targetRef, { axis = "y", sourceRef, pausedRef, ready = true } = {}) {
  useEffect(() => {
    const target = targetRef.current;
    const source = sourceRef ? sourceRef.current : window;
    if (!ready || !target || !source || tier() !== "high") return;
    const pos = () => (sourceRef ? (axis === "x" ? source.scrollLeft : source.scrollTop) : axis === "x" ? scrollX : scrollY);
    let last = pos();
    let push = 0;
    let s = { v: 0, w: 0 };
    let raf = 0;
    const tick = () => {
      s = jellyStep(s, push);
      push *= 0.6;
      const done = jellySettled(s, push) || pausedRef?.current;
      if (done) s = { v: 0, w: 0 };
      target.style.setProperty("--jelly", s.v.toFixed(2));
      raf = done ? 0 : requestAnimationFrame(tick);
    };
    const onScroll = () => {
      const p = pos();
      const delta = p - last;
      last = p;
      if (pausedRef?.current) return;
      push = jellyPush(push, delta);
      if (!raf) raf = requestAnimationFrame(tick);
    };
    source.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      source.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
      target.style.removeProperty("--jelly");
    };
  }, [ready, axis]); // eslint-disable-line react-hooks/exhaustive-deps -- refs are stable
}
