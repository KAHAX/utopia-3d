import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone } from 'three';
import { MobileHair } from '../src/mobile-hair.js';

function makeHair() {
  const hair = new MobileHair();
  for (const name of ['Hair_Bang_C_02', 'Hair_Back_C_03', 'Hat_Pom']) {
    const bone = new Bone();
    bone.name = name;
    bone.rotation.set(.52, -.22, .34);
    hair.bindShort(bone, name.startsWith('Hat'), name.includes('Bang'), false);
  }
  hair.bindLong(new Bone(), 3);
  return hair;
}

const deflection = j => j.rest.angleTo(j.bone.quaternion);

test('quick reversals remain bounded at low and uneven frame rates, then settle', () => {
  for (const intervals of [[1/60], [1/30], [1/15], [.008,.05,.12,.02,.1]]) {
    const hair = makeHair();
    let moved = false;
    for (let i = 0; i < 240; i++) {
      hair.step(intervals[i % intervals.length], i%2 ? .34 : -.34, Math.sin(i)*.21, 2, 2, 2);
      for (const j of hair.joints) {
        const angle = deflection(j);
        assert.ok(angle <= j.limit + 1e-6);
        if (angle > .01) moved = true;
      }
    }
    assert.ok(moved);
    for (let i=0; i<40; i++) hair.step(.05, .12, -.03, 1, 1, 1.4);
    for (const j of hair.joints) assert.ok(deflection(j) < .0001);
  }
});

test('resume, hidden groups and strength zero restore the bind pose', () => {
  const hair = makeHair();
  hair.step(.02, 0, 0, 1, 1, 1);
  hair.step(.02, .24, .12, 1, 1, 1);
  assert.ok(hair.joints.every(j => deflection(j) > .001));
  hair.reset();
  hair.step(.05, -.28, -.13, 1, 1, 1);
  assert.ok(hair.joints.every(j => deflection(j) < 1e-6));
  hair.step(.016, .26, .12, 1, 1, 1);
  hair.step(.016, .24, .05, 0, 0, 0);
  assert.ok(hair.joints.every(j => deflection(j) < 1e-6));
});
