import * as THREE from 'three';
import { finishJade, useOutfitSweep } from './gufeng.js';
import { createKitsuneMotion } from './kitsune-motion.js';

// The robe is cut at world y = -1.02. Reuse the studio shimmer at its true edge,
// allowing the drop to continue below it without a stack of glowing metal passes.
const robeHem = `
  float pattern;
  vec3 tint;
  vec3 hemPoint = vArmorWorldPos;
  hemPoint.y = -.91 + 1.55 * (hemPoint.y + 1.018);
  vec4 hem = studioHem(hemPoint, uTime, pattern, tint);
  float armorAlpha = hem.a * smoothstep(-1.017,-.939,vArmorWorldPos.y);
  totalEmissiveRadiance += hem.rgb * .48;`;
const fringeHem = `
  float armorAlpha = smoothstep(-1.034,-.935,vArmorWorldPos.y);`;

const base = '/model/kitsune/';
export const kitsuneRobeDrop = 0.024;

export async function loadKitsune(loader, mobile = false) {
  const textures = new THREE.TextureLoader();
  const [glb, color, relief, satin, ribbon, ribbonNormal, twist, veil] = await Promise.all([
    loader.loadAsync(base + 'ensemble.glb'),
    ...['indigo', 'embroidery', 'satin', 'ribbon', 'ribbon-normal', 'twist', 'moon-veil']
      .map(name => {
        const dir = mobile && (name === 'indigo' || name === 'embroidery') ? '/model/mobile/' : base;
        return textures.loadAsync(dir + name + '.webp');
      }),
  ]);
  for (const map of [color, relief, satin, ribbon, ribbonNormal, twist, veil]) {
    map.flipY = false;
    map.anisotropy = 4;
    if (map !== color && map !== relief && map !== veil) map.wrapS = map.wrapT = THREE.RepeatWrapping;
  }
  color.colorSpace = ribbon.colorSpace = THREE.SRGBColorSpace;
  return { outfit: glb.scene, color, relief, satin, ribbon, ribbonNormal, twist, veil };
}

