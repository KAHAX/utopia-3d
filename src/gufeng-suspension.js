import * as THREE from 'three';

const V = THREE.Vector3;
const down = new V(0, -1, 0);
const { clamp, smoothstep } = THREE.MathUtils;

// The outfit is exported in head coordinates. Sample the actual cord centers
// so the two knots, unequal drops and asymmetry of the sculpt are retained.
function sample(mesh, y) {
  const p = mesh.geometry.attributes.position, at = new V();
  let total = 0;
  for (let i = 0; i < p.count; i++) {
    const d = (p.getY(i) - y) / 0.005;
    const w = 1 / (1 + d*d)**2;
    at.x += w * p.getX(i);
    at.z += w * p.getZ(i);
    total += w;
  }
  at.divideScalar(total);
  at.y = y;
  return at;
}

function restPath(part, ear) {
  const silk = part.children.find(m => (ear ? /vermilion silk/ : /三股蚕丝/).test(m.material.name));
  const bounds = new THREE.Box3().setFromObject(part);
  const {min, max} = new THREE.Box3().setFromObject(silk);
  if (ear) {
    // The first jump ring is immediately below the upper pearl. Keep the
    // nephrite and its cap rigid; only the threads flex below the cap.
    const cap = sample(silk, max.y);
    const top = cap.clone().setY(bounds.max.y - 0.003);
    const ring = cap.clone().setY(bounds.max.y - 0.028);
    const path = [top, ring, cap];
    for (let i = 1; i <= 4; i++) path.push(cap.clone().setY(max.y + (min.y - max.y)*i/4));
    return path;
  }
  const path = [];
  for (let i = 0; i <= 6; i++) path.push(sample(silk, max.y + (min.y - max.y)*i/6));
  // Last rod points from the end clasp to the combined load's center of mass.
  path.push(path[6].clone().lerp(sample(part.children.find(m => /珊瑚/.test(m.material.name)), bounds.min.y), 0.57));
  return path;
}

function makeRig(part, frame, rest, ear) {
  frame.add(part);
  const bones = rest.slice(0,-1).map((p,i) => {
    const bone = new THREE.Bone();
    bone.name = part.name + '_Link_' + i;
    bone.position.copy(p);
    part.add(bone);
    return bone;
  });
  for (const m of [...part.children]) {
    if (!m.isMesh) continue;
    const skin = new THREE.SkinnedMesh(m.geometry, m.material);
    skin.name = m.name;
    skin.frustumCulled = false;
    part.remove(m);
    part.add(skin);
  }
  part.updateWorldMatrix(true,true);
  const skeleton = new THREE.Skeleton(bones);
  // Bind after material preparation, which creates the tapered silk ribbons.
  function bind(mesh) {
    const geo = mesh.geometry, p = geo.attributes.position;
    const ids = new Uint16Array(4*p.count), weights = new Float32Array(ids.length);
    const soft = (ear ? /vermilion silk/ : /三股蚕丝|丝线高光/).test(mesh.material.name);
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      let link = ear ? 1 : 6, weight = 0;
      if (soft) {
        const start = ear ? 2 : 0;
        const t = clamp((rest[start].y-y)/(rest[start].y-rest[start+1].y)-0.5,0,5-start);
        link = start + Math.floor(t);
        weight = t - Math.floor(t);
        // Pin the first fibers under the cap and join the rope to the rigid drop.
        if (ear && y > rest[2].y - 0.014) {
          link = 1;
          weight = smoothstep(rest[2].y-y, 0, 0.014);
        } else if (!ear && link === 5) {
          weight = smoothstep(rest[6].y-y, -0.015, 0);
        }
      } else if (ear) {
        link = 0;
        weight = smoothstep(rest[1].y-y,-0.002,0.002);
      }
      ids[4*i] = link;
      ids[4*i+1] = Math.min(link+1,bones.length-1);
      weights[4*i] = 1-weight;
      weights[4*i+1] = weight;
    }
    geo.setAttribute('skinIndex',new THREE.BufferAttribute(ids,4));
    geo.setAttribute('skinWeight',new THREE.BufferAttribute(weights,4));
    mesh.bind(skeleton, mesh.matrixWorld);
  }
  return { bones, bind };
}

