// Particle Scatter: the page's dot-grid floor, redrawn on the GPU across the whole viewport so the cursor can sweep through it.
// Loaded with import() only on capable desktops (see ParticleField), so phones never download three.js.
//
// At rest the particles sit exactly on the floor's 22 px dots, so the hero looks like the rest of the page.
// Moving the pointer leaves a fading trail; dots near it are pushed aside, swirl a little, flush into the
// palette colours, and drift home as the trail fades. Extra dots on the half-grid are invisible at rest and
// only show while scattered, which makes the scatter fuller without changing the calm state.
//
// One THREE.Points draw call; all motion is computed in the vertex shader from the trail, so the CPU does
// no per-particle work and the loop stops completely once the trail has faded.
import { BufferGeometry, Color, Float32BufferAttribute, OrthographicCamera, Points, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderer } from "three";

const GRID = 22; // must match the body background-size in app/globals.css
const HALF = GRID / 2;
const TRAIL = 10;
const PALETTE = ["#7c5cff", "#ff7a45", "#10a99b", "#f2b100", "#ff5c9d", "#3b8cff"];
const REST_ALPHA = 0.07; // the floor dots: rgb(23 19 31 / 0.07)
const MAX_POINTS = 14000; // hard cap; a 1440×900 viewport needs about 11,000 (see the benchmark note in ParticleField)

const vertexShader = /* glsl */ `
  uniform vec3 uTrail[${TRAIL}];
  uniform vec2 uRes;
  uniform vec2 uShift;
  uniform float uIntro;
  uniform float uPx;
  attribute float aRest;
  attribute vec3 aHue;
  attribute float aSeed;
  varying float vEnergy;
  varying float vAlpha;
  varying vec3 vHue;

  void main() {
    vec2 p = position.xy + uShift; // follow the page scroll, so dots stay on the floor grid
    vec2 push = vec2(0.0);
    float energy = 0.0;
    for (int i = 0; i < ${TRAIL}; i++) {
      vec3 t = uTrail[i];
      vec2 d = p - t.xy;
      float r2 = dot(d, d);
      float f = t.z * exp(-r2 / 6400.0);           // about an 80 px reach
      vec2 n = d * inversesqrt(r2 + 1.0);
      push += (n * 34.0 + vec2(-n.y, n.x) * (aSeed - 0.5) * 36.0) * f;  // out, plus a little swirl
      energy += f;
    }
    // Fade the effect out near the edges, so nothing is cut off by the canvas border
    vec2 edge = min(p, uRes - p);
    float fade = clamp(min(edge.x, edge.y) / 70.0, 0.0, 1.0);
    push *= fade * (0.55 + aSeed * 0.9);
    energy = min(energy * fade, 1.0);

    // Intro: dots start scattered and settle onto the floor
    float intro = 1.0 - uIntro;
    vec2 from = vec2(fract(aSeed * 91.7) - 0.5, fract(aSeed * 37.3) - 0.5) * 120.0;
    p += push + from * intro * intro;
    energy = max(energy, intro * 0.9);

    vEnergy = energy;
    vHue = aHue;
    vAlpha = mix(aRest, 0.8, energy);
    gl_PointSize = (2.0 + 2.6 * energy * aSeed) * uPx;
    gl_Position = vec4(p.x / uRes.x * 2.0 - 1.0, 1.0 - p.y / uRes.y * 2.0, 0.0, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  uniform vec3 uInk;
  varying float vEnergy;
  varying float vAlpha;
  varying vec3 vHue;
  void main() {
    vec2 c = gl_PointCoord - 0.5;
    if (dot(c, c) > 0.25) discard;
    gl_FragColor = vec4(mix(uInk, vHue, smoothstep(0.0, 0.6, vEnergy)), vAlpha);
  }
`;

