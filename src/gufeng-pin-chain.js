import * as THREE from 'three';

// Solve a small strand in pin-local space. Driving acceleration is measured at
// the moving hook, while gravity stays vertical in the scene.
function strandMotion(frame, rest, bones, twoHooks) {
  const last = rest.length - 1;
  const pos = rest.map(p => p.clone());
  const previous = rest.map(p => p.clone());
  const speeds = rest.map(() => new THREE.Vector3());
  const massInv = rest.map((_, i) => i === 0 || (twoHooks && i === last) ? 0 : i === last ? 0.45 : 1);
  const lengths = rest.slice(1).map((p, i) => p.distanceTo(rest[i]));
  const restAxes = rest.map((_, i) => new THREE.Vector3()
    .subVectors(rest[Math.min(i + 1, last)], rest[Math.max(i - 1, 0)]).normalize());
  const hook = new THREE.Vector3(), oldHook = new THREE.Vector3(), hookSpeed = new THREE.Vector3();
  const acceleration = new THREE.Vector3(), gravity = new THREE.Vector3(), delta = new THREE.Vector3();
  const inverse = new THREE.Quaternion();
  const worldDown = new THREE.Vector3(0, -9.81, 0);
  const drag = twoHooks ? 3.6 : 2.5;
  function reset() {
    for (let i = 0; i <= last; i++) {
      pos[i].copy(rest[i]);
      speeds[i].set(0, 0, 0);
      bones[i].position.copy(rest[i]);
      bones[i].quaternion.identity();
    }
    frame.localToWorld(oldHook.copy(rest[0]));
    hookSpeed.set(0, 0, 0);
  }
  function step(dt, strength, eco = false) {
    frame.localToWorld(hook.copy(rest[0]));
    frame.getWorldQuaternion(inverse).invert();
    delta.subVectors(hook, oldHook).multiplyScalar(1 / dt);
    oldHook.copy(hook);
    delta.sub(hookSpeed).multiplyScalar(1 - Math.exp(-32 * dt));
    hookSpeed.add(delta);
    acceleration.copy(delta).multiplyScalar(-1 / dt).clampLength(0, 13).applyQuaternion(inverse);
    gravity.copy(worldDown).applyQuaternion(inverse).sub(worldDown).multiplyScalar(strength).add(worldDown);
    acceleration.multiplyScalar(strength).add(gravity);
    const count = Math.ceil(dt * 120), h = dt / count;
    const damping = Math.exp(-drag * h);
    for (let sub = 0; sub < count; sub++) {
      for (let i = 1; i <= last; i++) {
        if (!massInv[i]) continue;
        previous[i].copy(pos[i]);
        speeds[i].multiplyScalar(damping).addScaledVector(acceleration, h);
        delta.subVectors(rest[i], pos[i]);
        speeds[i].addScaledVector(delta, 5 * h);
        pos[i].addScaledVector(speeds[i], h);
      }
      for (let iter = 0; iter < (eco ? 4 : 8); iter++) {
        for (let j = 0; j < last; j++) {
          const i = iter % 2 ? last - j - 1 : j;
          delta.subVectors(pos[i + 1], pos[i]);
          const length = Math.max(delta.length(), 1e-8);
          delta.multiplyScalar((1 - lengths[i] / length) / (massInv[i] + massInv[i + 1]));
          pos[i].addScaledVector(delta, massInv[i]);
          pos[i + 1].addScaledVector(delta, -massInv[i + 1]);
        }
      }
      for (let i = 1; i <= last; i++) {
        if (massInv[i]) speeds[i].subVectors(pos[i], previous[i]).multiplyScalar(1 / h);
      }
    }
    for (let i = 0; i <= last; i++) {
      bones[i].position.copy(pos[i]);
      delta.subVectors(pos[Math.min(i + 1, last)], pos[Math.max(i - 1, 0)]).normalize();
      bones[i].quaternion.setFromUnitVectors(restAxes[i], delta);
    }
  }
  return {reset, step};
}

export function installPinChain(part, frame, motion) {
  const rest = [], path = part.userData.chainPath;
  for (let i = 0; i < path.length; i += 3) rest.push(new THREE.Vector3().fromArray(path, i));
  const group = new THREE.Group();
  group.name = part.name;
  frame.add(group);
  const bones = rest.map((p, i) => {
    const bone = new THREE.Bone();
    bone.name = part.name + '_Joint_' + i;
    bone.position.copy(p);
    group.add(bone);
    return bone;
  });
  group.updateWorldMatrix(true, true);
  const skeleton = new THREE.Skeleton(bones);
  const dirs = rest.slice(1).map((p, i) => new THREE.Vector3().subVectors(p, rest[i]));
  const probe = new THREE.Vector3(), delta = new THREE.Vector3();
  part.traverse(source => {
    if (!source.isMesh) return;
    const geo = source.geometry, position = geo.attributes.position;
    const ids = new Uint16Array(position.count * 4), weights = new Float32Array(ids.length);
    for (let i = 0; i < position.count; i++) {
      probe.fromBufferAttribute(position, i);
      let best = Infinity;
      for (let j = 0; j < dirs.length; j++) {
        delta.subVectors(probe, rest[j]);
        const t = THREE.MathUtils.clamp(delta.dot(dirs[j]) / dirs[j].lengthSq(), 0, 1);
        const dist = delta.addScaledVector(dirs[j], -t).lengthSq();
        if (dist >= best) continue;
        best = dist;
        ids[i * 4] = j;
        ids[i * 4 + 1] = j + 1;
        weights[i * 4] = 1 - t;
        weights[i * 4 + 1] = t;
      }
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(ids, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));
    const mesh = new THREE.SkinnedMesh(geo, source.material);
    mesh.name = source.name + '_Links';
    mesh.frustumCulled = false;
    group.add(mesh);
    mesh.updateWorldMatrix(true, false);
    mesh.bind(skeleton, mesh.matrixWorld);
  });
  motion.pinChain(strandMotion(group, rest, bones, part.userData.pinnedEnds === 2));
  return group;
}
