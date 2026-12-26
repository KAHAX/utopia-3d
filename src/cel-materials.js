import { pens, pigment } from './cel-palette.js';
import { DoubleSide, MeshBasicMaterial } from 'three';
import { shadeEcoHair } from './mobile-eco.js';

// Reuse the portrait's maps, light rig and live uniform references.
// Each variant has its own program, but shares the mesh and skeleton.
export function classify(mesh, material, head) {
  const name = mesh.name + ' ' + material.name;
  if (/^Cornea/.test(name)) return;
  if (/^(Teeth|Gums|Tongue)/.test(name) && material.isMeshBasicMaterial) return 'mouth';
  if (!material.isMeshStandardMaterial) return;
  if (mesh === head) return 'skin';
  if (/Eyeball/.test(name)) return 'iris';
  if (/GufengHair|fe37b486/.test(name)) return 'hair';
  return 'other';
}

function features(name, source) {
  return {
    IS_SILK: /K_Silk/.test(name),
    IS_BROCADE: /GufengGarment|Gufeng_Dress|Gufeng_Brocade/.test(name),
    IS_CORE: !source.transparent,
    IS_GOLD: /gold|Seam|BunCaps|Earring|Hair_Clip|Torus/i.test(name) &&
      !/K_|Jade|Tassel|Silk|Bead/.test(name),
    IS_MASK: /Fox_Mask|82c0d0c4/.test(name),
    IS_SNOW: /Christmas|da8c402c|39265ab8|46e1c792/.test(name),
    IS_ARMOR: /Cyber_|4877a659|52b74dfc/.test(name),
    IS_METAL: source.metalness > .55 || /Hair_Clip|KitsuneClips|K_Gold/.test(name),
  };
}

function hairCoverage(src, long) {
  // With a single hair layer a wide random cutoff turns each card end into
  // isolated dark dots under the contour pass. Restrict it to the fringe.
  if (long) {
    return src
      .replace('tipAlpha *= rearOpacity * tipHem.a;',
        'tipAlpha *= rearOpacity * smoothstep(.153,.929,tipHem.a);')
      .replace('ign > combAlpha',
        'mix(mix(.87+.126*ign,.29,smoothstep(.79,.99,tipHem.a)),.30+.106*ign,uSingleLayerHair) > combAlpha')
      .replace('finalAlpha >= 0.995','finalAlpha >= mix(.992,.36,smoothstep(.795,.998,tipHem.a))')
      .replace('finalAlpha * 0.78;', 'finalAlpha * mix(.32,.78,smoothstep(.39,.957,tipHem.a));');
  }
  // Stagger short hair ends in rest space and keep the fade slider effective.
  return src.replace('float silSoft =', `
       float hem=0.;
       float seamY=vHairLocalPos.y;
       if (seamY < -.077) {
         float phi=atan(vHairLocalPos.x,vHairLocalPos.z+.038);
         float selectEnd=1.-smoothstep(-.15,-.077,seamY);
         float cut=.006*cos(21.*phi-.75)+.005*sin(39.*phi+1.5)+.002*cos(68.*phi+2.);
         float spikes=pow(.5+.5*cos(83.*phi+7.*sin(6.*phi)+16.*seamY),3.);
         float lockTip=.202+cut+.009*spikes+.011*(vHairData.b-.5);
         float distanceToTip=seamY+lockTip;
         hem=selectEnd*(1.-smoothstep(.002,.021,distanceToTip));
         float shape=smoothstep(-.013,.012,distanceToTip);
         tipAlpha=mix(tipAlpha,shape*smoothstep(.025,max(.05,.3154*fromMax),vHairData.r),selectEnd*smoothstep(0.,.1,uTipFade));
       }

       float silSoft =`)
    .replace('ign > combAlpha', 'mix(mix(.29,.36+.134*ign,hem),.30+.118*ign,uSingleLayerHair) > combAlpha')
    .replace('finalAlpha >= 0.995','finalAlpha >= mix(.36,.72,hem)');
}

