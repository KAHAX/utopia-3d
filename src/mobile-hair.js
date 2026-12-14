import { Quaternion, Vector3 } from 'three';

// The head pose is already smoothed. Sample its lag at four distances down
// each lock. Unlike a carried world-space velocity this cannot gain energy
// on a long frame, or whip a child bone when its parent moves.
export class MobileHair {
  constructor() {
    this.stages = [.065, .105, .145, .19].map(tau => ({ tau, yaw: 0, pitch: 0 }));
    this.joints = [];
    this.axis = new Vector3();
    this.delta = new Quaternion();
    this.reset();
  }

  reset() {
    this.ready = false;
  }

  attach(bone, level, group, gain, limit, inverse = new Quaternion()) {
    this.joints.push({
      bone, group, gain, stage: this.stages[level], rest: bone.quaternion.clone(),
      limit: limit * Math.PI / 180,
      side: new Vector3(0, 0, 1).applyQuaternion(inverse),
      nod: new Vector3(1, 0, 0).applyQuaternion(inverse),
    });
  }

  // Called once while the short hair and hat are still in their bind pose.
  bindShort(bone, hat, bang, ahoge) {
    const level = bone.name === 'Hat_Pom' ? 3 : bone.name.includes('_03') ? 2 :
      bone.name.includes('_02') ? 1 : 0;
    const gain = hat ? .44 : bang ? .17 : ahoge ? .29 : .23 + level * .07;
    this.attach(bone, level, hat ? 'hat' : 'short', gain, hat ? 3.5 : bang ? 1.2 : 2.2,
      bone.getWorldQuaternion(new Quaternion()).invert());
  }

  // The long locks have identity bind rotations in the portrait frame.
  bindLong(bone, level, fringe = false) {
    this.attach(bone, level, 'long', fringe ? .21 : .12 + .035 * level, fringe ? 1.5 : 1.8);
  }

  step(dt, yaw, pitch, short, hat, long) {
    for (const stage of this.stages) {
      const a = this.ready ? 1 - Math.exp(-dt / stage.tau) : 1;
      stage.yaw += (yaw - stage.yaw) * a;
      stage.pitch += (pitch - stage.pitch) * a;
    }
    this.ready = true;
    for (const j of this.joints) {
      const strength = j.group === 'long' ? long : j.group === 'hat' ? hat : short;
      if (!strength) {
        if (j.active) j.bone.quaternion.copy(j.rest);
        j.active = false;
        continue;
      }
      j.active = true;
      this.axis.copy(j.side).multiplyScalar(j.stage.yaw - yaw)
        .addScaledVector(j.nod, .75 * (j.stage.pitch - pitch));
      const length = this.axis.length();
      j.bone.quaternion.copy(j.rest);
      if (length < 1e-7) continue;
      const angle = j.limit * Math.tanh(length * strength * j.gain / j.limit);
      this.delta.setFromAxisAngle(this.axis.multiplyScalar(1 / length), angle);
      j.bone.quaternion.multiply(this.delta);
    }
  }
}
