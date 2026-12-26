import { createOutfitMotion } from './gufeng-motion.js';
import { ornamentFinish } from './gufeng-finishes.js';
import { installPinChain } from './gufeng-pin-chain.js';
import * as THREE from 'three';
import { accessoryNoise, accessorySweep, hemNoise, hemEffect, longHairHem } from './outfit-effects.js';

const range = new THREE.Vector2(-1.26, 0.64);

// Compose the studio's existing material hooks, including its two different hair passes.
export function useOutfitSweep(material, reveal, time, hem, variant) {
  const original = material.onBeforeCompile;
  const previousKey = material.customProgramCacheKey();
  material.customProgramCacheKey = () => previousKey + ':gufeng:' + variant;
  material.onBeforeCompile = (shader, renderer) => {
    original.call(material, shader, renderer);
    shader.uniforms.uOutfitReveal = reveal;
    shader.uniforms.uOutfitTime = time;
    shader.uniforms.uOutfitRange = { value: range };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 outfitWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\noutfitWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    const sweep = accessorySweep.replaceAll('vAccWorldPos','outfitWorld')
      .replaceAll('uDissolve','uOutfitReveal').replaceAll('uYRange','uOutfitRange').replaceAll('uTime','uOutfitTime');
    const lowerEdge = (typeof hem === 'string' ? hem : hemEffect).replaceAll('vArmorWorldPos','outfitWorld').replaceAll('uTime','uOutfitTime');
    const coverage = material.transparent
      ? 'diffuseColor.a *= accAlpha; if (diffuseColor.a < 0.015) discard;'
      : 'if (accAlpha < 0.001 || fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > accAlpha) discard;';
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uOutfitReveal;
      uniform float uOutfitTime;
      uniform vec2 uOutfitRange;
      varying vec3 outfitWorld;
      ${accessoryNoise}
      ${hem ? hemNoise : ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (uOutfitReveal < 0.9999) {
          ${sweep}
          ${coverage}
        }
        ${hem ? lowerEdge + '\ndiffuseColor.a *= armorAlpha; if (diffuseColor.a < 0.015) discard;' : ''}`);
  };
  material.needsUpdate = true;
}

// Feather the two loose rear margins in rest coordinates, so the mask travels with the skin.
function rearCoverage(x, y, z) {
  const smooth = THREE.MathUtils.smoothstep;
  const rear = smooth(-z, 0.015, 0.14);
  const shoulder = smooth(y, -0.74, -0.44) * (1 - smooth(y, 0.02, 0.15));
  const edge = 0.313 + 0.135 * Math.max(0, -y);
  const margin = smooth(Math.abs(x), edge - 0.108, edge + 0.002);
  return Math.pow(1 - rear * shoulder * margin, 2.2);
}

function finishMetal(base) {
  // Preserve the authored metal/roughness maps on the filigree and the brocade trim.
  const metal = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(metal, base);
  const aged = /antique|锤磨/.test(base.name);
  const lattice = base.name.includes('Filigree');
  metal.clearcoat = aged ? 0.12 : 0.22;
  metal.clearcoatRoughness = aged ? 0.23 : 0.14;
  metal.metalness = base.metalnessMap ? 1 : Math.max(0.94, base.metalness);
  metal.roughness = base.roughnessMap ? 1 : aged ? 0.29 : 0.19;
  metal.envMapIntensity = aged ? 1.35 : 1.72;
  if (lattice) {
    metal.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float relief = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.91, 0.59, 0.23) * (0.46 + 0.54 * relief), 0.54);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.18, 0.34, roughnessFactor);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(0.83, 1.0, metalnessFactor);');
    };
  }
  return metal;
}

export function finishJade(base, whiteJade) {
  const collar = base.name === 'Gufeng_Bead';
  const jade = new THREE.MeshPhysicalMaterial({
    name: base.name,
    map: base.map,
    color: whiteJade ? 0xf0efe5 : 0xb1ddc3,
    roughness: 0.17,
    ior: 1.61,
    transmission: 0.56,
    thickness: collar ? 0.047 : 0.032,
    attenuationColor: new THREE.Color(whiteJade ? 0xe3e9da : 0x87cdb3),
    attenuationDistance: 0.055,
    clearcoat: 0.32,
    clearcoatRoughness: 0.095,
    envMapIntensity: 1.15,
  });
  if (whiteJade) jade.defines.WHITE_JADE = 1;
  jade.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 jadePosition;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\njadePosition = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 jadePosition;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        #ifdef USE_MAP
          // The collar atlas contains both pale beads and green accents in one mesh.
          vec3 pigment = diffuseColor.rgb / diffuse;
          float green = smoothstep(0.25, 0.84, pigment.g - max(pigment.r, pigment.b));
          diffuseColor.rgb = mix(diffuse, diffuseColor.rgb, 0.12) * mix(vec3(1.0), vec3(0.49, 0.87, 0.67), green);
        #endif
        vec2 grain = vec2(jadePosition.x + 0.63 * jadePosition.z,
                          jadePosition.y - 0.47 * jadePosition.z) * 85.0;
        grain = mat2(0.8, 0.6, -0.6, 0.8) * grain;
        float broad = accSmoothNoise(grain + 0.85 * accSmoothNoise(grain * 0.67));
        float fine = accSmoothNoise(grain * vec2(2.4, 4.2) + 1.45 * broad);
        float cloud = smoothstep(0.20, 0.85, 0.60 * broad + 0.40 * fine);
        #ifdef WHITE_JADE
          diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.90, 0.92, 0.88),
                                 mix(diffuseColor.rgb, vec3(0.97, 0.96, 0.91), 0.32), cloud);
        #else
          diffuseColor.rgb = mix(diffuseColor.rgb * vec3(0.85, 0.95, 0.91),
                                 mix(diffuseColor.rgb, vec3(0.84, 0.93, 0.82), 0.32), cloud);
        #endif`)
      .replace('#include <transmission_fragment>', THREE.ShaderChunk.transmission_fragment
        .replace('material.transmission = transmission;', 'material.transmission = transmission * mix(1.08, 0.76, cloud);')
        .replace('material.thickness = thickness;', 'material.thickness = thickness * mix(0.25, 1.0, abs(dot(normal, normalize(vViewPosition))));'));
  };
  return jade;
}

