import { MathUtils, Quaternion, Vector3 } from 'three';

const smooth = MathUtils.smoothstep;
const clamp = MathUtils.clamp;

// The bent tip crosses back through the height of the scalp. A height-only
// mask pins the last few millimetres to Head, splitting adjacent cards.
export function bindCurl(mesh) {
  const { position: pos, skinIndex: ids, skinWeight: weights } = mesh.geometry.attributes;
  const bones = mesh.skeleton.bones;
  const head = bones.findIndex(b => b.name === 'Head');
  const [root, mid, tip] = [1, 2, 3].map(i => bones.findIndex(b => b.name === 'Hair_Ahoge_0' + i));
  if (Math.min(root, mid, tip, head) < 0) return;
  for (let i = 0; i < pos.count; ++i) {
    const y = pos.getY(i);
    if (y < .541) continue;
    const x = pos.getX(i), z = pos.getZ(i);
    const hook = x > .098 && x < .135 && z > .035 && z < .09;
    const joint = ids.getX(i);
    if (!hook && y <= .560 && joint !== root && joint !== mid && joint !== tip) continue;
    const free = hook ? 1 : smooth(y, .541, .586);
    const aroundBend = smooth(x + .48 * (y - .62), -.076, -.022);
    const end = smooth(x, -.036, .108);
    ids.setXYZW(i, head, root, mid, tip);
    weights.setXYZW(i, 1-free, free*(1-end)*(1-aroundBend), free*(1-end)*aroundBend, free*end);
  }
  ids.needsUpdate = weights.needsUpdate = true;
}

function joint(bone, omega, damping, gain, follow) {
  return {
    bone, omega, damping, gain, follow, rest: bone.quaternion.clone(),
    inverse: bone.getWorldQuaternion(new Quaternion()).invert(),
    angle: new Vector3(), velocity: new Vector3()
  };
}

// Bend relative to the head. Each hinge has a different resonant frequency,
// so the arc follows first, then the fine end catches up and settles.
export class CurlMotion {
  constructor(head, bones) {
    this.head = head;
    this.links = [
      joint(bones[0], 23, .72, .17, 0),
      joint(bones[1], 16.5, .58, .37, .42),
      joint(bones[2], 12.7, .48, .46, .57)
    ];
    this.initial = head.getWorldQuaternion(new Quaternion()).invert();
    this.now = new Quaternion();
    this.previous = new Quaternion();
    this.delta = new Quaternion();
    this.axis = new Vector3();
    this.rate = new Vector3();
    this.input = new Vector3();
    this.reset();
  }

  reset() {
    this.ready = false;
    this.rate.set(0, 0, 0);
    for (const j of this.links) {
      j.angle.set(0, 0, 0);
      j.velocity.set(0, 0, 0);
      j.bone.quaternion.copy(j.rest);
    }
  }

  step(dt, strength, impulse = 0) {
    if (!(dt > 0)) return;
    if (strength <= .001 || dt > .15) {
      this.reset();
      return;
    }
    const { now, previous, delta, axis, rate, input } = this;
    this.head.getWorldQuaternion(now);
    delta.copy(now).multiply(previous.invert());
    previous.copy(now);
    axis.set(delta.x, delta.y, delta.z).multiplyScalar((delta.w < 0 ? -2 : 2) / dt);
    if (!this.ready || axis.lengthSq() > 144) {
      this.reset();
      this.ready = true;
      axis.set(0, 0, 0);
    }
    axis.clampLength(0, 5);
    const a = -Math.expm1(-dt / .038);
    input.copy(axis).sub(rate).multiplyScalar(a / dt);
    rate.lerp(axis, a);
    // Angular acceleration causes inertial lag. A smaller velocity term
    // maintains drag through sustained motion and permits a soft reversal.
    const yaw = rate.y + .031 * input.y, nod = rate.x + .032 * input.x;
    const roll = rate.z + .029 * input.z;
    const power = Math.min(1.55, strength);
    input.set(
      .128 * Math.tanh(power * (-.84 * nod + .39 * yaw)),
      .172 * Math.tanh(power * (-.74 * yaw - .14 * roll)),
      .193 * Math.tanh(power * (1.18 * yaw - .93 * roll - .57 * nod + impulse))
    );
    const steps = Math.ceil(dt * 150), h = dt / steps;
    // Transmit curvature down the strand on the same substep clock. The
    // outer joints feel both the head acceleration and the preceding bend.
    for (const j of this.links) j.decay = Math.exp(-2 * j.damping * j.omega * h);
    for (let i = 0; i < steps; ++i) {
      let parent = null;
      for (const j of this.links) {
        const { angle, velocity, omega, gain, follow } = j;
        const k = h * omega * omega;
        velocity.multiplyScalar(j.decay)
          .addScaledVector(input, k * gain * (1 - follow))
          .addScaledVector(angle, -k);
        if (parent) velocity.addScaledVector(parent.angle, k * gain * follow / parent.gain);
        angle.addScaledVector(velocity, h);
        parent = j;
      }
    }
    const bend = this.links[0].angle.z + this.links[1].angle.z + this.links[2].angle.z;

    // Ease the lowest part of the hook away from the crown during a nod.
    // Limit the combined bend, leaving the rest shape unchanged at idle.
    delta.copy(now).multiply(this.initial);
    const down = 2 * (delta.x * delta.w - delta.y * delta.z);
    const floor = -.039 + .155 * smooth(down, .018, .259);
    // Preserve some travel through the soft contact region instead of a hard stop.
    const compression = Math.max(0, floor - bend);
    const give = .029 * Math.tanh(compression / .135);
    const release = .034 * Math.max(0, impulse) * power;
    const soft = .022;
    const u = clamp((bend - floor + soft) / (2 * soft), 0, 1);
    const lift = (floor + soft * u * u - Math.min(bend, floor + soft) - give + release) * smooth(strength, 0, .21);
    for (const j of this.links) {
      axis.copy(j.angle);
      axis.z += j.gain * lift;
      axis.applyQuaternion(j.inverse);
      const amount = axis.length();
      j.bone.quaternion.copy(j.rest);
      if (amount > 1e-8) {
        delta.setFromAxisAngle(axis.multiplyScalar(1 / amount), amount);
        j.bone.quaternion.multiply(delta).normalize();
      }
      j.bone.updateWorldMatrix(false, false);
    }
  }
}

