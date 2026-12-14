import * as THREE from 'three';

// Eyelashes are small, disconnected shells inside Head_Mesh. Use the original
// indices: some lash roots share a position with the lid, but not an index.
function removeLashShells(geometry) {
  const p = geometry.attributes.position;
  const parent = Int32Array.from({ length: p.count }, (_, i) => i);
  function root(i) {
    while (i !== parent[i]) i = parent[i] = parent[parent[i]];
    return i;
  }
  const triangles = geometry.index.array;
  for (let i = 0; i < triangles.length; i += 3) {
    const a = root(triangles[i]);
    parent[root(triangles[i + 1])] = a;
    parent[root(triangles[i + 2])] = a;
  }
  const count = new Uint32Array(p.count);
  const lashes = new Uint8Array(p.count);
  for (let i = 0; i < p.count; ++i) count[root(i)]++;
  for (let i = 0; i < p.count; ++i) {
    if (count[root(i)] < 64 && p.getZ(i) > 0.15 && p.getY(i) > 0.06 && p.getY(i) < 0.16) lashes[i] = 1;
  }
  const kept = [];
  for (let i = 0; i < triangles.length; i += 3) {
    if (!lashes[triangles[i]]) kept.push(triangles[i], triangles[i+1], triangles[i+2]);
  }
  geometry.setIndex(kept);
}

// Inner to outer lid margins on the shared Head_Mesh, in its original index space.
const lids = [
  { side: 1, upper: [5099,5118,5326,5395,5486,6122,6207,6251,5707,5917,5928,5959],
    lower: [4947,4969,4989,5172,5228,5244,5584,5605,5677,5820,5906,5953] },
  { side: -1, upper: [2216,2153,2649,2533,2499,2425,1712,1683,1206,1077,1375,1424],
    lower: [2108,2091,2084,1997,1981,1914,1172,1195,1124,1456,1362,1416] },
];
const { smoothstep } = THREE.MathUtils;
const V = THREE.Vector3;