function strand(part, frame, ear) {
  const rest = restPath(part, ear);
  const {bones,bind} = makeRig(part, frame, rest, ear);
  const lengths = bones.map((_,i) => rest[i].distanceTo(rest[i+1]));
  const offsets = bones.map((_,i) => rest[i+1].clone().sub(rest[i]));
  // Work in the translating hook frame with a straight reference strand.
  // Reapply each sculpted segment's bias at skinning time, without stretching.
  let distance = 0;
  const depth = rest.map((_,i) => i ? (distance += lengths[i-1]) : 0);
  const x = depth.map(d => new V(0,-d,0));
  const prev = x.map(p => p.clone()), speed = rest.map(() => new V());
  const invMass = ear ? [0, 0.58, 0.22, 1, 1.3, 1.6, 2] : [0, 1, 1, 1, 1, 1, 0.38, 0.19];
  const drag = ear ? [0, 3.6, 2.75, 4.4, 5.2, 6.2, 7.2] : [0, 3.8, 3.5, 3.2, 2.9, 2.6, 2.3, 2.1];
  const hook = new V(), oldHook = new V(), hookVelocity = new V(), force = new V(), d = new V();
  const side = Math.sign(rest[0].x);
  // Project part of the inertial impulse onto the oblique swing plane
  // of the loop. The two ear hooks and the two bows are mirrored.
  const hinge = new V(ear ? 0.73 : 0.65, 0, -side*(ear ? 0.68 : 0.76)).normalize();
  const air = new V();
  const inverse = new THREE.Quaternion(), lastQ = new THREE.Quaternion(), rotate = new THREE.Quaternion();
  function reset() {
    frame.localToWorld(oldHook.copy(rest[0]));
    frame.getWorldQuaternion(lastQ);
    hookVelocity.set(0,0,0);
    for (let i=0; i<x.length; i++) {
      speed[i].set(0,0,0);
      x[i].set(0,-depth[i],0);
      if (bones[i]) {
        bones[i].position.copy(rest[i]);
        bones[i].quaternion.identity();
      }
    }
  }
  function prepare(dt, strength) {
    frame.localToWorld(hook.copy(rest[0]));
    frame.getWorldQuaternion(inverse).invert();
    rotate.copy(inverse).multiply(lastQ);
    lastQ.copy(inverse).invert();
    // Transport momentum through head turns. Only differentiate the true
    // anchor, never a simulated child: swinging beads feed back into the cord.
    d.subVectors(hook,oldHook).multiplyScalar(1/dt).sub(hookVelocity)
      .multiplyScalar(1-Math.exp(-34*dt));
    oldHook.copy(hook);
    hookVelocity.add(d);
    force.copy(d).multiplyScalar(-1/dt).clampLength(0,18).applyQuaternion(inverse);
    force.addScaledVector(hinge, -(ear ? 0.84 : 0.57)*force.dot(hinge));
    air.copy(hookVelocity).applyQuaternion(inverse);
    air.addScaledVector(hinge, -0.6*air.dot(hinge)).multiplyScalar(-strength);
    const gravity = ear ? 13.6 : 15.5;
    force.multiplyScalar((ear ? 1.25 : 0.89)*Math.max(1,strength)).addScaledVector(d.copy(down).applyQuaternion(inverse),gravity);
    // Keep gravity vertical at normal settings. The slider controls inertia,
    // with a smooth return to the exact authored pose at zero.
    const follow = Math.min(1,strength);
    force.lerp(d.copy(down).multiplyScalar(gravity),1-follow);
    if (follow<1) rotate.slerp(identity,1-follow);
    for (let i=1;i<x.length;i++) {
      x[i].applyQuaternion(rotate);
      speed[i].applyQuaternion(rotate);
    }
  }
  function integrate(h) {
    for (let i=1;i<x.length;i++) {
      prev[i].copy(x[i]);
      speed[i].multiplyScalar(Math.exp(-drag[i]*h)).addScaledVector(force,h);
      // The light free ends trail in still air longer than the jade above.
      if (ear && i>2) speed[i].addScaledVector(air, h*(i-2)*0.96);
      x[i].addScaledVector(speed[i],h);
    }
  }
  function constrain(reverse) {
    for (let j=0;j<lengths.length;j++) {
      const i = reverse ? lengths.length-1-j : j;
      d.subVectors(x[i+1],x[i]);
      d.multiplyScalar((1-lengths[i]/Math.max(d.length(),1e-8))/(invMass[i]+invMass[i+1]));
      x[i].addScaledVector(d,invMass[i]);
      x[i+1].addScaledVector(d,-invMass[i+1]);
    }
    // Guard the cheek and side hair on fast reversals, with a wider free
    // region near the ends of the tassel.
    for (let i=1;i<x.length;i++) {
      const wall = ear ? 0.163 - 0.010*Math.max(i-2,0) : 0.327;
      const gap = side*(rest[i].x+x[i].x)-wall;
      if (gap<0) x[i].x -= side*gap;
      x[i].y = Math.min(x[i].y,-0.84*depth[i]);
    }
  }
  function recover(h) {
    for (let i=1;i<x.length;i++) speed[i].subVectors(x[i],prev[i]).multiplyScalar(1/h);
    // Viscous coupling damps short ripples more than the primary swing.
    for (let i=2;i<x.length;i++) {
      const amount = 1-Math.exp(-(ear && i>=3 ? 22 : 14)*h);
      d.subVectors(speed[i],speed[i-1]).multiplyScalar(amount/(invMass[i]+invMass[i-1]));
      speed[i].addScaledVector(d,-invMass[i]);
      speed[i-1].addScaledVector(d,invMass[i-1]);
    }
  }
  function pose() {
    for (let i=0;i<bones.length;i++) {
      const bone = bones[i];
      d.subVectors(x[i+1],x[i]).normalize();
      bone.quaternion.setFromUnitVectors(down,d);
      if (i+1<bones.length) bones[i+1].position.copy(bone.position).add(d.copy(offsets[i]).applyQuaternion(bone.quaternion));
    }
  }
  return {bind, reset, prepare, integrate, constrain, recover, pose, side, rest, x, outer:part.name.includes('Outer')};
}