function lipLight(src) {
  return src
    .replace('vec3(0.84, 0.56, 0.59);',
      'vec3(.99,.69,.76) + vec3(.032,.014,.012);')
    .replace('max(lipFold, max(nostril', 'max(lipFold*.88, max(nostril')
    .replace('min(gl_FragColor.rgb, inShade), contact);', `min(gl_FragColor.rgb, inShade), contact);
      float depthLip = (1.-smoothstep(.004,.014,abs(p.y+.069))) *
        (1.-smoothstep(.062,.082,x)) * smoothstep(.163,.204,p.z);
      vec3 roseLight = mix(vec3(.138,.024,.033),vec3(.27,.093,.076),smoothstep(.023,.063,x));
      gl_FragColor.rgb += depthLip*roseLight*(1.-smoothstep(.025,.44,gl_FragColor.r));`);
}

function variant(mesh, base, kind, shared, contact, compactFur) {
  const mat = base.clone();
  if (base.defines) mat.defines = { ...base.defines };
  const name = mesh.name + ' ' + base.name;
  const flags = features(name,base);
  const long = name.includes('GufengHair');
  const fur = name.includes('FurShell');
  // Retain jade pigment and specular bands without an extra refraction pass.
  if (mat.transmission > 0) mat.transmission = 0;
  // The ink pass already uses coverage, and its hair cards are transparent
  // only at their edges. Submit both sides together, including the tip fill.
  if (mat.side === DoubleSide && mat.transparent) mat.forceSinglePass = true;
  const baseKey = base.customProgramCacheKey();
  const key = [baseKey, 'ink-v34', kind, long, fur, ...Object.values(flags)].join(':');
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (shader, renderer) => {
    base.onBeforeCompile(shader, renderer);
    if (kind === 'mouth') {
      contact(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>', `
        gl_FragColor.rgb = mix(vec3(.42,.089,.113),vec3(.813,.24,.20),
                               smoothstep(.022,.066,abs(vSocket.x-.0022)));
        gl_FragColor.a = .5;`);
      return;
    }
    Object.assign(shader.uniforms, shared);
    // The final hair bands, silk highlights and rim are computed in locks.
    // A diffuse key and bounce are enough for the underlying luminance.
    if (kind === 'hair') shadeEcoHair(shader);
    let src = shader.fragmentShader;
    if (kind === 'hair') src = hairCoverage(src, long);
    if (kind === 'skin') src = lipLight(src);
    const hat = src.includes('float hatIvory=') ? '#define CEL_IVORY\n' : '';
    let pile = fur ? '\ngl_FragColor.a *= .13;' : '';
    if (compactFur && fur) {
      // The cel palette greatly attenuates fleece. Sample the centre of
      // each group of four shells and composite its coverage in one draw.
      shader.uniforms.uLayerT = {value:(mesh.userData.furLayer-1.5)/16};
      shader.uniforms.uFurDensity = {value:1};
      pile = `
        float transmit = 1. - .13*clamp(gl_FragColor.a,0.,1.);
        transmit *= transmit;
        gl_FragColor.a = 1. - transmit*transmit;`;
    }
    shader.fragmentShader = hat + pens + src.replace(/}\s*$/, pigment(kind,flags) + pile + '\n}');
  };
  return mat;
}

export function costumePass(shared, contact, mobile=false) {
  const skip = new MeshBasicMaterial({visible:false});
  const variants = new WeakMap();
  const objects = [], originals = [];
  let currentHead;
  function materialFor(mesh, original, head) {
    // All four desktop tiers include layers 4, 8, 12 and 16. Mobile has
    // its own reduced mesh set with an independent density correction.
    const layer = mesh.userData.furLayer;
    if (!mobile && layer && layer % 4) return skip;
    let entry = variants.get(mesh);
    if (!entry) {
      entry = new WeakMap();
      variants.set(mesh,entry);
    }
    let mat = entry.get(original);
    if (mat === undefined) {
      const kind = classify(mesh,original,head);
      mat = kind ? variant(mesh,original,kind,shared,contact,!mobile) : null;
      entry.set(original,mat);
    }
    return mat;
  }
  function swap(mesh) {
    if (!mesh.isMesh || !mesh.material?.visible) return;
    const original = mesh.material;
    const mat = materialFor(mesh,original,currentHead);
    if (!mat) return;
    objects.push(mesh);
    originals.push(original);
    mesh.material = mat;
  }
  // Traverse visible meshes to include late outfits and either iris variant.
  function withPigment(scene, head, render) {
    currentHead = head;
    try {
      scene.traverseVisible(swap);
      render(objects);
    } finally {
      for (let i = 0; i < objects.length; ++i) objects[i].material = originals[i];
      objects.length = originals.length = 0;
    }
  }
  withPigment.materialFor = materialFor;
  return withPigment;
}
