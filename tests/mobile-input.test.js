import test from 'node:test';
import assert from 'node:assert/strict';
import { createTiltTracker } from '../src/mobile-input.js';
import { mobileProfiles, pixelRatioFor } from '../src/adaptive-quality.js';

const at = (beta, gamma, alpha = 0) => ({ alpha, beta, gamma });
const centered = p => Math.hypot(p.x, p.y) < .001;

test('neutral pose, dead zone, bounds and reset', () => {
  const t = createTiltTracker();
  assert.equal(t.read({beta:null,gamma:null},0), null);
  assert.ok(centered(t.read(at(70, 4),0)));
  assert.ok(centered(t.read(at(70.5, 4.3),0)));
  assert.ok(t.read(at(70, 16),0).x > .4);
  assert.equal(t.read(at(70, 40),0).x, 1);
  t.reset();
  assert.ok(centered(t.read(at(48, -7),0)));
  assert.ok(t.read(at(64, -7),0).y < -.5);
});

test('upright screen and equivalent angles do not cause sudden flips', () => {
  const t = createTiltTracker();
  t.read(at(89,0,359),0);
  assert.ok(centered(t.read(at(89,0,0),0)));
  assert.ok(centered(t.read(at(90,0,359),0)));
  assert.ok(t.read(at(100,0,359),0).y < -.35);
});

test('landscape recalibrates and remaps axes even without a compass', () => {
  const t = createTiltTracker();
  t.read(at(0,0,null),0);
  assert.ok(centered(t.read(at(0,55,null),90)));
  assert.ok(t.read(at(0,73,null),90).y > .65);
  assert.ok(centered(t.read(at(0,-55,null),270)));
  assert.ok(t.read(at(0,-37,null),270).y < -.65);
});

test('mobile buffer and fur budgets remain bounded on high-DPR screens', () => {
  for(const p of mobileProfiles) {
    const d = pixelRatioFor(p, 1024, 1366, 3, 4096);
    assert.ok(d<=1.85 && d*d*1024*1366 <= 1750001);
    assert.ok(p.fur<=8 && p.shadow<=1536);
  }
});