const identity = new THREE.Quaternion();

// The clasp and bead rows of neighboring drops cannot pass through each other.
function separate(inner,outer) {
  for (let i=5;i<=7;i++) {
    const dx = inner.side*(outer.rest[i].x+outer.x[i].x-inner.rest[i].x-inner.x[i].x);
    const dz = outer.rest[i].z+outer.x[i].z-inner.rest[i].z-inner.x[i].z;
    const radius = i===5 ? 0.014 : 0.035;
    const gap = Math.sqrt(Math.max(0,radius*radius-dz*dz));
    if (dx<gap) {
      const correction = inner.side*(gap-dx)*0.5;
      outer.x[i].x += correction;
      inner.x[i].x -= correction;
    }
  }
}

export function createSuspensions(ear) {
  const strands = [], pairs = [];
  return {
    attach(part,frame) {
      const s = strand(part, frame, ear);
      const neighbor = strands.find(t => t.side===s.side && t.outer!==s.outer);
      if (neighbor) pairs.push(s.outer ? [neighbor,s] : [s,neighbor]);
      strands.push(s);
      return s.bind;
    },
    reset() { for (const s of strands) s.reset(); },
    step(dt,strength,eco = false) {
      for (const s of strands) s.prepare(dt,strength);
      const count = Math.ceil(dt*120), h = dt/count;
      for (let sub=0;sub<count;sub++) {
        for (const s of strands) s.integrate(h);
        for (let iter=0;iter<(eco ? 6 : 12);iter++) {
          for (const s of strands) s.constrain(iter%2);
          for (const [inner,outer] of pairs) separate(inner,outer);
        }
        for (const s of strands) s.recover(h);
      }
      for (const s of strands) s.pose();
    }
  };
}