function makeStrands(head, rig) {
  const positions = [], closed = [], tangents = [], closedTangents = [];
  const uv = [], styles = [], indices = [];
  function strand(openCurve, blinkCurve, width, opacity, brown, steps) {
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, k = positions.length / 3;
      const p = openCurve.getPoint(t), q = blinkCurve.getPoint(t);
      const a = openCurve.getTangent(t), b = blinkCurve.getTangent(t);
      for (const edge of [-1, 1]) {
        positions.push(p.x,p.y,p.z);
        closed.push(q.x,q.y,q.z);
        tangents.push(a.x,a.y,a.z);
        closedTangents.push(b.x,b.y,b.z);
        uv.push(edge,t);
        styles.push(width,opacity,brown);
      }
      if (i) indices.push(k-2,k-1,k,k,k-1,k+1);
    }
  }

  for (const { side, upper, lower } of lids) {
    const delta = head.morphAttributes.position[side > 0 ? rig.blinkLIdx : rig.blinkRIdx];
    let seed = 7421 + side;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    const jitter = () => random() - 0.5;
    for (const top of [true,false]) {
      const ids = top ? upper : lower;
      const rim = ids.map(i => new V().fromBufferAttribute(head.attributes.position,i));
      const shift = ids.map(i => new V().fromBufferAttribute(delta,i));
      const count = top ? 25 : 16;
      for (let group = 0; group < count; group++) {
        const u = (group + 0.5 + jitter() * 0.54) / count;
        // Fan the last few upper tufts out along the outer corner.
        const flick = top ? smoothstep(u,0.79,0.98) : 0;
        const center = top ? 0.045 + 0.88*u + 0.042*flick : 0.09 + 0.86*u;
        const fullness = (top ? 0.29 + 0.71*smoothstep(u,0,0.55) : 0.48 + 0.52*smoothstep(u,0,0.56))
          * (1 - (top ? 0.33 : 0.45)*smoothstep(u,0.79,1)) * (1 + 0.27*jitter());
        const sweep = (top ? -0.30 + 1.31*u : -0.37 + 1.27*u) + 0.24*jitter();
        const hairs = top ? (random() < 0.55 ? 4 : 3) : (random() < 0.7 ? 2 : 1);
        for (let h = 0; h < hairs; h++) {
          const gap = h === 0 ? 0 : (h%2 ? 1 : -1) * (0.005 + random()*0.01) * (h===3 ? 1.5 : 1);
          const at = (center + gap) * (rim.length-1);
          const k = Math.floor(at);
          // The same two vertices and interpolation weights drive the root in both poses.
          const root = rim[k].clone().lerp(rim[k+1],at-k);
          root.z -= 0.0016;
          root.y += 0.0014*jitter() + (top ? -0.0011 : 0);
          const motion = shift[k].clone().lerp(shift[k+1],at-k);
          const length = fullness * (h === 0 ? 1 : 0.46 + 0.48*random());
          const x = side * ((sweep + 0.23*jitter()) * length * (top ? 0.033 + 0.012*flick : 0.014) - gap*0.073);
          const y = (top ? 0.019 - 0.014*smoothstep(u,0.56,1) : -0.012) * length * (1 + 0.38*jitter());
          const z = (top ? 0.035 - 0.016*u + 0.005*flick : 0.015 - 0.006*u) * length + 0.003;
          const bend = 0.003*jitter()*length;
          // Ease the curl as the lid rolls forward so the tip doesn't loop back on itself.
          const curve = closed => {
            const base = closed ? root.clone().add(motion) : root;
            const down = closed && top;
            const endY = down ? -(0.026 - 0.017*smoothstep(u,0.58,1))*length : y + 0.008*flick*length;
            const reach = down ? z*0.82 : z;
            // Keep the lower silhouette low before turning the fine tips upward.
            const dip = flick*length*(down ? 0.002 : 0.013);
            const point = (dx,dy,dz) => new V(dx,dy,dz*reach).add(base);
            return new THREE.CubicBezierCurve3(base,
              point(0.24*x,(down ? 0.45 : 0.024)*endY - 0.50*dip,0.47),
              point((0.71 + 0.09*flick)*x+bend,(down ? 0.90 : 0.34)*endY - dip,0.86),
              point(x,endY,1));
          };
          const width = (top ? 0.00075 : 0.00046) * (0.55 + 0.45*fullness)
            * (h === 0 ? 1 : 0.66 + 0.20*random()) * (1 + 0.20*jitter());
          strand(curve(false),curve(true), width,
            (top ? 0.87 : 0.60) + 0.14*jitter() - 0.04*h - 0.16*(1-smoothstep(u,0,0.28)),
            (top ? 0.23 : 0.84) + 0.30*jitter(), top ? 10 : 7);
        }
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  for (const [name, data] of Object.entries({ position:positions, closed, axis:tangents, closedAxis:closedTangents, uv, style:styles })) {
    geometry.setAttribute(name, new THREE.Float32BufferAttribute(data,name === 'uv' ? 2 : 3));
  }
  geometry.setIndex(indices);
  return geometry;
}

// Linear pigment and opacity across one fiber, from follicle to translucent tip.
function strandMap() {
  const w = 32, h = 128, pixels = new Uint8Array(w*h*4);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const t = j/(h-1), x = 2*i/(w-1)-1;
    const sheen = Math.exp(-((x+0.3)**2*5 + (t-0.57)**2*46));
    const tone = 0.76 + 0.8*t*t + 0.48*sheen - 0.14*x*x;
    const opacity = smoothstep(t,0,0.29) * (1-smoothstep(t,0.68,1)) * (1-0.21*x*x);
    pixels.set([12*tone,5*tone,4*tone,255*opacity],(j*w+i)*4);
  }
  const map = new THREE.DataTexture(pixels,w,h);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function installLashes(rig, restHeadFrame, lidClosure) {
  const head = rig.headMesh?.geometry;
  if (head?.attributes.position.count !== 7580 || head.index?.count !== 13230*3 ||
      !head.morphTargetsRelative || rig.blinkLIdx < 0 || rig.blinkRIdx < 0) return;
  const geometry = makeStrands(head, rig);
  removeLashShells(head);
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    uniforms: { blink: lidClosure, heightPx: { value: 1 }, pigment: { value: strandMap() } },
    vertexShader: `
      uniform float blink, heightPx;
      attribute vec3 closed, axis, closedAxis, style;
      varying vec4 fiber;
      varying float brown;
      void main() {
        vec4 view = modelViewMatrix * vec4(mix(position,closed,blink),1.);
        vec3 direction = mat3(modelViewMatrix) * mix(axis,closedAxis,blink);
        vec2 projected = direction.xy - view.xy * direction.z/view.z;
        vec2 across = normalize(vec2(-projected.y,projected.x) + vec2(1e-7,0.));
        float pixel = -2. * view.z / (projectionMatrix[1][1] * heightPx);
        float radius = style.x * length(modelViewMatrix[0].xyz) * (1. - pow(uv.y,1.38)) / pixel;
        float offset = (radius + 0.8) * uv.x;
        view.xy += across * offset * pixel;
        fiber = vec4(offset,radius,uv.y,style.y);
        brown = style.z;
        gl_Position = projectionMatrix * view;
      }`,
    fragmentShader: `
      uniform sampler2D pigment;
      varying vec4 fiber;
      varying float brown;
      void main() {
        // Integrate both edges even when a distant hair is narrower than a pixel.
        float coverage = smoothstep(-0.76,0.76,fiber.y-fiber.x) - smoothstep(-0.76,0.76,-fiber.y-fiber.x);
        vec4 texel = texture2D(pigment,vec2(0.5 + 0.5*fiber.x/max(0.85,fiber.y),fiber.z));
        vec3 color = texel.rgb * mix(vec3(0.80),vec3(2.85,3.15,2.95),brown);
        gl_FragColor = vec4(color,texel.a * coverage * fiber.w);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry,material);
  mesh.name = 'Lash_Fibers';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3.1;
  mesh.onBeforeRender = renderer => { material.uniforms.heightPx.value = renderer.domElement.height; };
  restHeadFrame.decompose(mesh.position,mesh.quaternion,mesh.scale);
  rig.headBone.add(mesh);
}
