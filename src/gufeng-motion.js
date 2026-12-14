import * as THREE from 'three';

import { createSuspensions } from './gufeng-suspension.js';

const rad = THREE.MathUtils.degToRad;

// Hair bends in its parent's moving frame. Roots respond first; the lower bones
// receive the already-deformed parent motion, so a turn travels down the lock.
function elasticJoint(bone, frequency, damping, gain, limit, side) {
  const previous = new THREE.Quaternion();
  const orientation = new THREE.Quaternion();
  const delta = new THREE.Quaternion();
  const rate = new THREE.Vector3();
  const velocity = new THREE.Vector3();
  const angle = new THREE.Vector3();
  const target = new THREE.Vector3();
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  const maxBend = rad(limit);
  function reset() {
    bone.quaternion.identity();
    bone.parent.getWorldQuaternion(previous);
    angle.set(0, 0, 0);
    velocity.set(0, 0, 0);
    rate.set(0, 0, 0);
  }
  function step(dt, strength) {
    bone.parent.getWorldQuaternion(orientation);
    delta.copy(previous).invert().multiply(orientation);
    previous.copy(orientation);
    const k = (delta.w >= 0 ? 2 : -2) / dt;
    target.set(delta.x * k, delta.y * k, delta.z * k).clampLength(0, 5);
    rate.lerp(target, 1 - Math.exp(-26 * dt));
    target.set(-0.78 * rate.x - 0.24 * side * rate.y, -0.78 * rate.y,
      -rate.z - 0.50 * rate.y).multiplyScalar(gain).clampLength(0, maxBend);
    const count = Math.ceil(dt * 120), h = dt / count;
    for (let i = 0; i < count; i++) {
      velocity.multiplyScalar(Math.exp(-2 * frequency * damping * h))
        .addScaledVector(target, frequency * frequency * h)
        .addScaledVector(angle, -frequency * frequency * h);
      angle.addScaledVector(velocity, h).clampLength(0, maxBend);
    }
    bone.quaternion.setFromEuler(euler.set(angle.x * strength, angle.y * strength, angle.z * strength));
  }
  return { reset, step };
}

export function createOutfitMotion() {
  const cords = createSuspensions(false), earrings = createSuspensions(true);
  const groups = {hair: [], ornament: [cords], earring: [earrings]};
  const running = new Set();
  return {
    pinChain(strand) {
      groups.ornament.push(strand);
    },
    hair(bone, frequency, damping, gain, limit, side) {
      groups.hair.push(elasticJoint(bone, frequency, damping, gain, limit, side));
    },
    suspend(part, frame) {
      return (part.name.includes('Earring') ? earrings : cords).attach(part, frame);
    },
    update(dt, strengths, visible, eco = false) {
      if (dt <= 0) return;
      for (const [key, joints] of Object.entries(groups)) {
        const enabled = visible && strengths[key] > 0;
        if (enabled !== running.has(key)) {
          for (const j of joints) j.reset();
          if (enabled) running.add(key);
          else running.delete(key);
        } else if (enabled) {
          for (const j of joints) j.step(Math.min(dt, 0.05), strengths[key], eco);
        }
      }
    }
  };
}
