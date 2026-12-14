import { HalfFloatType, ShaderMaterial, WebGLRenderTarget, Vector2 } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// Two small buffers instead of the desktop five-level bloom pyramid.
// Composite in linear HDR during tone mapping, without another screen pass.
export class MobileOutput extends OutputPass {
  constructor() {
    super();
    this.scale = 0;
    const options = { depthBuffer: false, type: HalfFloatType };
    this.highlights = new WebGLRenderTarget(1, 1, options);
    this.glow = new WebGLRenderTarget(1, 1, options);
    this.filter = new FullScreenQuad(new ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: {
        source: { value: null }, radius: { value: new Vector2() }, extract: { value: false },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`,
      fragmentShader: `
        uniform sampler2D source;
        uniform vec2 radius;
        uniform bool extract;
        varying vec2 vUv;
        vec3 tap(vec2 d) {
          vec3 rgb = min(texture2D(source, vUv + d * radius).rgb, vec3(3.));
          return extract ? rgb * smoothstep(.72, 1.25, dot(rgb, vec3(.3,.59,.11))) : rgb;
        }
        void main() {
          vec3 sum = tap(vec2(-1,-1)) + tap(vec2(1,-1)) + tap(vec2(-1,1)) + tap(vec2(1,1));
          if (!extract) sum += tap(vec2(0.)) * 2. + tap(vec2(-1.8,0)) + tap(vec2(1.8,0))
            + tap(vec2(0,-1.8)) + tap(vec2(0,1.8));
          gl_FragColor = vec4(sum * (extract ? .25 : .10), 1.);
        }`,
    }));
    this.uniforms.mobileGlow = { value: this.glow.texture };
    this.uniforms.glowStrength = { value: 0 };
    this.material.fragmentShader = this.material.fragmentShader
      .replace('uniform sampler2D tDiffuse;', 'uniform sampler2D tDiffuse, mobileGlow; uniform float glowStrength;')
      .replace('// tone mapping', 'if (glowStrength > 0.) gl_FragColor.rgb += texture2D(mobileGlow, vUv).rgb * glowStrength;');
  }

  setSize(w, h) {
    const x = Math.max(1, Math.round(w * this.scale));
    const y = Math.max(1, Math.round(h * this.scale));
    this.highlights.setSize(x, y);
    this.glow.setSize(Math.ceil(x / 2), Math.ceil(y / 2));
    this.uniforms.glowStrength.value = this.scale ? .32 : 0;
  }

  render(renderer, write, read) {
    if (this.scale) {
      const u = this.filter.material.uniforms;
      u.source.value = read.texture;
      u.radius.value.set(.25 / this.highlights.width, .25 / this.highlights.height);
      u.extract.value = true;
      renderer.setRenderTarget(this.highlights);
      this.filter.render(renderer);
      u.source.value = this.highlights.texture;
      u.radius.value.multiplyScalar(6);
      u.extract.value = false;
      renderer.setRenderTarget(this.glow);
      this.filter.render(renderer);
    }
    super.render(renderer, write, read);
  }

  dispose() {
    this.highlights.dispose();
    this.glow.dispose();
    this.filter.material.dispose();
    this.filter.dispose();
    super.dispose();
  }
}
