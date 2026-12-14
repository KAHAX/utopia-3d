import * as THREE from 'three';

// Keep both sides of a handoff complementary, including when it reverses.
// The feather scales with screen diagonal so wide screens don't get a hard wipe.
export const springWave = `
  uniform float uAspect;
  uniform vec3 uWaveSides; // winter, moon, spring
  float waveDistance(vec2 screen, float reveal, float side) {
    vec2 metric = vec2(uAspect, 1.0);
    float extent = 0.5 * length(metric);
    float progress = side > 0.0 ? reveal : 1.0 - reveal;
    float r = length((screen - 0.5) * metric) / extent;
    return (r - mix(-0.16, 1.16, progress)) * side;
  }
  float waveCover(float dist, float reveal) {
    return mix(1.0 - smoothstep(-0.16, 0.16, dist), reveal, 0.22);
  }
`;

// One background draw call. Positions are seeds for continuous, looping screen-space paths.
export function createSpringDrift(atmos, background) {
  const capacity = 560;
  const seeds = new Float32Array(capacity * 3);
  let seed = 4327;
  for (let i = 0; i < seeds.length; i++) {
    seed = (seed * 16807) % 2147483647;
    seeds[i] = seed / 2147483647;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: atmos.uTime,
      uIntensity: atmos.uIntensity,
      uReveal: background.uGufengBg,
      uWaveSides: background.uWaveSides,
      uAspect: background.uAspect,
      uOriginalCount: { value: 0 },
      uScale: { value: 1 },
    },
    vertexShader: `
      ${springWave}
      uniform float uTime, uScale, uReveal, uIntensity, uOriginalCount;
      varying vec4 vMotion;
      varying vec3 vTint;
      void main() {
        float t = uTime;
        float z = position.z;
        float phase = position.x * 6.2831853;
        // Preserve the original petal population; all extra seeds are willow fluff.
        float petal = float(gl_VertexID) < uOriginalCount ? step(0.62, fract(z * 19.0)) : 0.0;
        float speed = 0.62 + 0.55 * z + 0.24 * fract(z * 53.0);
        float flutter = t * (0.85 + 0.7 * z) + phase;
        // A shared gust carries willow fluff farther than the heavier petals.
        float gust = sin(t * 0.59 + position.y * 2.4) + 0.4 * sin(t * 1.12 + phase);
        vec2 p = position.xy;
        p.x += speed * t * mix(0.039, 0.031, petal) + 0.037 * gust + 0.011 * sin(flutter);
        p.y -= speed * t * mix(0.019, 0.049, petal);
        p.y += 0.022 * sin(flutter * 0.74) + 0.009 * cos(flutter * 1.8) + 0.015 * gust;
        p = fract(p);
        vec2 edge = min(p, 1.0 - p);
        float fade = smoothstep(0.0, 0.048, min(edge.x, edge.y));
        // Dim passing petals near the title and the ensemble labels.
        float title = (1.0 - smoothstep(0.18, 0.29, p.x)) * smoothstep(0.55, 0.67, p.y);
        float menu = smoothstep(0.71, 0.81, p.x) * (1.0 - smoothstep(0.14, 0.26, abs(p.y - 0.45)));
        float seal = smoothstep(0.80, 0.92, p.x) * (1.0 - smoothstep(0.22, 0.35, p.y));
        fade *= 1.0 - 0.58 * max(max(title,menu),seal);
        fade *= waveCover(waveDistance(p, uReveal, uWaveSides.z), uReveal);
        float turn = flutter * 1.63 + position.y * 6.28;
        float angle = 0.48 + 0.83 * sin(flutter) + petal * (turn * 0.37 + phase);
        float width = mix(0.52, 0.21 + 0.50 * abs(cos(turn)), petal);
        float alpha = mix(0.37, 0.75, z) * (0.84 + 0.16 * cos(turn));
        vMotion = vec4(cos(angle), sin(angle), width, fade * alpha * sqrt(uIntensity));
        vTint = vec3(petal, fract(z * 37.0), z);
        gl_PointSize = uScale * mix(3.45 + 4.6 * z, 9.5 + 11.5 * z * z, petal);
        // Keep the sprites behind opaque geometry and draw before translucent hair.
        gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
      }
    `,
    fragmentShader: `
      varying vec4 vMotion;
      varying vec3 vTint;
      void main() {
        vec2 q = gl_PointCoord * 2.0 - 1.0;
        vec2 p = mat2(vMotion.x, -vMotion.y, vMotion.y, vMotion.x) * q;
        vec3 color = vec3(1.0, 0.93, 0.79);
        float coverage;
        if (vTint.x > 0.5) {
          // A cupped petal with a tapered base, blush fold and pearl edge.
          p.y += 0.19 * (p.x * p.x - 0.35);
          p.y /= vMotion.z * (1.0 + 0.36 * p.x);
          float r = length(p);
          float softness = mix(0.47, 0.20, vTint.z);
          coverage = 1.0 - smoothstep(0.92 - softness, 0.98, r);
          vec3 blush = mix(vec3(0.97, 0.36, 0.31), vec3(1.0, 0.68, 0.54), vTint.y);
          color = mix(blush, vec3(1.0, 0.90, 0.83), smoothstep(-0.62, 1.0, p.x - p.y * 0.48));
        } else {
          // Soft willow fluff, with a fine taper trailing the wind.
          p.y /= vMotion.z + 0.2 * p.x;
          coverage = 1.0 - smoothstep(0.02, 1.0, length(p));
        }
        gl_FragColor = vec4(color, min(0.92, coverage * vMotion.w));
      }
    `,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = -9;
  points.visible = false;
  function resize(w, h, pixelRatio, density) {
    const scale = THREE.MathUtils.clamp(h / 850, 0.8, 1.35);
    material.uniforms.uScale.value = pixelRatio * scale;
    const original = Math.round(density * Math.min(350, w * h / (5400 * scale * scale)));
    material.uniforms.uOriginalCount.value = original;
    background.uAspect.value = w / h;
    geometry.setDrawRange(0, Math.round(original * 1.46));
  }
  return { points, resize };
}
