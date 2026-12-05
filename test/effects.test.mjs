import { test } from "node:test";
import assert from "node:assert/strict";
import { effectsTier, jellyPush, jellySettled, jellyStep } from "../lib/effects.js";

const desktop = { reducedMotion: false, coarsePointer: false, width: 1440, saveData: false, memory: 8, cores: 8, webgl: true };

test("effectsTier: reduced motion turns effects off, weak or touch devices get fallbacks", () => {
  assert.equal(effectsTier(desktop), "high");
  assert.equal(effectsTier({ ...desktop, reducedMotion: true }), "off");
  assert.equal(effectsTier({ ...desktop, reducedMotion: true, webgl: false }), "off");
  for (const weak of [{ coarsePointer: true }, { width: 600 }, { saveData: true }, { memory: 2 }, { cores: 2 }, { webgl: false }]) {
    assert.equal(effectsTier({ ...desktop, ...weak }), "low", JSON.stringify(weak));
  }
  // Browsers that don't report memory or cores (Safari, Firefox) are not punished for it
  assert.equal(effectsTier({ ...desktop, memory: undefined, cores: undefined }), "high");
});

test("jelly spring lags, overshoots a little, and comes to rest", () => {
  let s = { v: 0, w: 0 };
  let push = jellyPush(0, 200); // a big fling is capped
  assert.equal(push, 12);
  let peak = 0;
  let overshoot = false;
  let frames = 0;
  while (frames < 600) {
    s = jellyStep(s, push);
    push *= 0.6; // the push fades once scrolling stops
    peak = Math.max(peak, s.v);
    if (s.v < -0.05) overshoot = true;
    frames += 1;
    if (jellySettled(s, push)) break;
  }
  assert.ok(peak > 1 && peak <= 12, `peak ${peak}`);
  assert.ok(overshoot, "springs back past rest once: the wobble");
  assert.ok(frames < 120, `settles within 2 s at 60 fps, took ${frames} frames`);
  assert.equal(jellyPush(0, -200), -12);
});