// Match the visible tip coverage in the shadow map so transparent fringe casts a soft shadow.
function hairShadow(tipControl, scale, time) {
  const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
  depth.onBeforeCompile = shader => {
    shader.uniforms.uTipControl = tipControl;
    shader.uniforms.uShadowTipScale = { value: scale };
    shader.uniforms.uHairHemTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float gufengTip; attribute float rearVisibility; varying float tipPosition; varying float rearOpacity; varying vec3 hemWorld;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nhemWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntipPosition = gufengTip; rearOpacity = rearVisibility;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTipControl; uniform float uShadowTipScale; varying float tipPosition; varying float rearOpacity; varying vec3 hemWorld; uniform float uHairHemTime;\n${longHairHem}`)
      .replace('#include <alphatest_fragment>', `#include <alphatest_fragment>
        float end = clamp(uTipControl * uShadowTipScale, 0.001, 1.0);
        float coverage = uTipControl < 0.01 ? 1.0 : smoothstep(0.0, end, tipPosition);
        coverage *= rearOpacity * hairHem(hemWorld, uHairHemTime).a;
        if (coverage < 0.001 || fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) > coverage) discard;`);
  };
  return depth;
}

function installHair(source, frame, motion, state, makeHair, time, tipControl, mobileHair) {
  const geometry = source.geometry;
  const root = new THREE.Bone();
  root.name = 'GufengHairAnchor';
  frame.add(root);
  const bones = [root];
  const chains = [];
  const starts = [
    new THREE.Vector3(0.21, 0.36, 0.15),
    new THREE.Vector3(-0.21, 0.36, 0.15),
    new THREE.Vector3(0, 0.27, -0.33)
  ];
  const spacing = 0.35;
  for (const [index, origin] of starts.entries()) {
    let parent = root;
    const chain = [];
    for (let level = 0; level < 4; level++) {
      const bone = new THREE.Bone();
      bone.name = 'GufengLock_' + index + '_' + level;
      if (level === 0) bone.position.copy(origin);
      else bone.position.y = -spacing;
      parent.add(bone);
      chain.push(bones.length);
      bones.push(bone);
      if (mobileHair) mobileHair.bindLong(bone, level);
      else motion.hair(bone, 12 - level * 1.65, 0.62 - level * 0.045, 0.14 + level * 0.020, 8.5 + level, Math.sign(origin.x));
      parent = bone;
    }
    chains.push(chain);
  }

  const fringe = [];
  for (const side of [-1, 0, 1]) {
    const bone = new THREE.Bone();
    bone.name = 'GufengFringe_' + side;
    bone.position.set(side * 0.20, side ? 0.24 : 0.36, side ? 0.14 : 0.23);
    root.add(bone);
    fringe.push(bones.length);
    bones.push(bone);
    if (mobileHair) mobileHair.bindLong(bone, 0, true);
    else motion.hair(bone, side ? 15 : 19, 0.58, side ? 0.17 : 0.12, side ? 11 : 8, side);
  }
  const pos = geometry.attributes.position;
  const tips = new Float32Array(pos.count);
  const coverage = new Float32Array(pos.count);
  const ids = new Uint16Array(pos.count * 4);
  const weights = new Float32Array(pos.count * 4);
  // Two fringe weights and up to two neighbours from each of three chains.
  // Reuse a small accumulator. The root can be shared by multiple chains.
  const joints = new Uint16Array(8);
  const amounts = new Float64Array(8);
  let count = 0, rootIndex = -1;
  function add(id, weight) {
    if (weight <= 0) return;
    if (id === 0) {
      if (rootIndex !== -1) {
        amounts[rootIndex] += weight;
        return;
      }
      rootIndex = count;
    }
    joints[count] = id;
    amounts[count++] = weight;
  }
  for (let i = 0; i < pos.count; i++) {
    tips[i] = geometry.attributes.color.getX(i);
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const front = THREE.MathUtils.smoothstep(z, -0.12, 0.11);
    const left = THREE.MathUtils.smoothstep(x, -0.075, 0.075);
    count = 0;
    rootIndex = -1;
    coverage[i] = rearCoverage(x, y, z);
    const smooth = THREE.MathUtils.smoothstep;
    const central = 1 - smooth(Math.abs(x), 0.11, 0.18);
    const bang = central * smooth(z, 0.17, 0.25) * (1 - smooth(y, 0.135, 0.35));
    const temple = (1 - central) * smooth(z, -0.015, 0.11) * smooth(y, -0.20, -0.11) * (1 - smooth(y, 0.04, 0.26));
    const shortWeight = Math.min(1, bang + temple);
    add(fringe[1], bang);
    add(fringe[x < 0 ? 0 : 2], temple);
    for (let c=0; c<3; c++) {
      const region = c === 2 ? 1-front : front * (c ? 1-left : left);
      if (region <= 0) continue;
      const amount = region * (1 - shortWeight);
      const s = THREE.MathUtils.clamp((starts[c].y - y) / spacing, 0, 4);
      const level = Math.floor(s), t = s - level;
      add(level ? chains[c][level - 1] : 0, amount * (1 - t));
      if (level < 4) add(chains[c][level], amount * t);
    }
    // Stable descending order keeps precisely the same tie break as the
    // artist's skinning. No per-vertex Map, arrays or sorting callbacks.
    for (let j = 1; j < count; j++) {
      const weight = amounts[j], id = joints[j];
      let k = j;
      while (k > 0 && amounts[k-1] < weight) {
        amounts[k] = amounts[k-1];
        joints[k] = joints[k-1];
        k--;
      }
      amounts[k] = weight;
      joints[k] = id;
    }
    const top = Math.min(count,4);
    let total = 0;
    for (let j=0; j<top; j++) total += amounts[j];
    for (let j=0; j<top; j++) {
      ids[i*4+j] = joints[j];
      weights[i*4+j] = amounts[j]/total;
    }
  }
  geometry.setAttribute('rearVisibility', new THREE.BufferAttribute(coverage, 1));
  geometry.setAttribute('gufengTip', new THREE.BufferAttribute(tips, 1));
  geometry.setAttribute('skinIndex', new THREE.BufferAttribute(ids, 4));
  geometry.setAttribute('skinWeight', new THREE.BufferAttribute(weights, 4));
  const skeleton = new THREE.Skeleton(bones);
  frame.updateWorldMatrix(true, true);
  skeleton.calculateInverses();
  for (const pass of ['core','blend']) {
    const material = makeHair(source.material.map, true, geometry.attributes.color.itemSize, pass, source.userData.fadeLength / 1.5);
    useOutfitSweep(material, state.uniform, time, false, 'long-hair-' + pass);
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.name = 'GufengHair_' + pass;
    mesh.frustumCulled = false;
    mesh.receiveShadow = false;
    mesh.userData.gufengCastsShadow = pass === 'core';
    if (pass === 'core') mesh.customDepthMaterial = hairShadow(tipControl, source.userData.fadeLength / 1.5, time);
    mesh.renderOrder = pass === 'core' ? 1 : 2;
    mesh.visible = false;
    frame.add(mesh);
    mesh.updateWorldMatrix(true, false);
    mesh.bind(skeleton, mesh.matrixWorld);
    state.meshes.push(mesh);
  }
}

export function installGufeng(outfit, rig, restHeadFrame, state, makeHair, environment, time, tipControl, fabric) {
  const frame = new THREE.Group();
  frame.name = 'GufengHeadFrame';
  restHeadFrame.decompose(frame.position, frame.quaternion, frame.scale);
  rig.headBone.add(frame);
  frame.updateWorldMatrix(true, false);
  outfit.updateMatrixWorld(true);
  const motion = createOutfitMotion();
  state.motion = motion;
  for (let part of [...outfit.children]) {
    if (part.name === 'GufengHair') {
      installHair(part, frame, motion, state, makeHair, time, tipControl, rig.mobileHair);
      continue;
    }
    const garment = part.name === 'GufengGarment';
    const pinChain = Array.isArray(part.userData.chainPath);
    const hanging = /Earring|Inner|Outer/.test(part.name);
    const bind = hanging && motion.suspend(part, frame);
    if (pinChain) part = installPinChain(part, frame, motion);
    else if (!hanging) (garment ? rig.root : frame).add(part);
    part.traverse(mesh => {
      if (!mesh.isMesh) return;
      const isMetal = mesh.material.metalness > 0.7;
      const whiteJade = /珠母|champagne pearl|petal mother-of-pearl|^Gufeng_Bead$/.test(mesh.material.name);
      const isJade = whiteJade || /青白玉|pale celadon nephrite|^Gufeng_PinDrop$/.test(mesh.material.name);
      const finish = ornamentFinish(mesh, fabric);
      if (bind) bind(mesh);
      const material = finish ?? (isJade ? finishJade(mesh.material, whiteJade) : isMetal ? finishMetal(mesh.material) : mesh.material.clone());
      if (/^Gufeng_(PlumSilver|ChainSilver)$/.test(material.name)) {
        material.roughness = mesh.material.roughness;
        material.side = THREE.FrontSide;
      }
      material.envMap = environment;
      if (!finish && !isMetal && !isJade) material.envMapIntensity = 0.38;
      if (garment && !isJade) {
        material.transparent = true;
        if (rig.mobileHair) material.forceSinglePass = true;
        material.side = THREE.DoubleSide;
        if (material.normalMap) material.normalMap.anisotropy = 4;
      }
      mesh.material = material;
      useOutfitSweep(material, state.uniform, time, garment, garment ? 'brocade' : 'jewelry');
      mesh.visible = false;
      mesh.receiveShadow = true;
      mesh.userData.gufengCastsShadow = !garment && !pinChain;
      // Blend the thread edges after the gown and rear hair have filled the background.
      mesh.renderOrder = garment ? 1 : material.name.includes('vermilion silk') ? 2.1 : 0;
      state.meshes.push(mesh);
    });
  }
}
