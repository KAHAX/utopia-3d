import test from 'node:test';
import assert from 'node:assert/strict';
import { MeshPhysicalMaterial } from 'three';
import { MobileDetail } from '../src/mobile-eco.js';
import { AdaptiveQuality, profiles, mobileProfiles, pixelRatioFor } from '../src/adaptive-quality.js';

function phone(level = 1) {
  let now = 0;
  const q = new AdaptiveQuality(level, mobileProfiles);
  q.sample(now);
  function run(fps, seconds) {
    for (let i = 0; i < fps * seconds; i++) q.sample(now += 1000 / fps);
  }
  return { q, run };
}

test('eco is mobile only and has a smaller 3D budget than smooth', () => {
  const [eco, low] = mobileProfiles;
  assert.equal(eco.name, '省电');
  assert.deepEqual(mobileProfiles.slice(1).map(p => p.name), profiles.map(p => p.name));
  assert.equal(profiles[0].name, '流畅');
  assert.equal(eco.shadow + eco.fur + eco.bloom, 0);
  for (const [w,h] of [[390,844],[844,390],[1024,1366]]) {
    const ratio = p => pixelRatioFor(p, w, h, 3, 4096);
    assert.ok(ratio(eco) < ratio(low));
    assert.ok(ratio(eco)**2 * w * h <= 126001);
  }
});

test('5–15 fps skips straight to saver, recovery restores all five tiers', () => {
  for (const fps of [5, 10, 15]) {
    const { q, run } = phone(4);
    run(fps, 2.2);
    assert.equal(q.level, 0);
    run(fps, 3);
    assert.equal(q.reducedBuffer, true);
    run(60, 4);
    assert.equal(q.reducedBuffer, true);
    run(60, 3);
    assert.equal(q.reducedBuffer, false);
    assert.equal(q.level, 0);
    run(60, 36);
    assert.equal(q.level, 4);
  }
});

test('30 fps can stay on smooth and manual saver cannot be auto-upgraded', () => {
  const { q, run } = phone();
  run(30, 8);
  assert.equal(q.level, 1);
  q.select('0');
  run(12, 4);
  assert.equal(q.reducedBuffer, true);
  run(60, 16);
  assert.equal(q.level, 0);
  assert.equal(q.reducedBuffer, false);
  run(12, 4);
  q.select('1');
  assert.equal(q.reducedBuffer, false);
  run(10, 4);
  assert.equal(q.level, 1);
});

test('jade restores its transmission after a tier change even on lazy load', () => {
  const detail = new MobileDetail();
  const material = new MeshPhysicalMaterial({ transmission: .56 });
  detail.select(true);
  detail.registerJewelry([{ material }, { material }]);
  assert.equal(material.transmission, 0);
  detail.select(false);
  assert.equal(material.transmission, .56);
});