/** Starts the particle floor inside `box` (a positioned element). Returns a cleanup function. */
export function startParticles(box) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: false, powerPreference: "low-power" });
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;";
  box.appendChild(canvas);
  // Cover the CSS floor dots here: the particles redraw them in the same places
  box.style.backgroundColor = "var(--color-canvas)";

  const trail = Array.from({ length: TRAIL }, () => new Vector3(0, 0, 0));
  const material = new ShaderMaterial({
    uniforms: {
      uTrail: { value: trail },
      uRes: { value: new Vector2(1, 1) },
      uShift: { value: new Vector2(0, 0) },
      uIntro: { value: 0 },
      uPx: { value: dpr },
      uInk: { value: new Color("#17131f") },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const geometry = new BufferGeometry();
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  const scene = new Scene();
  scene.add(points);
  const camera = new OrthographicCamera(); // unused by the shader, required by render()

  let floorCount = 0; // dots that match the page floor; always drawn
  let extraCount = 0; // half-grid dots that only show while scattered; the benchmark may drop some

  // The layer is fixed to the viewport. The floor dots sit at 11 + 22n px from the document's top-left corner,
  // a pattern that repeats every 22 px, so the dots are laid for scroll 0 (one cell extra on each side)
  // and shifted by the scroll modulo 22: the page scrolls, the dots move with the floor, nothing is rebuilt.
  const follow = () => material.uniforms.uShift.value.set(-(window.scrollX % GRID), -(window.scrollY % GRID));
  const build = () => {
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    material.uniforms.uRes.value.set(w, h);
    follow();
    const floor = [];
    const extra = [];
    for (let y = HALF; y < h + GRID; y += HALF) {
      for (let x = HALF; x < w + GRID; x += HALF) {
        const onFloor = Math.round(x / HALF) % 2 === 1 && Math.round(y / HALF) % 2 === 1;
        (onFloor ? floor : extra).push(x, y);
      }
    }
    // Shuffle the extras so dropping the tail (benchmark) thins them evenly
    for (let i = extra.length / 2 - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [extra[2 * i], extra[2 * j]] = [extra[2 * j], extra[2 * i]];
      [extra[2 * i + 1], extra[2 * j + 1]] = [extra[2 * j + 1], extra[2 * i + 1]];
    }
    floorCount = floor.length / 2;
    extraCount = Math.min(extra.length / 2, Math.max(0, MAX_POINTS - floorCount));
    const n = floorCount + extraCount;
    const pos = new Float32Array(n * 3);
    const rest = new Float32Array(n);
    const hue = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    const color = new Color();
    for (let i = 0; i < n; i++) {
      const src = i < floorCount ? floor : extra;
      const k = i < floorCount ? i : i - floorCount;
      pos[i * 3] = src[k * 2];
      pos[i * 3 + 1] = src[k * 2 + 1];
      rest[i] = i < floorCount ? REST_ALPHA : 0;
      color.set(PALETTE[(i * 7 + (i >> 3)) % PALETTE.length]);
      hue.set([color.r, color.g, color.b], i * 3);
      seed[i] = Math.random();
    }
    geometry.setAttribute("position", new Float32BufferAttribute(pos, 3));
    geometry.setAttribute("aRest", new Float32BufferAttribute(rest, 1));
    geometry.setAttribute("aHue", new Float32BufferAttribute(hue, 3));
    geometry.setAttribute("aSeed", new Float32BufferAttribute(seed, 1));
    geometry.setDrawRange(0, n);
    box.dataset.particles = String(n);
  };

  // ---- Animation loop: runs only during the intro and while the trail is fading, and only when visible ----
  let raf = 0;
  let visible = true;
  let last = 0;
  let intro = 0;
  let head = 0;
  const lastPoint = { x: -1e4, y: -1e4 };
  const deltas = []; // frame times for the benchmark

  const frame = (now) => {
    raf = 0;
    const dt = last ? Math.min(now - last, 64) : 16.7;
    last = now;
    if (deltas.length < 60) deltas.push(dt); // the intro alone runs about 84 frames
    intro = Math.min(1, intro + dt / 1400);
    material.uniforms.uIntro.value = 1 - (1 - intro) ** 3;
    let active = intro < 1;
    const decay = 0.93 ** (dt / 16.7);
    for (const t of trail) {
      t.z = t.z > 0.01 ? t.z * decay : 0;
      if (t.z) active = true;
    }
    renderer.render(scene, camera);
    if (deltas.length === 60) benchmark();
    if (active && visible) raf = requestAnimationFrame(frame);
    else last = 0;
  };
  const kick = () => {
    if (!raf && visible) raf = requestAnimationFrame(frame);
  };

  // If this GPU can't hold ~60 fps, draw fewer of the extra dots. The floor dots are never dropped.
  const benchmark = () => {
    deltas.push(Infinity); // run once
    const sorted = deltas.slice(1, 60).sort((a, b) => a - b); // skip the first frame: it includes setup
    const median = sorted[29];
    box.dataset.frameMs = median.toFixed(1);
    if (median > 20) {
      extraCount = Math.floor(extraCount / (median > 33 ? 4 : 2));
      geometry.setDrawRange(0, floorCount + extraCount);
      box.dataset.particles = String(floorCount + extraCount);
    }
  };

  const onMove = (e) => {
    if (!visible) return;
    const r = box.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    if (x < -80 || y < -80 || x > r.width + 80 || y > r.height + 80) return;
    const dist = Math.hypot(x - lastPoint.x, y - lastPoint.y);
    if (dist < 7) return;
    lastPoint.x = x;
    lastPoint.y = y;
    trail[head].set(x, y, Math.min(1, 0.35 + dist / 40)); // faster sweeps scatter harder
    head = (head + 1) % TRAIL;
    kick();
  };

  // Pause when the hero is off screen or the tab is hidden
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting && !document.hidden;
    kick();
  });
  io.observe(box);
  const onVisibility = () => {
    visible = !document.hidden;
    kick();
  };
  const ro = new ResizeObserver(() => {
    build();
    renderer.render(scene, camera);
  });
  ro.observe(box);

  let scrollFrame = 0;
  const onScroll = () => {
    follow();
    if (!raf && !scrollFrame)
      scrollFrame = requestAnimationFrame(() => {
        scrollFrame = 0;
        renderer.render(scene, camera);
      });
  };

  build();
  window.addEventListener("pointermove", onMove, { passive: true });
  window.addEventListener("scroll", onScroll, { passive: true });
  document.addEventListener("visibilitychange", onVisibility);
  kick();

  return () => {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(scrollFrame);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("scroll", onScroll);
    document.removeEventListener("visibilitychange", onVisibility);
    io.disconnect();
    ro.disconnect();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
    renderer.forceContextLoss(); // free the GL context now, not at garbage collection
    canvas.remove();
    box.style.backgroundColor = "";
  };
}
