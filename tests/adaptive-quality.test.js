import test from 'node:test';
import assert from 'node:assert/strict';
import { AdaptiveQuality, profiles, pixelRatioFor, initialLevel } from '../src/adaptive-quality.js';

function simulation(level) {
  const quality = new AdaptiveQuality(level);
  let now = 0;
  quality.sample(now);
  function run(fps, seconds) {
    for (let i = 0; i < fps * seconds; i++) quality.sample(now += 1000 / fps);
    return quality.level;
  }
  return { quality, run };
}

test('sustained pressure steps down, recovery takes longer, limits hold', () => {
  const { run } = simulation(3);
  assert.equal(run(40, 2), 3);
  assert.equal(run(40, 1), 2);
  assert.equal(run(20, 6), 0);
  assert.equal(run(60, 5), 0);
  assert.equal(run(60, 4), 1);
  assert.equal(run(60, 28), 3);
});

test('startup, resume and a single long stall do not lower quality', () => {
  const { quality, run } = simulation(3);
  run(60, 1);
  run(1, 1);
  assert.equal(run(60, 3), 3);
  quality.reset();
  run(1, 1);
  assert.equal(run(60, 3), 3);
  assert.equal(run(50, 10), 3);
});

test('failed upgrade incurs a cooldown, manual choice stays fixed', () => {
  const { quality, run } = simulation(1);
  assert.equal(run(60, 8), 2);
  assert.equal(run(20, 3), 1);
  assert.equal(run(60, 9), 1);
  assert.equal(run(60, 5), 2);
  quality.select('3');
  assert.equal(run(12, 10), 3);
  assert.equal(quality.fps, 12);
  quality.select('auto');
  assert.equal(run(20, 3), 2);
});

test('severe desktop pressure skips slow tiers and normal resolution returns first', () => {
  const { quality, run } = simulation(3);
  assert.equal(run(14,2),0);
  assert.equal(run(23,3),0);
  assert.equal(quality.reducedBuffer,true);
  assert.equal(run(60,2),0);
  assert.equal(quality.reducedBuffer,true);
  assert.equal(run(60,3),0);
  assert.equal(quality.reducedBuffer,false);
  assert.equal(run(60,4),1);
});

test('manual desktop quality keeps both resolution and coverage under heavy load', () => {
  const { quality, run } = simulation(0);
  run(12,3);
  assert.equal(quality.reducedBuffer,true);
  quality.select('0');
  assert.equal(run(12,8),0);
  assert.equal(quality.reducedBuffer,false);
  quality.select('3');
  assert.equal(run(12,8),3);
  assert.equal(quality.reducedBuffer,false);
});

test('startup hints and framebuffer budgets work across different displays', () => {
  assert.equal(initialLevel({}, 2000000), 3);
  assert.equal(initialLevel({ deviceMemory: 4 }, 2000000), 1);
  assert.equal(initialLevel({}, 8000000), 2);
  for (const [w,h,dpr] of [[1920,1080,1],[390,844,3],[3840,2160,2],[9000,400,1]]) {
    let previous = 0;
    for (const profile of profiles) {
      const ratio = pixelRatioFor(profile, w, h, dpr, 4096);
      assert.ok(ratio >= previous && ratio <= 2);
      assert.ok(Math.floor(w * ratio) * Math.floor(h * ratio) <= profile.pixels);
      assert.ok(Math.max(w, h) * ratio <= 4096);
      previous = ratio;
    }
  }
});
