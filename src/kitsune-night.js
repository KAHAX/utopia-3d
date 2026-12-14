import * as THREE from 'three';
import { springWave } from './gufeng-spring.js';

// Screen-space light in units of the moon radius. Keep the silhouette round
// as the window changes shape, independent of the portrait camera.
export const moonlitScreen = `
  uniform float uKitsuneBg;

  vec3 moonlitSilk(vec2 screen) {
    vec2 p = (screen - vec2(.5, .522)) * vec2(uAspect, 1.);
    float radius = min(.421, .456*uAspect);
    vec2 q = p / radius;
    float r = length(q);
    float d = r - 1.;
    vec2 key = normalize(vec2(.79, .64 + .055*sin(uTime*.23)));
    float incidence = dot(q, key) / max(.001,r);
    float side = smoothstep(-.45,1.,incidence);
    float light = side*side;
    // A single, softly backlit disc. Its unlit side disappears into the ink.
    vec3 ink = vec3(.009,.014,.024);
    float wash = exp(-dot(p-vec2(.1,.08),p-vec2(.1,.08))*3.4);
    vec3 field = ink + vec3(.031,.041,.057)*wash;
    vec2 fill = (p+vec2(.34,.13))*vec2(1.,1.45);
    field += vec3(.026,.031,.039)*exp(-dot(fill,fill)*6.5);
    float outer = exp(-max(d,0.)*3.4);
    float inner = exp(min(d,0.)*6.);
    float softness = max(fwidth(d), .003);
    float outside = smoothstep(-softness-.12*(1.-side),softness+.12*(1.-side),d);
    float radiance = mix(.25*inner,outer,outside)*(.012+.988*light);
    float glint = exp(-abs(d)/(.004+softness)) * light*light;
    // Two long moving caustics and a fine highlight travelling along the arc.
    float arc = atan(q.y,q.x + .000001);
    float phase = 3.*arc + .91*uTime + .18*sin(uTime*.59);
    float wave = .5 + .5*cos(phase);
    float peak = exp(-10.*(1.-cos(phase+.16)));
    float flow = (wave*wave + .44*peak)*min(uIntensity,1.5);
    float rim = exp(-abs(d)*37.);
    radiance *= .92+.21*flow;
    glint *= .65+.89*flow;
    field += vec3(.079,.095,.12)*light*rim*flow;
    float strength = .86 + .14*uIntensity;
    return field + strength * (vec3(.115,.147,.19)*radiance
                      + vec3(.28,.325,.37)*glint);
  }
`;

// Sparse soft points behind the character. Each has a separate drift, a
// short bright core and a much wider falloff, all in one draw call.
export function createMoonLights(atmos, background) {
  const count = 88;
  const geometry = new THREE.BufferGeometry();
  const seeds = new Float32Array(count*3);
  let seed = 914;
  for (let i=0; i<seeds.length; ++i) {
    seed = seed*16807 % 2147483647;
    seeds[i] = seed/2147483647;
  }
  geometry.setAttribute('position',new THREE.BufferAttribute(seeds,3));
  const material = new THREE.ShaderMaterial({
    depthWrite:false, transparent:true, blending:THREE.AdditiveBlending,
    uniforms:{
      uTime:atmos.uTime, uIntensity:atmos.uIntensity, uReveal:background.uKitsuneBg,
      uAspect:background.uAspect, uWaveSides:background.uWaveSides,
      uScale:{value:1},
    },
    vertexShader:`
      ${springWave}
      uniform float uTime, uIntensity, uReveal, uScale;
      varying float intensity, depth;
      void main(){
        float t = uTime;
        depth = position.z;
        float phase = position.x*17. + position.y*26.;
        vec2 p = position.xy;
        p.x += (.028*sin(t*.43 + phase) + .013*sin(t*.87+phase*1.7))/max(.65,uAspect);
        p.y = fract(p.y + t*(.009+.013*depth) + .018*cos(.53*t+phase));
        float twinkle = .5 + .5*cos(t*(1.07+.86*depth)+phase);
        float pulse = twinkle*twinkle*(.69+.31*sin(t*.77+phase*1.34));
        vec2 edge = min(p,1.-p);
        float veil = smoothstep(.01,.1,min(edge.x,edge.y));
        veil *= smoothstep(.04,.23,abs(p.x-.5));
        veil *= 1.-.83*(1.-smoothstep(.14,.29,edge.x))*(1.-smoothstep(.16,.29,edge.y));
        veil *= waveCover(waveDistance(p,uReveal,uWaveSides.y),uReveal);
        intensity = veil*(.048+1.3*pulse)*sqrt(uIntensity);
        gl_PointSize = uScale*(19.+39.*depth*depth)*(1.+.22*pulse);
        gl_Position = vec4(p*2.-1.,.9999,1.);
      }`,
    fragmentShader:`
      varying float intensity, depth;
      void main(){
        vec2 q = gl_PointCoord*2.-1.;
        float r = dot(q,q);
        float core = exp(-r*mix(170.,350.,depth));
        float glow = .24*exp(-r*31.)+.064*exp(-r*5.);
        vec3 halo = mix(vec3(.6,.79,1.),vec3(1.,.8,.46),depth);
        gl_FragColor = vec4((vec3(1.,.965,.82)*core + halo*glow)*intensity,1.);
      }`,
  });
  const points = new THREE.Points(geometry,material);
  points.renderOrder=-9;
  points.frustumCulled=false;
  points.visible=false;
  function resize(w,h,pixelRatio,density) {
    const size = THREE.MathUtils.clamp(h/930,.72,1.32);
    material.uniforms.uScale.value = pixelRatio*size;
    geometry.setDrawRange(0,Math.round(density*Math.min(count,w*h/(17500*size*size))));
  }
  return {points,resize};
}