function makeRobe({color, relief, satin, veil}) {
  const silk = new THREE.MeshPhysicalMaterial({
    map: color, normalMap: relief, normalScale: new THREE.Vector2(.19,.19),
    roughness: .43, sheen: .36, sheenColor: 0x9caede, sheenRoughness: .45,
    specularIntensity: .48, envMapIntensity: .51, side: THREE.DoubleSide,
  });
  silk.onBeforeCompile = shader => {
    shader.uniforms.uSatin = {value: satin};
    shader.uniforms.uVeil = {value: veil};
    // Cut the paired embroidery panels in garment space. UV islands on this
    // atlas are tiny and discontinuous across the front and the shoulders.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGarment;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGarment = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vGarment;
        uniform sampler2D uSatin, uVeil;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 dye = diffuseColor.rgb;
        float piping = smoothstep(.10,.29, dye.r - max(dye.g,dye.b))*(1.-smoothstep(.09,.24,dye.g));
        float skin = smoothstep(.06,.21, dye.r-dye.b) * smoothstep(.10,.31,dye.g);
        vec2 cut = vec2(abs(vGarment.x),-vGarment.y);
        float cloth = 1. - skin*smoothstep(.353,.388,cut.x);
        float blue = smoothstep(-.018,.055,dye.b-dye.r);
        float cuff = smoothstep(.33,.38,cut.x) * smoothstep(.433,.49,cut.y) * (1.-smoothstep(.627,.698,cut.y));
        float neck = 1.-smoothstep(.31,.34,cut.y);
        float seam = (1.-smoothstep(.011,.024,cut.x))*(1.-smoothstep(.41,.48,cut.y));
        float trim = max(max(neck,seam),cuff)*smoothstep(.046,.20,dye.g);
        float ground = cloth*(1.-piping)*(1.-trim);
        // Retain the broad shadows of the original dye but suppress its
        // broken white hatch marks before adding the new silver yarn.
        float field = texture2D(map,vMapUv,2.45).g;
        float fold = smoothstep(.003,.092,mix(field,dye.g,.12));
        vec3 indigo = mix(vec3(.004,.006,.030),vec3(.039,.061,.179),fold);
        indigo *= .88 + .22*blue;
        vec2 silkSlope = texture2D(uSatin,vMapUv * 16.).rg * 2. - 1.;
        vec2 panel = (cut - vec2(0.,.18))/vec2(.64,.84);
        float loom = texture2D(uVeil,panel).r;
        float front = smoothstep(-.16,-.008,vGarment.z);
        float shimmer = .85 + .15*sin(35.*cut.y + 19.*cut.x);
        float stitch = smoothstep(.14,.82,loom)*front*ground*shimmer;
        float jacquard = min(loom,.17)*ground*(1.-.5*stitch);
        vec3 yarn = mix(vec3(.135,.235,.445),vec3(.71,.84,.99),stitch);
        vec3 fabric = indigo*(1. + 1.65*jacquard) + vec3(.012,.031,.068)*jacquard;
        fabric = mix(fabric,yarn,stitch*.84);
        fabric *= 1. + (.21+.37*stitch)*(silkSlope.x+silkSlope.y);
        vec3 border = dye * vec3(.83,.97,1.15);
        fabric = mix(fabric,border,trim);
        fabric = mix(fabric,dye*vec3(1.14,.77,.66),piping);
        diffuseColor.rgb = mix(dye,fabric,cloth);`)
      .replace('#include <normal_fragment_maps>', THREE.ShaderChunk.normal_fragment_maps
        .replace('mapN.xy *= normalScale;', `
          mapN.xy = cloth*(mapN.xy*normalScale + silkSlope*.52);
          mapN.z = max(.82,mapN.z);`) + `
        // Raise the silver thread with a surface gradient independent of the
        // original tangent seams. Mip filtering softens relief at distance.
        float height = loom * mix(.18,1.,front) * .00052;
        vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
        vec3 gradient = cross(dy,normal)*dFdx(height) + cross(normal,dx)*dFdy(height);
        float area = dot(dx,cross(dy,normal));
        normal = normalize(normal - gradient * ground * sign(area)/max(abs(area),1.e-7));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(.59,roughnessFactor - .133*stitch - .23*jacquard - .05*piping + .04*silkSlope.x,cloth);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = .42 * stitch + .18 * trim*cloth;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        material.sheenColor *= cloth * (1. - .68*piping);
        material.sheenColor += vec3(.16,.21,.29)*(stitch + jacquard);`);
  };
  return silk;
}

function finish(name, maps, head) {
  const physical = properties => new THREE.MeshPhysicalMaterial(properties);
  const metal = (color, roughness) => physical({color, metalness:.95, roughness,
    clearcoat:.18, clearcoatRoughness:.16, envMapIntensity:1.07});
  switch (name) {
    case 'K_Silk': return makeRobe(maps);
    case 'K_Gold': return metal(0xbac8da,.202);
    case 'K_LightGold': return metal(head ? 0xffcf86 : 0xe0eaf9,.165);
    case 'K_Antique': return metal(0x78869a,.30);
    case 'K_Inlay': {
      const m = metal(0xffffff,.225);
      m.map = maps.color;
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <map_fragment>', `#include <map_fragment>
            float lacquer = 1. - smoothstep(.065,.42,diffuseColor.g);
            diffuseColor.rgb = mix(vec3(.51,.60,.73), vec3(.54,.009,.006),lacquer);`)
          .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
            metalnessFactor = mix(.96,.055,lacquer);`);
      };
      return m;
    }
    case 'K_Jade': return finishJade({name, map:null},false);
    case 'K_Pearl': return physical({color:0xffeddb, metalness:.19, roughness:.21, clearcoat:.47,
      clearcoatRoughness:.13, iridescence:.18, iridescenceIOR:1.31, envMapIntensity:1.05});
    case 'K_Enamel':
    case 'K_Ruby': return physical({color:name === 'K_Ruby' ? 0xb41220 : 0xaa1016,
      roughness: name==='K_Ruby' ? .15 : .26, metalness:.14,
      clearcoat:.73, clearcoatRoughness:.09, envMapIntensity:1.26});
    case 'K_Ribbon': return physical({map:maps.ribbon, normalMap:maps.ribbonNormal,
      normalScale:new THREE.Vector2(.82,.82), roughness:.54, sheen:.4, sheenColor:0xff9a6c,
      sheenRoughness:.56, envMapIntensity:.39, side:THREE.DoubleSide});
    case 'K_Braid':
    case 'K_Cord':
    case 'K_Tassel': {
      const m = physical({color:0xc3111c, roughness:.54, sheen:.48, sheenColor:0xf68656,
        sheenRoughness:.53, envMapIntensity:.35, specularIntensity:.39});
      if (name === 'K_Braid') {
        m.normalMap = maps.twist;
        m.normalScale.setScalar(.8);
      }
      if (name === 'K_Tassel') {
        m.onBeforeCompile = shader => {
          shader.vertexShader = 'varying vec3 silkRest;\n' + shader.vertexShader.replace(
            '#include <begin_vertex>', '#include <begin_vertex>\nsilkRest = position;');
          shader.fragmentShader = 'varying vec3 silkRest;\n' + shader.fragmentShader.replace(
            '#include <map_fragment>', `#include <map_fragment>
              float x = silkRest.x - (silkRest.x < -.07 ? -.156 : .003);
              float strand = (x + .24*silkRest.z + .002*sin(27.*silkRest.y + x*54.))*2450.;
              float floss = sin(strand)*cos(.37*strand)/(1.+fwidth(strand)*.38);
              diffuseColor.rgb *= 1. + floss*.52;`);
        };
      }
      return m;
    }
    default: throw new Error('Unknown Kitsune finish ' + name);
  }
}

export function installKitsune(maps, rig, restHead, group, environment, time) {
  const frame = new THREE.Group();
  frame.name = 'KitsuneHead';
  restHead.decompose(frame.position,frame.quaternion,frame.scale);
  const body = new THREE.Group();
  body.name = 'KitsuneBody';
  body.position.y = -kitsuneRobeDrop;
  const materials = new Map();
  const meshes = [];
  for (const part of [...maps.outfit.children]) {
    const head = /Ear|Clips/.test(part.name);
    (head ? frame : body).add(part);
    part.traverse(mesh => {
      if (!mesh.isMesh) return;
      const name = mesh.material.name;
      const key = name + (head ? '-head' : part.name === 'KitsuneDrop' ? '-drop' : '-body');
      if (!materials.has(key)) {
        const mat = finish(name, maps, head);
        mat.name = name;
        mat.envMap = environment;
        if (!head) {
          mat.transparent = true;
          mat.forceSinglePass = true;
        }
        const hem = head ? false : part.name === 'KitsuneDrop' ? fringeHem : robeHem;
        useOutfitSweep(mat,group.uniform,time,hem,'kitsune-'+key);
        materials.set(key,mat);
      }
      mesh.material = materials.get(key);
      mesh.visible = false;
      mesh.receiveShadow = true;
      mesh.renderOrder = name === 'K_Silk' ? 1 : head ? 0 : 1.1;
      meshes.push(mesh);
    });
  }
  group.motion = createKitsuneMotion(frame,body);
  rig.root.add(body);
  rig.headBone.add(frame);
  group.meshes.push(...meshes);
}
