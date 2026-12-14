import * as THREE from 'three';

const {clamp, smoothstep} = THREE.MathUtils;

// Damped angular springs driven by changes in support velocity, in radians.
// Integrate in short steps so quick flicks and low frame rates stay bounded.
function spring(frequency, damping, limit) {
  let value = 0, velocity = 0;
  return (dt, target, impulse = 0) => {
    if (!dt) { velocity = 0; value = target; return value; }
    velocity += impulse;
    const steps = Math.ceil(dt * 120), h = dt / steps;
    for (let i = 0; i < steps; i++) {
      velocity += h * (frequency*frequency*(target-value) - 2*damping*frequency*velocity);
      value += h*velocity;
      if (Math.abs(value)>limit) { value = Math.sign(value)*limit; velocity *= .2; }
    }
    return value;
  };
}

function hinge(parent, child, x, y, z) {
  const joint = new THREE.Group();
  joint.name = child.name+'Joint';
  joint.position.set(x,y,z);
  child.position.sub(joint.position);
  parent.add(joint);
  joint.add(child);
  return joint;
}

// Simulate the ribbon in the head frame. Each station carries lateral bend,
// front/back bend and twist. The connector drives the first station; the
// others exchange torque with their neighbours and relax towards gravity.
function silkStrip(mesh, side) {
  const { position, normal } = mesh.geometry.attributes;
  position.setUsage(THREE.DynamicDrawUsage);
  normal.setUsage(THREE.DynamicDrawUsage);
  const rest = position.array.slice(), restN = normal.array.slice();
  mesh.geometry.computeBoundingBox();
  const box = mesh.geometry.boundingBox;
  const origin = box.getCenter(new THREE.Vector3()).setY(box.max.y);
  const count = 10, step = (box.max.y-box.min.y)/count;
  const angles = new Float32Array(3*(count+1));
  const speeds = new Float32Array(angles.length);
  const air = new Float32Array(3);
  let phase = side * 1.42;
  const stations = Array.from({length:count+1}, () => ({
    center:new THREE.Vector3(), rotation:new THREE.Quaternion()
  }));
  const euler = new THREE.Euler(0,0,0,'ZXY');
  const basis = new THREE.Quaternion(), offset = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const rowMap = new Map();
  // Reuse the rotation for all vertices on one cross-section, including
  // the duplicated seam vertices. This keeps the embroidered UVs together.
  for (let i=0; i<rest.length; i+=3) {
    const y = rest[i+1];
    if (!rowMap.has(y)) {
      const u = clamp((origin.y-y)/step,0,count);
      const k = Math.min(count-1,Math.floor(u));
      rowMap.set(y,{a:stations[k], b:stations[k+1], t:u-k, vertices:[]});
    }
    rowMap.get(y).vertices.push(i);
  }
  const rows = [...rowMap.values()];
  return (dt, swing, pitch, twist, tilt, nod, yawRate, driveX, driveZ) => {
    if (!dt) { angles.fill(0); speeds.fill(0); }
    angles[0] = swing + tilt;
    angles[1] = pitch + nod;
    angles[2] = twist;
    // Cloth catches the air broadside. Its hem trails a change of direction
    // and twists around the strip's long axis independently of the fitting.
    air[0] = clamp(-.031*yawRate - .004*driveX, -.068,.068);
    air[1] = clamp(.004*driveZ - .006*side*yawRate, -.035,.035);
    air[2] = clamp(-.087*yawRate + .019*side*driveZ, -.19,.19);
    phase += dt*(2.65+side*.17);
    const breeze = Math.sin(phase) + .42*Math.sin(2.4*phase+.58);
    const substeps = Math.ceil(dt*240);
    const h = dt / Math.max(1,substeps);
    for (let n=0; n<substeps; n++) {
      for (let i=1;i<=count;i++) {
        const s = i/count;
        for (let axis=0;axis<3;axis++) {
          const k=i*3+axis;
          const freq=(axis===2 ? 32 : axis===1 ? 42 : 41) * (1-.30*s+.046*side);
          const next = i<count ? angles[k+3] : angles[k];
          const pull = angles[k-3]-angles[k] + .19*(next-angles[k]);
          const restore = axis===2 ? .057 : .055-.035*s;
          // The free end rolls out of the flat plane of the brocade. The
          // two strips have slightly different bias from the folded edge.
          const hem = s*s*s;
          const bias = axis===2 ? .071*side+.026*breeze :
                       axis===1 ? -.019+.011*breeze : .013*side+.009*breeze;
          const force = pull - restore*angles[k] + air[axis]*(.35+s) + hem*bias;
          speeds[k] += h*freq*(freq*force - (1.17-.34*s)*speeds[k]);
        }
      }
      for (let k=3;k<angles.length;k++) {
        const limit = k%3===2 ? 1.15 : .54;
        angles[k] = clamp(angles[k]+h*speeds[k],-limit,limit);
      }
    }
    // Integrate unit tangents, keeping the length and the original rolled
    // edges. The metal ring transform is already applied by the parent.
    euler.set(pitch,twist,swing,'YXZ');
    const inv = basis.setFromEuler(euler).invert();
    stations[0].center.copy(origin);
    stations[0].rotation.identity();
    for (let i=1; i<=count; i++) {
      const k=3*i, a=stations[i-1], b=stations[i];
      euler.set(angles[k+1]-nod,angles[k+2],angles[k]-tilt,'YXZ');
      b.rotation.setFromEuler(euler).premultiply(inv);
      offset.set(0,-1,0).applyQuaternion(a.rotation);
      dir.set(0,-1,0).applyQuaternion(b.rotation).add(offset).normalize();
      b.center.copy(a.center).addScaledVector(dir,step);
    }
    for (const {a,b,t,vertices} of rows) {
      basis.slerpQuaternions(a.rotation,b.rotation,t);
      dir.lerpVectors(a.center,b.center,t);
      for (const i of vertices) {
        offset.set(rest[i]-origin.x,0,rest[i+2]-origin.z).applyQuaternion(basis).add(dir);
        offset.toArray(position.array,i);
        offset.fromArray(restN,i).applyQuaternion(basis).toArray(normal.array,i);
      }
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}

function earring(frame, side) {
  const part = frame.getObjectByName(side>0 ? 'KitsuneEarL' : 'KitsuneEarR');
  const joint = hinge(frame,part,side>0 ? .2092 : -.2049,-.035,-.0416);
  const deform = silkStrip(part.children.find(o => o.material.name === 'K_Ribbon'),side);
  const roll = spring(16.5 + .33*side,.31,.32);
  const depth = spring(16.7 - .32*side,.46,.45);
  const swivel = spring(18,.53,.35);
  const prev = new THREE.Vector3(), vel = new THREE.Vector3();
  const delta = new THREE.Vector3(), anchor = new THREE.Vector3(), dv = new THREE.Vector3();
  return (dt, angle, yawRate, yawKick, inverseFrame) => {
    anchor.copy(joint.position).applyMatrix4(frame.matrixWorld);
    delta.subVectors(anchor,prev).multiplyScalar(dt ? 1/dt : 0);
    prev.copy(anchor);
    dv.subVectors(delta,vel).applyQuaternion(inverseFrame);
    vel.copy(delta);
    const swing = roll(dt,-angle.z-.141*yawRate,clamp(-dv.x*5.3-1.21*yawKick,-1.75,1.75));
    const pitch = depth(dt,-angle.x,clamp(dv.z*4.5,-1.9,1.9));
    const twist = swivel(dt,-.156*yawRate,-.56*yawKick);
    joint.rotation.set(pitch,twist,swing,'YXZ');
    deform(dt,swing,pitch,twist,angle.z,angle.x,yawRate,dt ? dv.x/dt : 0,dt ? dv.z/dt : 0);
  };
}
// Precompute both tie points of every cord and the taper of the silk tassels.
// The displacement is zero at the knots, even during a fast turn.
function thread(mesh, braid) {
  const p = mesh.geometry.attributes.position;
  const raw = p.array.slice();
  const braidGroup = mesh.material.name === 'K_Braid';
  const weight = new Float32Array(p.count);
  const rate = new Float32Array(p.count);
  for (let i=0;i<p.count;i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i);
    if (braid) {
      const rear = z < -.18;
      const short = !braidGroup;
      const start = short ? .305 : rear ? .286 : .20;
      const span = short ? .14 : rear ? .22 : .32;
      const u = clamp((x-start)/span,0,1);
      weight[i] = Math.sin(Math.PI*u)**2;
      rate[i] = clamp((-y-.5)*3,.12,1);
    } else {
      weight[i] = smoothstep(-y,z>0 ? .683:.44,z>0 ? .953:.59);
      rate[i] = weight[i];
    }
  }
  return (sway,follow,lift) => {
    for(let i=0;i<p.count;i++) {
      const amount = weight[i]*(sway+(follow-sway)*rate[i]);
      p.array[3*i] = raw[3*i]+amount;
      p.array[3*i+1] = raw[3*i+1]+weight[i]*lift;
      p.array[3*i+2] = raw[3*i+2]+Math.abs(amount)*.32*Math.sign(raw[3*i+2]);
    }
    p.needsUpdate = true;
  };
}

export function createKitsuneMotion(frame,body) {
  const ears = [earring(frame,1), earring(frame,-1)];
  const cords = [], fringe = [];
  body.traverse(o => {
    if (!o.isMesh) return;
    if (/K_Braid|K_Cord/.test(o.material.name)) cords.push(thread(o,true));
    if (o.material.name==='K_Tassel') fringe.push(thread(o,false));
  });
  const drop = hinge(body,body.getObjectByName('KitsuneDrop'),-.155,-.55,.17);
  const q = new THREE.Quaternion(), angle = new THREE.Euler(0,0,0,'YXZ');
  const pendant = spring(11.3,.49,.071), tassel = spring(14.8,.44,.021);
  const rope = spring(16,.59,.006), longRope = spring(12,.53,.008);
  let ready = false, lastYaw = 0, lastRate = 0, lastPitch = 0;
  return (dt,active) => {
    if (!active || dt<=0) { ready=false; return; }
    frame.getWorldQuaternion(q);
    angle.setFromQuaternion(q);
    const rate = ready ? clamp((angle.y-lastYaw)/dt,-4,4) : 0;
    const nod = ready ? clamp((angle.x-lastPitch)/dt,-3,3) : 0;
    const kick = ready ? rate-lastRate : 0;
    if (!ready) dt=0;
    lastYaw=angle.y; lastPitch=angle.x; lastRate=rate; ready=true;
    q.invert();
    for(const ear of ears) ear(dt,angle,rate,kick,q);
    const sw = pendant(dt,-rate*.04,-kick*.135);
    drop.rotation.z = sw;
    const tip = tassel(dt,sw*.18,-kick*.045);
    const a = rope(dt,-.0025*rate-.001*nod,-.012*kick);
    const b = longRope(dt,-.0044*rate-.001*nod,-.021*kick);
    for(const move of cords) move(a,b, .56*b);
    for(const move of fringe) move(tip*.18,tip,tip*tip*2);
  };
}
