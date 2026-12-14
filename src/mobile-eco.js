import { BufferAttribute } from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

// The alternate triangles reference the same Draco vertices. This preserves
// every rig, UV and expression and makes tier changes synchronous.
export class MobileDetail {
  constructor() {
    this.entries = [];
    this.jade = new Map();
    this.eco = false;
  }

  async register(gltf) {
    const pending = [];
    gltf.scene.traverse(({ geometry }) => {
      const meta = geometry?.userData.ecoIndex;
      if (!meta || !geometry.index) return;
      const full = geometry.index;
      if (full.array[0] !== meta.first || full.array[full.count - 1] !== meta.last) return;
      pending.push(Promise.all([MeshoptDecoder.ready, gltf.parser.getDependency('bufferView', meta.view)])
        .then(([, bytes]) => {
          const array = new full.array.constructor(meta.count);
          MeshoptDecoder.decodeIndexBuffer(new Uint8Array(array.buffer), meta.count,
            array.BYTES_PER_ELEMENT, new Uint8Array(bytes));
          const reduced = new BufferAttribute(array, 1);
          this.entries.push({ geometry, full, reduced });
          if (this.eco) geometry.setIndex(reduced);
        }));
    });
    await Promise.all(pending).catch(error => console.warn('Using full mobile geometry', error));
    return gltf;
  }

  // Even a single tiny transmissive bead makes Three render the whole
  // opaque scene again. Keep the jade pigment, grain and clear coat.
  registerJewelry(meshes) {
    for (const { material } of meshes) {
      if (material.transmission > 0 && !this.jade.has(material)) {
        this.jade.set(material, material.transmission);
        if (this.eco) material.transmission = 0;
      }
    }
  }

  select(eco) {
    this.eco = eco;
    for (const [material, amount] of this.jade) material.transmission = eco ? 0 : amount;
    for (const { geometry, full, reduced } of this.entries) geometry.setIndex(eco ? reduced : full);
  }
}

// Hair cards overlap heavily. Keep the original strand texture, fade,
// outfit sweep and rim, replacing physical lighting and environment reads.
export function shadeEcoHair(shader) {
  shader.fragmentShader = shader.fragmentShader.replace(
    /#include <lights_physical_fragment>[\s\S]*?#include <opaque_fragment>/,
    `float key = max(dot(normal, vec3(.48,.60,.64)), 0.);
     float fill = max(dot(normal, vec3(-.74,.36,.56)), 0.);
     vec3 light = vec3(.32,.30,.30) + key * vec3(.66,.61,.55) + fill * vec3(.29,.31,.38);
     vec3 outgoingLight = diffuseColor.rgb * light + totalEmissiveRadiance;
     #include <opaque_fragment>`
  );
}

// With direct canvas output, finish strand scatter, eye occlusion and skin
// shading in linear space before applying the built-in display transform.
export function finishLinear(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <tonemapping_fragment>', '')
    .replace('#include <colorspace_fragment>', '')
    .replace('#include <dithering_fragment>', `#include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <dithering_fragment>`);
}
