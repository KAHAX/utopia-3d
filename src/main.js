import { createStyleSwitch } from './cel-style.js';
import { bindCurl, CurlMotion } from './curl-motion.js';
import { fitPowder, injectPowder, powderMask, crownRepair } from './winter-powder.js';
import {createInstrument} from './instrument.js';
import { AdaptiveQuality, initialLevel, pixelRatioFor, profiles as desktopProfiles, mobileProfiles } from './adaptive-quality.js';
import { setupMobileInput } from './mobile-input.js';
import { MobileHair } from './mobile-hair.js';
import { MobileOutput } from './mobile-output.js';
import { MobileDetail, shadeEcoHair, finishLinear } from './mobile-eco.js';
import { fitScarfWeave, injectWeave, plaidYarn, plaidPile } from './scarf-weave.js';
import { installLashes } from './eyelashes.js';
import { accessoryNoise, accessorySweep, hemNoise, hemEffect, longHairHem } from './outfit-effects.js';
import { fitFoxRunes } from './kitsune-runes.js';
import { moonlitScreen, createMoonLights } from './kitsune-night.js';
import { loadKitsune, installKitsune, kitsuneRobeDrop } from './kitsune.js';
import { installGufeng, useOutfitSweep } from './gufeng.js';
import { createSpringDrift, springWave } from './gufeng-spring.js';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const canvas = document.getElementById('scene');
const hud = document.getElementById('hud');
const toggleHudBtn = document.getElementById('toggleHud');
const hudInfo = document.getElementById('hudInfo');

const ctrlGaze = document.getElementById('ctrlGaze');
const ctrlHead = document.getElementById('ctrlHead');
const ctrlHairPhys = document.getElementById('ctrlHairPhys');
const ctrlTipFade = document.getElementById('ctrlTipFade');
const ctrlAtmos = document.getElementById('ctrlAtmos');
const ctrlRetro = document.getElementById('ctrlRetro');
const ctrlZoom = document.getElementById('ctrlZoom');
const ctrlRadius = document.getElementById('ctrlRadius');
const ctrlCamY = document.getElementById('ctrlCamY');
const ctrlDebugMask = document.getElementById('ctrlDebugMask');

const valGaze = document.getElementById('valGaze');
const valHead = document.getElementById('valHead');
const valHairPhys = document.getElementById('valHairPhys');
const valTipFade = document.getElementById('valTipFade');
const valAtmos = document.getElementById('valAtmos');
const valRetro = document.getElementById('valRetro');
const valZoom = document.getElementById('valZoom');
const valRadius = document.getElementById('valRadius');
const valCamY = document.getElementById('valCamY');
const valOutfit = document.getElementById('valOutfit');
const outfitBtns = Array.from(document.querySelectorAll('.outfit-btn'));
const drawGaze = createInstrument(document.getElementById('gazeMark'));
const notice = document.getElementById('notice');
const switchUi = document.querySelector('.editorial-ui');
const mobile = matchMedia('(pointer: coarse)').matches ||
  (navigator.maxTouchPoints > 0 && matchMedia('(hover: none)').matches);
document.body.classList.toggle('mobile', mobile);
const modelDir = mobile ? '/model/mobile/' : '/model/';
const profiles = mobile ? mobileProfiles : desktopProfiles;
const mobileDetail = mobile ? new MobileDetail() : null;

// =============================================================================
// 1. WebGL2 renderer, adaptive buffers and ACES filmic tone mapping
// =============================================================================
const renderer = new THREE.WebGLRenderer({
  canvas,
  // The screen pass is a fullscreen quad. MSAA here cannot smooth the HDR scene.
  antialias: false,
  powerPreference: 'high-performance',
});
const quality = new AdaptiveQuality(mobile ? 1 : initialLevel(navigator,
  innerWidth * innerHeight * Math.min(devicePixelRatio, 2) ** 2), profiles);
const particleRatio = { value: 1 };
const furDensity = { value: 1 };
const furLayers = mobile ? 4 : 16;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
// A shadow belongs to the pose, not to the selected surface shader.
renderer.shadowMap.autoUpdate = false;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(
  28,
  window.innerWidth / window.innerHeight,
  0.05,
  50
);
const baseCamZ = 2.38;
const baseCamY = mobile ? .11 : .02;
// Frame by viewport only. Theme transitions must preserve the user's view.
function framePortrait() {
  if (mobile) {
    // Fit by height so the hem reaches the lower edge even on tall phones.
    // A shared projection keeps the face fixed throughout outfit changes.
    camera.zoom = camera.aspect < 1 ? .59 : .61;
  } else {
    camera.zoom = Math.min(1, 1.045 * camera.aspect, 0.565 + 0.218 * camera.aspect);
  }
  camera.updateProjectionMatrix();
}
framePortrait();
camera.position.set(0, baseCamY, baseCamZ);
camera.lookAt(0, baseCamY, 0);

// =============================================================================
// 2. AAA 360° Photographic Studio HDRI Environment (PMREM)
//    Rich softbox dome + key/fill panels + dual vertical metallic rim strips
//    + subtle studio bounce floor -> makes ceramic, titanium, gold & cornea POP!
// =============================================================================
function createAAAStudioEnvMap() {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x0c0f16);

  const addPanel = (w, h, colorRGB, pos, lookTarget = [0, 0, 0]) => {
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(colorRGB[0], colorRGB[1], colorRGB[2]),
        side: THREE.DoubleSide,
      })
    );
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.lookAt(lookTarget[0], lookTarget[1], lookTarget[2]);
    envScene.add(mesh);
  };

  // Overhead warm-white softbox dome (illuminates crown silk sheen & top metallic bevels)
  addPanel(7.5, 7.5, [1.55, 1.52, 1.48], [0, 6.2, 0.5]);

  // Main key softbox (upper-right — produces crisp studio cornea catchlight!)
  addPanel(3.4, 2.8, [4.6, 4.45, 4.25], [4.2, 3.8, 4.0]);

  // Secondary cool studio fill reflector (upper-left — subtle cool eye fill & metallic contrast)
  addPanel(3.8, 4.2, [1.35, 1.65, 2.25], [-5.2, 2.2, 3.2]);

  // Dual vertical back-rim light strips (gives AAA UE5 edge gleam on titanium collar & hair clips!)
  addPanel(1.4, 7.0, [2.6, 3.0, 3.8], [4.5, 1.2, -3.8]);
  addPanel(1.4, 7.0, [2.4, 2.8, 3.6], [-4.5, 1.2, -3.8]);

  // Subtle warm studio floor bounce (prevents downward-facing metal & chin from reflecting black)
  addPanel(12.0, 12.0, [0.36, 0.34, 0.36], [0, -4.5, 0]);

  const envRT = pmrem.fromScene(envScene, 0.03);
  pmrem.dispose();
  return envRT.texture;
}

const studioEnvMap = createAAAStudioEnvMap();
scene.environment = studioEnvMap;

// =============================================================================
// 3. AAA Cinematic Golden-Hour Portrait Lighting + 2048x2048 Contact Shadows
// =============================================================================
const hemiLight = new THREE.HemisphereLight(0xfff4e8, 0x161d2e, 0.56);
scene.add(hemiLight);

// Warm afternoon sunbeam key light (upper-right diagonal — casts crisp yet soft forehead bang shadows!)
const keyLight = new THREE.DirectionalLight(0xffebd6, 2.08);
keyLight.position.set(1.65, 2.25, 2.55);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 7.5;
keyLight.shadow.camera.left = -1.05;
keyLight.shadow.camera.right = 1.05;
keyLight.shadow.camera.top = 0.85;
keyLight.shadow.camera.bottom = -1.25;
keyLight.shadow.bias = -0.00025;
keyLight.shadow.normalBias = 0.012;
keyLight.shadow.radius = 3.5;
scene.add(keyLight);

// Soft cool-pearl cinema fill light (keeps left-side hair airy & luminous while sculpting cheek depth)
const fillLight = new THREE.DirectionalLight(0xd4e2ff, 0.96);
fillLight.position.set(-2.4, 0.55, 1.95);
scene.add(fillLight);

// Warm-champagne hair & titanium back-rim light (makes outer white wisps & cyber edges gleam!)
const rimLight = new THREE.DirectionalLight(0xffe4c4, 1.45);
rimLight.position.set(0.65, 1.85, -2.35);
scene.add(rimLight);

// Soft pearlescent back-left kicker light for balanced left-side hair luminance
const kickerLight = new THREE.DirectionalLight(0xdce8ff, 1.08);
kickerLight.position.set(-1.6, 1.1, -2.1);
scene.add(kickerLight);

// Subtle warm bounce under chin
const bounceLight = new THREE.PointLight(0xffe0cc, 0.38, 3.0);
bounceLight.position.set(0.0, -0.55, 0.95);
scene.add(bounceLight);

// =============================================================================
// 3B. Atmospheric Volumetric Sunbeam Shafts + Sunlit Floating Bokeh Dust Motes
// =============================================================================
const atmosUniforms = {
  uTime: { value: 0 },
  uIntensity: { value: ctrlAtmos ? parseFloat(ctrlAtmos.value) : 1.0 },
  uChristmasBg: { value: 0 },
  uArmorReveal: { value: 1 },
};

// Moody radial studio backdrop plane + Geometric Expanding Circle Transition into Cozy Christmas Night!
const backdropMat = new THREE.ShaderMaterial({
  depthWrite: false,
  uniforms: {
    uTime: atmosUniforms.uTime,
    uIntensity: atmosUniforms.uIntensity,
    uChristmasBg: atmosUniforms.uChristmasBg,
    uGufengBg: { value: 0 },
    uAspect: { value: camera.aspect },
    uWaveSides: { value: new THREE.Vector3(1,1,1) },
    uPeony: { value: null },
    uKitsuneBg: { value: 0 },
  },
  vertexShader: `
    varying vec2 vScreen;
    varying vec2 vArtwork;
    varying vec3 vBackdrop;
    void main() {
      // Draw to the entire viewport. Intersect its rays with the old studio
      // plane to retain parallax and the original scale of the lights.
      gl_Position = vec4(position.xy, 1., 1.);
      vScreen = uv;
      vec3 ray = vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.);
      vec3 center = modelViewMatrix[3].xyz;
      vec3 n = modelViewMatrix[2].xyz;
      float denom = dot(ray,n);
      vec3 local = ray*dot(center,n) - center*denom;
      vBackdrop = vec3(dot(local,modelViewMatrix[0].xyz)/5.5,
                       dot(local,modelViewMatrix[1].xyz)/4.2,denom);
      float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
      vArtwork = vec2(vScreen.x * min(1.0, aspect / 1.45), (vScreen.y - 0.45) * min(1.0, 2.0 / aspect) + 0.45);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform float uIntensity;
    uniform float uChristmasBg;
    uniform float uGufengBg;
    ${springWave}
    uniform sampler2D uPeony;
    varying vec2 vScreen;
    varying vec2 vArtwork;
    varying vec3 vBackdrop;
    ${moonlitScreen}

    float waveLight(float dist, float reveal) {
      float x = dist * .5 * length(vec2(uAspect,1.));
      float gain = smoothstep(.06,.28,min(reveal,1.-reveal));
      return gain * (.21*exp(-x*x*5100.) + .092*exp(-x*x*210.));
    }

    // Realistic Cinema-Lens Out-of-Focus Bokeh Disc (soft glowing core + delicate bright aperture rim!)
    float lensBokeh(vec2 uv, vec2 center, float radius) {
      float d = length((uv - center) * vec2(1.31, 1.0)) / max(radius, 0.001);
      if (d > 1.35) return 0.0;
      float disc = smoothstep(1.08, 0.72, d);
      float rim  = exp(-pow((d - 0.82) / 0.16, 2.0)) * 0.55;
      float halo = exp(-d * d * 2.4) * 0.35;
      return disc * 0.65 + rim + halo;
    }

    void main() {
      vec2 vUv = .5 + vBackdrop.xy/vBackdrop.z;
      vec2 p = vUv - vec2(0.5, 0.52);
      float d = length(p * vec2(1.15, 1.0));
      // 1. Default Cinema Ink-Slate Studio Backdrop
      vec3 darkCol = vec3(0.022, 0.026, 0.038);
      vec3 midHalo = vec3(0.115, 0.122, 0.155);
      vec3 baseCol = mix(midHalo, darkCol, smoothstep(0.04, 0.72, d));

      float headMist = exp(-length((vUv - vec2(0.50, 0.54)) * vec2(1.4, 1.1)) * 3.2);
      baseCol += vec3(0.085, 0.080, 0.095) * headMist * (0.65 + 0.35 * uIntensity);

      float diag = dot(vUv - vec2(0.88, 0.95), normalize(vec2(-0.62, -0.78)));
      float perp = abs(dot(vUv - vec2(0.75, 0.82), normalize(vec2(0.78, -0.62))));
      float ray1 = exp(-perp * perp * 16.0) * smoothstep(-0.1, 0.35, diag) * smoothstep(1.35, 0.25, diag);
      float shimmer = 0.86 + 0.14 * sin(perp * 18.0 - uTime * 0.45) * cos(diag * 7.0 + uTime * 0.25);
      baseCol += vec3(0.22, 0.165, 0.115) * ray1 * shimmer * 0.55 * uIntensity;

      // 2. Clean, Luminous Christmas Poster Crimson Backdrop (bright pure crimson center -> deep rich dark-ruby vignette!)
      vec3 xmasDeep = vec3(0.026, 0.001, 0.002); // deep rich dark-crimson outer vignette
      vec3 xmasMid  = vec3(0.470, 0.008, 0.010); // vibrant pure festive crimson center glow
      vec3 xmasCol  = mix(xmasMid, xmasDeep, smoothstep(0.04, 0.72, d));

      // Clean luminous crimson-rose center lift behind the character (keeps background pure red, not orange/brown!)
      float centerLift = exp(-length((vUv - vec2(0.50, 0.52)) * vec2(1.15, 1.0)) * 2.1);
      xmasCol += vec3(0.20, 0.014, 0.012) * centerLift * (0.78 + 0.22 * uIntensity);

      // Subtle warm golden top-edge glow (like warm hanging holiday stars overhead)
      float topStarGlow = exp(-pow((vUv.y - 0.96) / 0.24, 2.0)) * smoothstep(0.65, 0.05, abs(vUv.x - 0.5));
      xmasCol += vec3(0.24, 0.14, 0.035) * topStarGlow * 0.55;

      // Crisp, sparkling white & soft-gold glowing fairy dots (clean poster look just like the reference!)
      if (uChristmasBg > 0.001) {
        vec3 crispWhiteDot = vec3(1.15, 1.08, 1.02);
        vec3 warmGoldDot   = vec3(1.15, 0.92, 0.48);

        vec3 dotSum = vec3(0.0);
        // Clean crisp glowing fairy dots scattered organically around the character
        dotSum += crispWhiteDot * lensBokeh(vUv, vec2(0.18, 0.78 + sin(uTime * 0.5) * 0.006), 0.016) * (0.65 + 0.35 * sin(uTime * 1.8 + 0.3)) * 0.95;
        dotSum += warmGoldDot   * lensBokeh(vUv, vec2(0.83, 0.74 + cos(uTime * 0.45) * 0.006), 0.018) * (0.65 + 0.35 * sin(uTime * 1.5 + 1.9)) * 0.90;
        dotSum += crispWhiteDot * lensBokeh(vUv, vec2(0.13, 0.46 + sin(uTime * 0.6 + 1.1) * 0.005), 0.015) * (0.60 + 0.40 * sin(uTime * 2.1 + 3.2)) * 0.90;
        dotSum += crispWhiteDot * lensBokeh(vUv, vec2(0.86, 0.42 + cos(uTime * 0.55 + 2.0) * 0.005), 0.017) * (0.65 + 0.35 * sin(uTime * 1.7 + 4.5)) * 0.95;
        dotSum += warmGoldDot   * lensBokeh(vUv, vec2(0.24, 0.26), 0.014) * (0.60 + 0.40 * sin(uTime * 2.3 + 0.8)) * 0.85;
        dotSum += crispWhiteDot * lensBokeh(vUv, vec2(0.76, 0.28), 0.020) * (0.65 + 0.35 * sin(uTime * 1.6 + 2.4)) * 0.95;
        dotSum += crispWhiteDot * lensBokeh(vUv, vec2(0.28, 0.87), 0.011) * (0.55 + 0.45 * sin(uTime * 2.6 + 1.5)) * 0.85;
        dotSum += warmGoldDot   * lensBokeh(vUv, vec2(0.72, 0.86), 0.013) * (0.55 + 0.45 * sin(uTime * 2.2 + 3.8)) * 0.85;
        dotSum += crispWhiteDot * lensBokeh(vUv, vec2(0.19, 0.62), 0.010) * (0.50 + 0.50 * sin(uTime * 2.9 + 4.9)) * 0.78;
        dotSum += warmGoldDot   * lensBokeh(vUv, vec2(0.81, 0.58), 0.011) * (0.50 + 0.50 * sin(uTime * 2.4 + 0.6)) * 0.80;
        // Soft distant blurred rosy-white background orbs for subtle depth
        dotSum += crispWhiteDot * lensBokeh(vUv, vec2(0.11, 0.66), 0.032) * (0.55 + 0.45 * sin(uTime * 1.2 + 2.2)) * 0.26;
        dotSum += warmGoldDot   * lensBokeh(vUv, vec2(0.89, 0.64), 0.034) * (0.55 + 0.45 * sin(uTime * 1.3 + 4.1)) * 0.28;

        xmasCol += dotSum * (0.75 + 0.25 * uIntensity);
      }

      // 3. Perfect Aspect-Corrected Geometric Circle Expanding Rapidly from Behind the Character!
      vec2 circP = (vUv - vec2(0.50, 0.50)) * vec2(5.5 / 4.2, 1.0);
      float circDist = length(circP);
      // Overscan the last part of the winter reveal even on ultrawide screens.
      float circRadius = uChristmasBg * 1.12 + smoothstep(.83,1.,uChristmasBg)*max(0.,circDist-.99);
      float insideCircle = 1.0 - smoothstep(circRadius - 0.010, circRadius + 0.008, circDist);

      if (uKitsuneBg > 0. || uGufengBg > 0.) {
        // Finish each scene against its own ground before compositing. Never
        // tint the spring silk with the departing moon, even on the last frame.
        vec3 night = vec3(0.);
        if (uKitsuneBg > 0.) night = moonlitSilk(vScreen);
        vec3 spring = vec3(0.);
        if (uGufengBg > 0.) {
          vec3 silk = texture2D(uPeony, vArtwork).rgb;
          // Keep the studio halo behind the face and subdue highlights under the captions.
          float edge = smoothstep(0.13, 0.39, abs(vScreen.x - 0.5));
          float flower = smoothstep(0.14, 0.32, vScreen.y) * (1.0 - smoothstep(0.48, 0.65, vScreen.y));
          float left = 1.0 - smoothstep(0.20, 0.34, vScreen.x);
          float right = smoothstep(0.62, 0.86, vScreen.x);
          float rail = smoothstep(0.22, 0.34, vScreen.y) * (1.0 - smoothstep(0.59, 0.72, vScreen.y));
          float captions = left * (1.0 - flower) + right * rail;
          float opacity = 0.14 + left * mix(0.26, 0.74, flower) + right * 0.68;
          vec3 painted = mix(baseCol, silk * (0.83 - 0.20 * edge), opacity);
          const float artworkStrength = 0.38;
          spring = mix(baseCol, painted * (1.0 - 0.41 * captions), artworkStrength);
        }

        float winterD = waveDistance(vScreen, uChristmasBg, uWaveSides.x);
        float moonD = waveDistance(vScreen, uKitsuneBg, uWaveSides.y);
        float silkD = waveDistance(vScreen, uGufengBg, uWaveSides.z);
        vec3 cover = vec3(waveCover(winterD, uChristmasBg),
                          waveCover(moonD, uKitsuneBg),
                          waveCover(silkD, uGufengBg));
        float sum = dot(cover, vec3(1.));
        // An interrupted switch can briefly have more than two layers.
        vec3 col = (xmasCol*cover.x + night*cover.y + spring*cover.z) / max(1., sum);
        col += baseCol * max(0., 1.-sum);

        // Opposite sides describe the same front. Draw a single pearl edge
        // with a wide halo, keeping peak brightness constant in either direction.
        float moonEdge = waveLight(moonD, uKitsuneBg);
        float silkEdge = waveLight(silkD, uGufengBg);
        vec3 tint = mix(vec3(.73,.85,1.),vec3(1.,.91,.75),silkEdge/max(.0001,moonEdge+silkEdge));
        gl_FragColor = vec4(col + tint * max(moonEdge,silkEdge), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        return;
      }
      vec3 col = mix(baseCol, xmasCol, insideCircle);

      // Sleek luminous double geometric ring wave on the expanding/contracting boundary!
      float ringActive = smoothstep(0.005, 0.06, uChristmasBg) * (1.0 - smoothstep(0.92, 1.0, uChristmasBg));
      float mainRing = exp(-pow((circDist - circRadius) / 0.011, 2.0));
      float echoRing = exp(-pow((circDist - (circRadius - 0.032)) / 0.005, 2.0)) * 0.55;
      col += vec3(1.15, 0.86, 0.48) * (mainRing + echoRing) * ringActive * 0.72;

      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
});
const backdropMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), backdropMat);
backdropMesh.frustumCulled = false;
backdropMesh.position.set(0, 0.08, -1.65);
backdropMesh.renderOrder = -10;
const studioBackground = new THREE.Group();
studioBackground.add(backdropMesh);
scene.add(studioBackground);

// Diagonal Volumetric Sunbeam Light Shafts (soft additive god-rays streaming across the air!)
const studioAtmosphere = { value: atmosUniforms.uIntensity.value };
function createVolumetricSunbeams() {
  const group = new THREE.Group();
  const beamConfigs = [
    { pos: [0.38, 0.46, -0.55], rotZ: -0.62, w: 1.55, h: 2.8, phase: 0.0, alpha: 0.095 },
    { pos: [0.16, 0.38, 0.22],  rotZ: -0.58, w: 1.10, h: 2.5, phase: 2.1, alpha: 0.052 },
    { pos: [0.62, 0.54, -0.18], rotZ: -0.66, w: 0.95, h: 2.6, phase: 4.3, alpha: 0.068 },
  ];

  for (const cfg of beamConfigs) {
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uTime: atmosUniforms.uTime,
        uIntensity: studioAtmosphere,
        uPhase: { value: cfg.phase },
        uAlpha: { value: cfg.alpha },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uIntensity;
        uniform float uPhase;
        uniform float uAlpha;
        varying vec2 vUv;
        void main() {
          // Soft horizontal beam envelope + fine ray striations
          float edgeX = sin(vUv.x * 3.14159265);
          edgeX = pow(max(0.0001, edgeX), 2.2);
          float fadeY = smoothstep(0.0, 0.35, vUv.y) * smoothstep(1.0, 0.22, vUv.y);
          float striation = 0.65 + 0.35 * sin(vUv.x * 22.0 + uPhase + uTime * 0.22)
                                 * cos(vUv.x * 11.0 - uTime * 0.15 + uPhase);
          float strength = edgeX * fadeY * striation * uAlpha * uIntensity;
          vec3 sunCol = mix(vec3(1.0, 0.86, 0.68), vec3(0.95, 0.92, 1.0), 1.0 - vUv.y);
          gl_FragColor = vec4(sunCol * strength, strength);
        }
      `,
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w, cfg.h), mat);
    plane.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2]);
    plane.rotation.z = cfg.rotZ;
    plane.renderOrder = 6;
    group.add(plane);
  }
  return group;
}
const sunbeams = createVolumetricSunbeams();
studioBackground.add(sunbeams);

// Sunlit Floating Bokeh Dust Motes (260 3D particles drifting through the sunbeam!)
function createSunlitDustMotes() {
  const count = 260;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 4); // x: size, y: speed, z: phase, w: warmth

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (Math.random() - 0.5) * 2.2;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 1.65 + 0.08;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 1.65;

    seeds[i * 4 + 0] = 0.55 + Math.pow(Math.random(), 2.2) * 2.6; // mostly tiny specks, some soft bokeh orbs
    seeds[i * 4 + 1] = 0.35 + Math.random() * 0.85;
    seeds[i * 4 + 2] = Math.random() * Math.PI * 2;
    seeds[i * 4 + 3] = Math.random();
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: atmosUniforms.uTime,
      uIntensity: studioAtmosphere,
      uPixelRatio: particleRatio,
    },
    vertexShader: `
      attribute vec4 aSeed;
      uniform float uTime;
      uniform float uPixelRatio;
      varying float vSunLit;
      varying float vWarmth;
      varying float vTwinkle;
      varying float vSoftness;

      void main() {
        vec3 p = position;
        float t = uTime * aSeed.y * 0.28 + aSeed.z;
        // Organic slow thermal drift in 3D space
        p.x += sin(t * 1.15 + p.y * 2.4) * 0.085;
        p.y += mod(uTime * 0.018 * aSeed.y + aSeed.z, 1.65) - 0.825;
        p.y = clamp(p.y, -0.82, 0.95);
        p.z += cos(t * 0.85 + p.x * 2.0) * 0.075;

        // Brighten dust motes dramatically when they drift inside the upper-right diagonal sunbeam!
        float beamDist = abs(dot(p.xy - vec2(0.28, 0.28), normalize(vec2(0.76, -0.65))));
        vSunLit = mix(0.22, 1.35, exp(-beamDist * beamDist * 3.8));
        vWarmth = aSeed.w;
        vTwinkle = 0.62 + 0.38 * sin(uTime * (1.2 + aSeed.y * 1.4) + aSeed.z * 5.0);

        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
        float depth = max(0.35, -mvPosition.z);
        // Out-of-focus foreground motes become softer dreamy bokeh orbs
        vSoftness = smoothstep(0.6, 1.5, abs(depth - 1.65));
        gl_PointSize = clamp((aSeed.x * 13.5 * uPixelRatio) / depth, 1.5, 28.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform float uIntensity;
      varying float vSunLit;
      varying float vWarmth;
      varying float vTwinkle;
      varying float vSoftness;

      void main() {
        vec2 c = gl_PointCoord - vec2(0.5);
        float r = length(c) * 2.0;
        if (r > 1.0) discard;

        // Soft luminous bokeh disc (bright warm core + silky falloff)
        float disc = pow(max(0.0001, 1.0 - r * r), mix(1.9, 1.35, vSoftness));
        float core = exp(-r * r * 6.5) * 0.65;
        vec3 col = mix(vec3(0.92, 0.95, 1.0), vec3(1.0, 0.86, 0.62), vWarmth * 0.75 + 0.25);
        float alpha = (disc * 0.55 + core) * vSunLit * vTwinkle * 0.52 * uIntensity;
        gl_FragColor = vec4(col * alpha, alpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 7;
  return points;
}
const dust = createSunlitDustMotes();
studioBackground.add(dust);
const springDrift = createSpringDrift(atmosUniforms, backdropMat.uniforms);
scene.add(springDrift.points);
const moonLights = createMoonLights(atmosUniforms, backdropMat.uniforms);
scene.add(moonLights.points);

// Cancel camera parallax for the studio layers alone. Zoom and height remain adjustable.
function lockStudioBackground(weight) {
  const { position, quaternion } = studioBackground;
  quaternion.identity();
  position.set(0, 0, 0);
  if (!weight) return;

  // At full strength the layers are seen from the centered camera, regardless of the pointer.
  position.set(0, state.baseCamY + state.camYOffset, camera.position.z)
    .applyQuaternion(camera.quaternion).negate().add(camera.position).multiplyScalar(weight);
  quaternion.slerp(camera.quaternion, weight);
}

// Heavy Cinematic 3D Christmas Snowstorm (1,800 large & fine multi-depth snowflakes coexisting with sunlit dust motes!)
function createChristmasSnowfall() {
  const count = 1800;
  const positions = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const speeds = new Float32Array(count);
  const phases = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (Math.random() - 0.5) * 4.8;
    positions[i * 3 + 1] = (Math.random() - 0.5) * 3.2 + 0.1;
    positions[i * 3 + 2] = (Math.random() - 0.5) * 2.8 - 0.10;
    // Bold, lush winter snowfall: larger fluffy snowflakes + dense fine background snow
    sizes[i] = 8.0 + Math.pow(Math.random(), 1.55) * 28.0;
    speeds[i] = 0.42 + Math.random() * 0.56;
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: atmosUniforms.uTime,
      uChristmasBg: atmosUniforms.uChristmasBg,
      uPixelRatio: particleRatio,
    },
    vertexShader: `
      uniform float uTime;
      uniform float uPixelRatio;
      attribute float aSize;
      attribute float aSpeed;
      attribute float aPhase;
      varying float vAlpha;
      varying float vRot;
      varying float vDepth;

      void main() {
        vec3 p = position;
        // Brisk heavy snowfall wrapping seamlessly across the full viewport
        float fallSpan = 3.2;
        float xSpan = 4.8;
        p.y = mod(p.y - uTime * aSpeed + 1.5, fallSpan) - 1.5;
        // Diagonal winter wind drift + organic fluttering turbulence
        p.x = mod(p.x - uTime * (0.14 + aSpeed * 0.22) + sin(uTime * (0.85 + aSpeed) + aPhase) * 0.18 + 2.4, xSpan) - 2.4;
        p.z += cos(uTime * 0.65 + aPhase * 1.3) * 0.10;

        // Soft fade at top & bottom boundaries so flakes never pop in/out
        float edgeFade = smoothstep(-1.50, -1.05, p.y) * smoothstep(1.70, 1.20, p.y);
        vAlpha = edgeFade * (0.65 + 0.35 * sin(uTime * 2.0 + aPhase));
        vRot = uTime * (0.9 + aSpeed * 1.2) + aPhase;
        vDepth = clamp((p.z + 1.5) / 2.8, 0.0, 1.0);

        vec4 mvPos = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = aSize * uPixelRatio * (1.9 / max(-mvPos.z, 0.45));
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uChristmasBg;
      varying float vAlpha;
      varying float vRot;
      varying float vDepth;

      void main() {
        if (uChristmasBg < 0.01) discard;
        vec2 c = gl_PointCoord - vec2(0.5);
        float r = length(c) * 2.0;
        if (r > 1.0) discard;

        // Crisp 6-point crystalline snowflake star + lush fluffy bokeh core
        float ang = atan(c.y, c.x) + vRot;
        float star = 0.58 + 0.42 * pow(max(0.0, cos(ang * 3.0)), 2.0);
        float crystal = smoothstep(star, 0.0, r);
        float softOrb = pow(max(0.0001, 1.0 - r * r), 1.65);
        float shape = mix(softOrb, crystal * 0.72 + softOrb * 0.52, vDepth * 0.65);

        vec3 snowCol = mix(vec3(0.90, 0.94, 1.0), vec3(1.0, 0.99, 0.97), vDepth);
        float alpha = shape * vAlpha * smoothstep(0.06, 0.68, uChristmasBg) * 0.84;
        if (alpha < 0.005) discard;
        gl_FragColor = vec4(snowCol * alpha, alpha);
      }
    `,
  });

  const snow = new THREE.Points(geo, mat);
  snow.frustumCulled = false;
  snow.renderOrder = 8;
  scene.add(snow);
  return snow;
}
const snow = createChristmasSnowfall();

// =============================================================================
// 4. AAA Post-Processing Pipeline:
//    RenderPass -> UnrealBloomPass -> OutputPass -> CinemaCRT Editorial Pass
//    (Micro Retro-TV Dot-Wave + Subtle Chromatic Edge + 35mm Film Grain + Split Tone!)
// =============================================================================
// The composer stays at ratio 1 and receives exact physical pixel dimensions.
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));

class PortraitBloom extends UnrealBloomPass {
  setSize(width, height) {
    const scale = profiles[quality.level].bloom;
    super.setSize(Math.max(32, width * scale), Math.max(32, height * scale));
  }
}
if (!mobile) composer.addPass(new PortraitBloom(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.27, // soft 85mm Pro-Mist optical halation bleeding from backlit hair silhouette into background!
  0.68, // wider dreamy halation radius
  0.94  // lets backlit white hair edges gently halo into the dark studio backdrop!
));
const outputPass = mobile ? new MobileOutput() : new OutputPass();
composer.addPass(outputPass);

const CinemaCRTShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uRetro: { value: ctrlRetro ? parseFloat(ctrlRetro.value) : 0.60 },
    uMoonlight: backdropMat.uniforms.uKitsuneBg,
    uAtmos: { value: ctrlAtmos ? parseFloat(ctrlAtmos.value) : 1.0 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uResolution;
    uniform float uRetro;
    uniform float uAtmos;
    uniform float uMoonlight;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec2 centered = vUv - 0.5;
      float r2 = dot(centered, centered);

      // 1. Subtle anamorphic lens chromatic aberration ONLY toward corners (center face stays razor sharp!)
      float ca = 0.0014 * r2 * (0.5 + 0.5 * uRetro);
      vec2 dir = centered * ca;
      float r = texture2D(tDiffuse, clamp(vUv + dir, 0.001, 0.999)).r;
      float g = texture2D(tDiffuse, vUv).g;
      float b = texture2D(tDiffuse, clamp(vUv - dir, 0.001, 0.999)).b;
      vec3 col = vec3(r, g, b);

      // 2. Refined Retro-TV / dverso-style Micro Dot-Matrix + Slow Traveling Signal Wave
      if (uRetro > 0.005) {
        vec2 px = vUv * uResolution;
        // Fine tactile phosphor dot grid (3.5px pitch — classy & subtle!)
        float dotX = 0.5 + 0.5 * cos(px.x * 1.795);
        float dotY = 0.5 + 0.5 * cos(px.y * 1.795);
        float dotMask = mix(1.0, 0.92 + 0.08 * (dotX * dotY), uRetro * 0.85);

        // Delicate CRT horizontal scanline micro-ripple
        float scan = 0.5 + 0.5 * sin(px.y * 1.57 + uTime * 2.2);
        float scanMask = mix(1.0, 0.955 + 0.045 * scan, uRetro * 0.75);

        // Slow traveling vintage-TV luminance wave band sweeping softly down the frame
        float wavePos = fract(vUv.y - uTime * 0.14);
        float waveBand = exp(-pow((wavePos - 0.5) * 10.5, 2.0));
        float waveDot = (0.5 + 0.5 * sin(px.x * 1.6)) * (0.5 + 0.5 * sin(px.y * 1.6));
        col *= dotMask * scanMask;
        col += vec3(0.032, 0.036, 0.045) * waveBand * (0.45 + 0.55 * waveDot) * uRetro;
      }

      // 3. Subtle 35mm organic film grain (gives photorealistic tactile texture to skin & dark backdrop!)
      float grain = (hash12(vUv * uResolution + fract(uTime * 13.7) * 100.0) - 0.5) * (0.022 + 0.016 * uRetro);
      col += vec3(grain);

      // 4. Editorial Split-Tone Color Grading (warm champagne highlights + deep cool-slate shadows)
      float luma = dot(col, vec3(0.299, 0.587, 0.114));
      vec3 shadowTint = vec3(0.95, 0.98, 1.04);
      vec3 highTint = vec3(1.03, 1.005, 0.975);
      col *= mix(shadowTint, highTint, smoothstep(0.12, 0.82, luma));

      // Gentle sunlit corner haze from upper-right
      float sunCorner = exp(-length(vUv - vec2(0.94, 0.96)) * 2.6);
      col += vec3(0.11, 0.075, 0.042) * sunCorner * 0.55 * uAtmos * (1.0-uMoonlight);

      // Soft photographic lens vignette
      float vig = 1.0 - smoothstep(0.24, 0.92, r2 * 1.38);
      col *= mix(0.68, 1.0, vig);

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }
  `,
};

const cinemaCRTPass = new ShaderPass(CinemaCRTShader);
composer.addPass(cinemaCRTPass);

// =============================================================================
// State & Rig References
// =============================================================================
const state = {
  mouseX: 0,
  mouseY: 0,
  targetX: 0,
  targetY: 0,
  headRotX: 0,
  headRotY: 0,
  gazeStrength: parseFloat(ctrlGaze.value),
  headFollow: parseFloat(ctrlHead.value),
  hairPhysics: parseFloat(ctrlHairPhys.value),
  gufengStrength: {},
  zoom: parseFloat(ctrlZoom.value),
  corneaScale: parseFloat(ctrlRadius.value),
  camYOffset: parseFloat(ctrlCamY.value),
  baseCamY,
};

const rig = {
  root: null,
  neckBone: null,
  neckRestQ: new THREE.Quaternion(),
  headBone: null,
  headRestQ: new THREE.Quaternion(),
  eyeL: null,
  eyeLRestQ: new THREE.Quaternion(),
  eyeR: null,
  eyeRRestQ: new THREE.Quaternion(),
  headMesh: null,
  blinkLIdx: -1,
  blinkRIdx: -1,
  corneaMats: [],
  corneaMeshes: [],
  hairSpringNodes: [],
  mobileHair: mobile ? new MobileHair() : null,
  cyberWingSides: [],
};

// Reusable scratch math objects
const _vHeadW = new THREE.Vector3();
const _vRestTipW = new THREE.Vector3();
const _vVel = new THREE.Vector3();
const _vNext = new THREE.Vector3();
const _vDirRest = new THREE.Vector3();
const _vDirNow = new THREE.Vector3();
const _vColliderW = new THREE.Vector3();
const _vPush = new THREE.Vector3();
const _qParentW = new THREE.Quaternion();
const _qParentInv = new THREE.Quaternion();
const _qDeltaW = new THREE.Quaternion();
const _qRestW = new THREE.Quaternion();
const _qTargetW = new THREE.Quaternion();
const _qLocal = new THREE.Quaternion();
const _qEuler = new THREE.Quaternion();
const _euler = new THREE.Euler();

// =============================================================================
// 5. AAA Custom Material Builders
// =============================================================================

// 5A. Porcelain Skin Shader with Seamless Lower-Neck Skin Heal + AAA Pre-Integrated SSS
function createAAASkinArmorMaterial(oldMat, hasColorAttr, colorItemSize) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    map: oldMat?.map || null,
    normalMap: oldMat?.normalMap || null,
    roughness: 0.42,
    metalness: 0.0,
    clearcoat: 0.10,
    clearcoatRoughness: 0.36,
    sheen: 0.28,
    sheenColor: new THREE.Color(0xffded4),
    sheenRoughness: 0.65,
    envMap: studioEnvMap,
    envMapIntensity: 0.78,
  });

  if (hasColorAttr) {
    mat.defines = mat.defines || {};
    if (colorItemSize === 4) mat.defines.USE_COLOR_ALPHA = '';
    else mat.defines.USE_COLOR = '';
  }

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFoxCollar = outfitState.fox.uniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFoxCollar;
        varying vec3 vRestSurface;
        varying vec3 vHeadMask;
        varying vec3 vHeadViewN;
        varying vec3 vHeadLocalPos;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
          vHeadMask = color.rgb;
        #else
          vHeadMask = vec3(0.0, 0.75, 1.0);
        #endif
        // The open collar sits below the crop of the original head mesh.
        float collar = uFoxCollar*smoothstep(.216,.248,-position.y);
        transformed.y -= ${(0.127 + kitsuneRobeDrop).toFixed(4)}*collar;
        transformed.z -= .012*collar;
        vHeadLocalPos = position;
        vRestSurface = normal;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vHeadViewN = normalize(normalMatrix * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFoxCollar;
        varying vec3 vRestSurface;
        varying vec3 vHeadMask;
        varying vec3 vHeadViewN;
        varying vec3 vHeadLocalPos;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Seamless lower-neck skin heal (vHeadMask.r blends exposed collar-seam band to exact upper-neck skin RGB!)
        float neckHeal = smoothstep(0.05, 0.92, clamp(vHeadMask.r, 0.0, 1.0));
        vec3 cleanNeckSkin = vec3(0.7280, 0.5737, 0.5355);
        diffuseColor.rgb = mix(diffuseColor.rgb, cleanNeckSkin, neckHeal);
        diffuseColor.rgb *= 1. - .38*uFoxCollar*smoothstep(.213,.248,-vHeadLocalPos.y);
        // Lip color tint ONLY (tight hue + mouth mask; zero specular/roughness changes so surrounding skin stays matte!)
        float mouthZone = (1.0 - smoothstep(0.042, 0.068, abs(vHeadLocalPos.x))) *
                          smoothstep(-0.142, -0.118, vHeadLocalPos.y) *
                          (1.0 - smoothstep(-0.062, -0.036, vHeadLocalPos.y)) *
                          smoothstep(0.08, 0.12, vHeadLocalPos.z);
        float lipHue = smoothstep(0.115, 0.21, diffuseColor.r - diffuseColor.g) *
                       smoothstep(0.125, 0.23, diffuseColor.r - diffuseColor.b);
        float lipMask = mouthZone * lipHue * (1.0 - neckHeal);
        vec3 rosyLip = diffuseColor.rgb * vec3(0.84, 0.56, 0.59);
        diffuseColor.rgb = mix(diffuseColor.rgb, rosyLip, lipMask * 0.65);
        float headAO = mix(0.80, 1.0, clamp(vHeadMask.b, 0.0, 1.0));
        diffuseColor.rgb *= headAO;`
      )
      .replace(
        '#include <color_fragment>',
        `// Vertex color is used as vHeadMask (not multiplied onto skin albedo)`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Pre-Integrated AAA Subsurface Scattering (SSS) + Velvety Peach-Fuzz Rim on Organic Skin (NaN-safe!)
        vec3 N = vHeadViewN / max(length(vHeadViewN), 0.0001);
        vec3 V = vViewPosition / max(length(vViewPosition), 0.0001);
        vec3 Lkey = normalize(vec3(0.45, 0.58, 0.68));
        float NdotL = clamp(dot(N, Lkey), -1.0, 1.0);
        float wrapTerm = max(0.0, (NdotL + 0.45) / 1.45) - max(0.0, NdotL);
        float sssWeight = clamp(vHeadMask.g, 0.35, 1.0);
        vec3 sssColor = vec3(1.0, 0.44, 0.34) * wrapTerm * 0.28 * sssWeight;
        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float rim = pow(max(0.0001, 1.0 - ndv), 3.2);
        vec3 peachRim = vec3(1.0, 0.86, 0.82) * rim * 0.08 * sssWeight;
        gl_FragColor.rgb += sssColor + peachRim;
        // Contact darkening in the rest pose follows skinning and blink morphs.
        // Only inward-facing folds lose the exposed skin's sheen and rim light.
        vec3 p = vHeadLocalPos;
        vec3 restN = normalize(vRestSurface);
        float x = abs(p.x - 0.0022);
        float lipFold = (1.0 - smoothstep(0.071, 0.082, x)) *
                        (1.0 - smoothstep(0.0045, 0.0095, abs(p.y + 0.069))) *
                        smoothstep(0.17, 0.205, p.z) * smoothstep(0.34, 0.82, restN.y);
        float nostril = (1.0 - smoothstep(0.009, 0.016, abs(x - 0.020))) *
                        (1.0 - smoothstep(0.005, 0.012, abs(p.y + 0.0075))) *
                        smoothstep(0.225, 0.245, p.z) * (1.0 - smoothstep(0.268, 0.286, p.z));
        float lids = smoothstep(0.044, 0.062, x) * (1.0 - smoothstep(0.154, 0.18, x)) *
                     smoothstep(0.070, 0.082, p.y) * (1.0 - smoothstep(0.127, 0.145, p.y)) *
                     smoothstep(0.14, 0.17, p.z) * smoothstep(0.32, 0.84, abs(restN.y));
        float outerCorner = 1.0 - smoothstep(0.004, 0.012, length(vec3(x, p.yz) - vec3(0.162, 0.103, 0.162)));
        lids = max(lids, outerCorner * smoothstep(0.18, 0.60, abs(restN.x)));
        float contact = max(lipFold, max(nostril * 0.95, lids * 0.87));
        vec3 inShade = diffuseColor.rgb * vec3(0.59, 0.49, 0.47);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, min(gl_FragColor.rgb, inShade), contact);
        gl_FragColor.rgb = clamp(gl_FragColor.rgb, vec3(0.0), vec3(4.5));
        #include <dithering_fragment>`
      );
    if (mobileDetail?.eco) finishLinear(shader);
  };

  return mat;
}

// 5A2. AAA Cybernetic Clothes Shader with Holographic Energy Dissolve Fade at Lower Hem!
//      Eliminates the blunt flat bottom cut -> dissolves smoothly with a warm champagne-gold energy edge!
function createAAACyberArmorMaterial(oldMat) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    map: oldMat?.map || null,
    normalMap: oldMat?.normalMap || null,
    roughness: 0.22,
    metalness: 0.35,
    clearcoat: 0.90,
    clearcoatRoughness: 0.10,
    envMap: studioEnvMap,
    envMapIntensity: 1.75,
    transparent: true,
    forceSinglePass: mobile,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = atmosUniforms.uTime;
    shader.uniforms.uArmorReveal = atmosUniforms.uArmorReveal;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vArmorWorldPos;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vArmorWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uArmorReveal;
        varying vec3 vArmorWorldPos;
        ${hemNoise}`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float lumR = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        roughnessFactor = mix(0.25, 0.14, smoothstep(0.32, 0.72, lumR));`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        float lumM = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        metalnessFactor = mix(0.88, 0.15, smoothstep(0.30, 0.68, lumM));`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        float amberSig = smoothstep(0.42, 0.72, diffuseColor.r) *
                         smoothstep(0.09, 0.26, diffuseColor.r - diffuseColor.b) *
                         smoothstep(0.02, 0.18, diffuseColor.g - diffuseColor.b);
        totalEmissiveRadiance += vec3(3.2, 1.38, 0.22) * amberSig * 1.55;

        // Holographic Cyber-Dissolve Transition along lower torso hem (worldY: -0.58 -> -0.91)
        ${hemEffect}
        // Smooth holographic dissolve out when switching to Christmas Sweater (mode 2)!
        float aNorm = clamp((vArmorWorldPos.y + 0.92) / 0.78, 0.0, 1.0);
        float aSweep = uArmorReveal * 1.44 - 0.22;
        float aRev = smoothstep(aNorm - 0.16, aNorm + 0.16, aSweep + (dissolvePattern - 0.5) * 0.22);
        float aTrans = smoothstep(0.0, 0.06, uArmorReveal) * (1.0 - smoothstep(0.94, 1.0, uArmorReveal));
        float aEdge = smoothstep(0.02, 0.36, aRev) * (1.0 - smoothstep(0.36, 0.82, aRev));
        totalEmissiveRadiance += holoCol * aEdge * (0.90 + 0.40 * dissolvePattern) * aTrans * 1.45;
        diffuseColor.a *= armorAlpha * smoothstep(0.03, 0.52, aRev);
        if (diffuseColor.a < 0.015) discard;`
      );
  };

  return mat;
}

// 5A3. Refined AAA Cyber-Wing Material (Preserves User's Original Blender Wing Mesh!)
//      Luminous glossy pearl-white ceramic outer shell + deep matte obsidian-charcoal inner core
//      (softly obscures busy inner ribs so the clean white outer shell silhouette pops!)
function createAAACyberWingMaterial(oldMat) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    map: oldMat?.map || null,
    normalMap: oldMat?.normalMap || null,
    normalScale: new THREE.Vector2(0.06, 0.06),
    roughness: 0.22,
    metalness: 0.15,
    clearcoat: 1.0,
    clearcoatRoughness: 0.07,
    envMap: studioEnvMap,
    envMapIntensity: 1.65,
    transparent: true,
    forceSinglePass: mobile,
    side: THREE.DoubleSide,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = atmosUniforms.uTime;
    shader.uniforms.uArmorReveal = atmosUniforms.uArmorReveal;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWingWorldPos;
        varying vec3 vWingViewN;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vWingWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vWingViewN = normalize(normalMatrix * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uArmorReveal;
        varying vec3 vWingWorldPos;
        varying vec3 vWingViewN;
        float wingHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float wingSmoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(wingHash(i), wingHash(i + vec2(1.0, 0.0)), f.x),
            mix(wingHash(i + vec2(0.0, 1.0)), wingHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Separate bright outer ceramic shell from darker inner mechanical structure (linear luminance):
        float rawWingLum = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        float shellMask = smoothstep(0.17, 0.34, rawWingLum);
        // Crisp Engraved-Groove Detector on the white outer ceramic shell:
        // High-threshold crease + normal-map groove + color seam -> lights ONLY sharp panel lines, leaves smooth plates clean!
        vec3 wN = normalize(vWingViewN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 wV = normalize(vViewPosition);
        float wNdv = clamp(dot(wN, wV), 0.0, 1.0);
        // Only trim the extreme grazing rim (0.04..0.14) so angled side wings stay fully visible!
        float notExtremeRim = smoothstep(0.04, 0.14, wNdv);

        // Sharp geometric panel-seam fold (threshold raised from 0.11 -> 0.22 so smooth curves stay 0!)
        float geoSeam = smoothstep(0.22, 0.50, length(dFdx(wN)) + length(dFdy(wN)));

        // Sharp normal-map engraved groove
        float normSeam = 0.0;
        #ifdef USE_NORMALMAP
          vec2 nXY = texture2D(normalMap, vNormalMapUv).xy - 0.5;
          normSeam = smoothstep(0.13, 0.28, length(nXY));
        #endif

        // Subtle color-map crease line inside white plates
        float colorSeam = 0.0;
        #ifdef USE_MAP
          vec2 seamEps = vec2(0.0018, 0.0018);
          float lL = dot(texture2D(map, vMapUv - vec2(seamEps.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
          float lR = dot(texture2D(map, vMapUv + vec2(seamEps.x, 0.0)).rgb, vec3(0.299, 0.587, 0.114));
          float lD = dot(texture2D(map, vMapUv - vec2(0.0, seamEps.y)).rgb, vec3(0.299, 0.587, 0.114));
          float lU = dot(texture2D(map, vMapUv + vec2(0.0, seamEps.y)).rgb, vec3(0.299, 0.587, 0.114));
          float nbMax = max(max(lL, lR), max(lD, lU));
          colorSeam = smoothstep(0.24, 0.36, nbMax) * smoothstep(0.025, 0.095, nbMax - rawWingLum);
        #endif

        float shellCrackGlow = shellMask * notExtremeRim * clamp(max(geoSeam * 0.85, normSeam * 0.90) + colorSeam * 0.80, 0.0, 1.0);
        // Preserve amber LEDs so they stay glowing even inside dark inner recesses
        float rawWingAmber = smoothstep(0.38, 0.68, diffuseColor.r) *
                             smoothstep(0.09, 0.25, diffuseColor.r - diffuseColor.b) *
                             smoothstep(0.02, 0.16, diffuseColor.g - diffuseColor.b);
        // Crisp, luminous pearl-white ceramic outer shell
        vec3 pearlShell = mix(diffuseColor.rgb * 1.22 + vec3(0.12, 0.125, 0.14), vec3(0.95, 0.96, 0.985), 0.45);
        // Soft, frosted smoky-grey inner structure (flattens texture contrast by 86% so inner ribs look softly blurred!)
        vec3 softGreyInner = mix(diffuseColor.rgb * 0.45, vec3(0.115, 0.128, 0.152), 0.86);
        diffuseColor.rgb = mix(softGreyInner, pearlShell, shellMask);`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        // Smooth brushed metallic roughness on inner core (0.30); glossy ceramic on outer shell (0.12)
        roughnessFactor = mix(0.30, 0.12, shellMask);`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        // Restored rich metallic sheen (0.88) on inner grey structure; low metalness (0.08) on pearl-white ceramic shell
        metalnessFactor = mix(0.88, 0.08, shellMask);`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        // Clearcoat gloss ONLY on the white outer shell; inner structure keeps full metallic specular reflection!
        #ifdef USE_CLEARCOAT
          material.clearcoat *= shellMask;
          material.clearcoatRoughness = mix(0.85, 0.07, shellMask);
        #endif`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(3.2, 1.42, 0.24) * rawWingAmber * 1.65;

        // Clearly visible yet refined flowing warm-gold energy pulse inside sharp outer-shell grooves!
        float flowWave = 0.5 + 0.5 * sin(vWingWorldPos.y * 10.0 - uTime * 2.4);
        float pulseBand = smoothstep(0.35, 1.0, flowWave);
        vec3 crackCol = mix(vec3(2.8, 1.25, 0.22), vec3(3.6, 2.35, 0.95), pulseBand * 0.55);
        totalEmissiveRadiance += crackCol * shellCrackGlow * (0.35 + 0.95 * pulseBand) * 1.10;

        // Matching smooth holographic dissolve fade along the bottom tips of the wings!
        float wn1 = wingSmoothNoise(vWingWorldPos.xz * 14.0 + vec2(0.0, uTime * 0.45));
        float wn2 = wingSmoothNoise(vWingWorldPos.xy * 26.0 - vec2(uTime * 0.25, uTime * 0.7));
        float wPattern = wn1 * 0.65 + wn2 * 0.35;
        float wScan = 0.5 + 0.5 * sin(vWingWorldPos.y * 120.0 - uTime * 4.0);
        float wHem = smoothstep(-0.95, -0.62, vWingWorldPos.y + (wPattern - 0.5) * 0.18);
        float wEdge = smoothstep(0.04, 0.34, wHem) * (1.0 - smoothstep(0.34, 0.74, wHem));
        vec3 wHoloCol = mix(vec3(1.85, 1.18, 0.46), vec3(0.88, 0.96, 1.38), wScan * 0.45);
        totalEmissiveRadiance += wHoloCol * wEdge * (0.65 + 0.35 * wPattern);
        float wAlpha = smoothstep(0.02, 0.56, wHem);
        // Smooth holographic dissolve out when switching to Christmas Sweater (mode 2)!
        float wNorm = clamp((vWingWorldPos.y + 0.95) / 0.85, 0.0, 1.0);
        float wSweep = uArmorReveal * 1.44 - 0.22;
        float wRev = smoothstep(wNorm - 0.16, wNorm + 0.16, wSweep + (wPattern - 0.5) * 0.22);
        float wTrans = smoothstep(0.0, 0.06, uArmorReveal) * (1.0 - smoothstep(0.94, 1.0, uArmorReveal));
        float wTEdge = smoothstep(0.02, 0.36, wRev) * (1.0 - smoothstep(0.36, 0.82, wRev));
        totalEmissiveRadiance += wHoloCol * wTEdge * (0.90 + 0.40 * wPattern) * wTrans * 1.45;
        diffuseColor.a *= wAlpha * smoothstep(0.03, 0.52, wRev);
        if (diffuseColor.a < 0.015) discard;`
      );
  };

  return mat;
}

// 5B. Cyber Hair Clips (Exact Same AAA Metallic-Ceramic + Warm Amber Bloom Formula as Cyber_Clothes,
//     plus soft atmospheric Fresnel halo so it harmonizes seamlessly with the silky hair & sunlit dust!)
function createAAACyberClipMaterial(oldMat) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    map: oldMat?.map || null,
    normalMap: oldMat?.normalMap || null,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughness: 0.22,
    metalness: 0.35,
    clearcoat: 0.90,
    clearcoatRoughness: 0.10,
    envMap: studioEnvMap,
    envMapIntensity: 1.65,
  });

  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vClipViewN;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vClipViewN = normalize(normalMatrix * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vClipViewN;`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        // Sample amber LED mask before brightening so warm LEDs stay crisp & accurate
        float rawClipAmber = smoothstep(0.42, 0.72, diffuseColor.r) *
                             smoothstep(0.09, 0.26, diffuseColor.r - diffuseColor.b) *
                             smoothstep(0.02, 0.18, diffuseColor.g - diffuseColor.b);
        // Lift overall hair clip texture brightness so it harmonizes with the pearl-white hair & armor
        diffuseColor.rgb = min(vec3(1.0), pow(max(diffuseColor.rgb, vec3(0.001)), vec3(0.76)) * 1.28 + vec3(0.06, 0.062, 0.068));`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float clipLumR = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        roughnessFactor = mix(0.24, 0.13, smoothstep(0.32, 0.72, clipLumR));`
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        float clipLumM = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        metalnessFactor = mix(0.90, 0.14, smoothstep(0.30, 0.68, clipLumM));`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Exact same warm champagne-amber HDR glow as Cyber_Clothes for unified bloom halo!
        totalEmissiveRadiance += vec3(3.2, 1.38, 0.22) * rawClipAmber * 1.50;
        // Soft sunlit pearl-gold rim halo so the clip blends into the hair's lighting atmosphere
        vec3 cN = normalize(vClipViewN);
        vec3 cV = normalize(vViewPosition);
        float cFres = pow(max(0.001, 1.0 - clamp(dot(cN, cV), 0.0, 1.0)), 2.8);
        totalEmissiveRadiance += vec3(0.95, 0.90, 0.85) * cFres * 0.22;`
      );
  };

  return mat;
}

// Outfit switcher: Seraph, Christmas, Kitsune, Bai Yao.
// Driven smoothly via web-style holographic energy dissolve transitions (uDissolve: 0 -> 1)
const outfitState = {
  mode: 1,
  christmas: { current: 0, target: 0, uniform: { value: 0 }, meshes: [] },
  fox: { current: 0, target: 0, uniform: backdropMat.uniforms.uKitsuneBg, meshes: [] },
  gufeng: { current: 0, target: 0, uniform: backdropMat.uniforms.uGufengBg, meshes: [] },
  originalHeadwear: [],
  originalEarrings: [],
  earringReveal: { value: 1 },
  originalReveal: { value: 1 },
  armorMeshes: [],
};

const outfitLayers = [outfitState.christmas, outfitState.fox, outfitState.gufeng];
const outfitEyes = [];
let requestedOutfit = 1;
let gufengLoad = null;
let gufengReady = false;
let restHeadFrame = null;
let kitsuneLoad = null;
function prepareKitsune() {
  if (!restHeadFrame || kitsuneLoad) return;
  kitsuneLoad = loadKitsune(loader, mobile).then(maps => {
    installKitsune(maps, rig, restHeadFrame, outfitState.fox, studioEnvMap, atmosUniforms.uTime);
    mobileDetail?.registerJewelry(outfitState.fox.meshes);
    if (requestedOutfit === 3) return setOutfitMode(3);
  }).catch(error => {
    kitsuneLoad = null;
    console.error('Kitsune ensemble could not load', error);
    if (requestedOutfit === 3) {
      notice.textContent = 'Unable to load Kitsune. Select it to retry.';
      if (valOutfit) valOutfit.textContent = '03 · 请重试';
    }
  });
}

function prepareGufeng() {
  if (!restHeadFrame || gufengLoad) return;
  gufengLoad = Promise.all([
    loader.loadAsync(modelDir + (mobile ? 'gufeng.glb?v=mobile-4' : 'gufeng.glb'))
      .then(gltf => mobileDetail ? mobileDetail.register(gltf) : gltf),
    new THREE.TextureLoader().loadAsync('/model/gufeng-iris.png'),
    new THREE.TextureLoader().loadAsync('/art/peony-silk.webp'),
    new THREE.TextureLoader().loadAsync(modelDir + 'damask-weave.webp'),
    new THREE.TextureLoader().loadAsync(modelDir + 'damask-normal.webp'),
  ]).then(([{ scene: outfit }, irisMap, peony, weave, relief]) => {
    peony.colorSpace = THREE.SRGBColorSpace;
    backdropMat.uniforms.uPeony.value = peony;
    const originalMap = outfitEyes[0].original.map;
    irisMap.name = 'Gufeng celadon and pale gold iris';
    irisMap.colorSpace = originalMap.colorSpace;
    irisMap.flipY = originalMap.flipY;
    irisMap.wrapS = originalMap.wrapS;
    irisMap.wrapT = originalMap.wrapT;
    irisMap.anisotropy = originalMap.anisotropy;
    for (const eye of outfitEyes) {
      eye.gufeng = createAAAEyeballMaterial(eye.original, irisMap);
    }
    installGufeng(outfit, rig, restHeadFrame, outfitState.gufeng, createCyclesHairMaterial, studioEnvMap, atmosUniforms.uTime, gufengTipUniform, {weave, relief});
    mobileDetail?.registerJewelry(outfitState.gufeng.meshes);
    gufengReady = true;
    if (requestedOutfit === 4) return setOutfitMode(4);
  }).catch(error => {
    gufengLoad = null;
    console.error('Gufeng outfit could not load', error);
    if (requestedOutfit === 4) notice.textContent = 'Unable to load Bai Yao. Select it to retry.';
    if (requestedOutfit === 4 && valOutfit) valOutfit.textContent = '04 · 请重试';
  });
}

function lookReady(m) {
  if (m === 3) return !!outfitState.fox.motion;
  if (m === 4) return gufengReady;
  return true;
}

function loadLook(m) {
  if (m === 3) {
    prepareKitsune();
    return kitsuneLoad;
  }
  if (m === 4) {
    prepareGufeng();
    return gufengLoad;
  }
}

// Touch screens, data saver and slow connections load new outfits only
// when selected, never on a synthetic pointerenter or focus event.
function preloadLooks() {
  const net = navigator.connection;
  return !mobile && !net?.saveData && !/2g|3g/.test(net?.effectiveType);
}
const idleSlot = () => new Promise(resolve => {
  requestAnimationFrame(() => {
    if (window.requestIdleCallback) window.requestIdleCallback(resolve,{timeout:1000});
    else setTimeout(resolve,64);
  });
});
async function warmPortrait() {
  if (!styleSwitch.canPrepare || mobileDetail?.eco) return;
  await idleSlot();
  await styleSwitch.prepare();
  if (!preloadLooks()) return;
  // Re-evaluate priority between jobs. In particular, if the user switches
  // to cel while the first coat loads, prepare cel outfits next.
  const pending = [2,3,4].flatMap(mode => [{mode,cel:false},{mode,cel:true}]);
  while (pending.length) {
    await idleSlot();
    const preferred = job => job.cel === styleSwitch.requested;
    const next = pending.find(job => preferred(job) && job.mode === requestedOutfit)
      || pending.find(preferred) || pending[0];
    pending.splice(pending.indexOf(next),1);
    await loadLook(next.mode);
    if (!lookReady(next.mode)) continue;
    await idleSlot();
    await styleSwitch.prepareOutfit(next.mode,next.cel);
  }
}

function setOutfitMode(mode) {
  const m = Number(mode);
  if (![1, 2, 3, 4].includes(m)) return;
  requestedOutfit = m;
  if (!restHeadFrame) return;
  notice.textContent = '';
  const ready = lookReady(m);
  const waiting = ready ? styleSwitch.prepareOutfit(m) : loadLook(m);
  if (waiting) {
    const title = ['','Seraph','Christmas','Kitsune','Bai Yao'][m];
    notice.textContent = 'Loading ' + title + '…';
    if (valOutfit) valOutfit.textContent = '0' + m + ' · 加载中';
    // The asset loaders re-enter this function on completion. Shader-only
    // waits must recheck both the last selected look and the render style.
    if (!ready) return waiting;
    return waiting.then(() => {
      if (requestedOutfit === m) return setOutfitMode(m);
    });
  }
  // An entering layer grows from the center, the departing one retreats
  // to the edges. Keep their sides on reversal so the same front rolls back.
  const sides = backdropMat.uniforms.uWaveSides.value;
  for (const [i, group] of outfitLayers.entries()) {
    if (group.current === 0) sides.setComponent(i, 1);
    if (group.current === 1) sides.setComponent(i, -1);
  }
  outfitState.gufeng.target = m === 4 ? 1 : 0;
  outfitState.mode = m;
  document.body.dataset.mode = m;
  outfitState.christmas.target = m === 2 ? 1 : 0;
  outfitState.fox.target = m === 3 ? 1 : 0;
  document.body.classList.toggle('christmas-mode', m === 2);
  document.body.classList.toggle('gufeng-mode', m === 4);
  const tipFade = (m === 4 ? gufengTipUniform : hairTipUniform).value;
  ctrlTipFade.value = tipFade;
  valTipFade.textContent = tipFade.toFixed(2);
  const labels = { 1: '01 炽天使', 2: '02 圣诞装束', 3: '03 狐面装束', 4: '04 古风装饰' };
  if (valOutfit) valOutfit.textContent = labels[m];
  for (const btn of outfitBtns) {
    const active = Number(btn.dataset.outfit) === m;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', String(active));
  }
}

// Procedural Seamless Fabric & Plush Fur Normal Maps (gives Christmas Scarf & Hat real touchable wool/velvet grain!)
function createProceduralFabricNormalMap(type = 'knit') {
  const size = 256;
  const height = new Float32Array(size * size);

  // Deterministic pseudo-random helper
  const hash = (x, y) => {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let h = 0;
      if (type === 'knit') {
        // Fine Scottish tartan wool twill weave + subtle yarn twist micro-bumps
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const warp = Math.sin(u * 28.0) * 0.5 + 0.5;
        const weft = Math.sin(v * 28.0) * 0.5 + 0.5;
        const twill = Math.sin((u + v) * 14.0) * 0.5 + 0.5;
        const yarnMicro = hash(x, y) * 0.22 + hash(x >> 1, y >> 1) * 0.18;
        h = (warp * 0.35 + weft * 0.35) * (0.55 + 0.45 * twill) + yarnMicro;
      } else {
        // Soft plush velvet & fluffy faux-fur fiber grain (multi-octave organic tufts)
        const n1 = hash(x, y);
        const n2 = hash(x >> 1, y >> 1);
        const n3 = hash(x >> 2, y >> 2);
        const tuft = Math.sin((x / size) * Math.PI * 24.0 + n3 * 3.14) * Math.cos((y / size) * Math.PI * 24.0 - n2 * 3.14);
        h = n1 * 0.35 + n2 * 0.35 + n3 * 0.18 + (tuft * 0.5 + 0.5) * 0.25;
      }
      height[y * size + x] = h;
    }
  }

  // Convert heightfield to tangent-space RGB normal map (seamless wrap)
  const canvasTex = document.createElement('canvas');
  canvasTex.width = size;
  canvasTex.height = size;
  const ctx = canvasTex.getContext('2d');
  const imgData = ctx.createImageData(size, size);
  const strength = type === 'knit' ? 2.6 : 3.2;

  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;
      const dx = (height[y * size + xNext] - height[y * size + xPrev]) * strength;
      const dy = (height[yNext * size + x] - height[yPrev * size + x]) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      imgData.data[idx]     = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      imgData.data[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      imgData.data[idx + 2] = Math.round((( dz * invLen) * 0.5 + 0.5) * 255);
      imgData.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(imgData, 0, 0);

  const tex = new THREE.CanvasTexture(canvasTex);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  const rep = type === 'knit' ? 34 : 30;
  tex.repeat.set(rep, rep);
  tex.needsUpdate = true;
  return tex;
}

const knitWoolNormalMap = createProceduralFabricNormalMap('knit');
const plushFurNormalMap = createProceduralFabricNormalMap('plush');

// Use a smoothly interpolated dye reference for isolated projection gaps.
// Restrict the correction to the red crown, leaving the brim and bobble alone.
function sampleHatCloth(shader, map) {
  shader.uniforms.uHatAtlas = {value:map};
  shader.vertexShader = 'uniform sampler2D uHatAtlas; varying vec4 vLocalDye;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      vec3 nearDye = textureLod(uHatAtlas,uv,3.25).rgb;
      // The flap overlaps the ivory brim in X. Only extend red over
      // its outer edge and the top fold, never the temple underneath.
      float flap = smoothstep(0.394,0.413,-position.x)*smoothstep(0.135,0.18,position.y);
      float fold = smoothstep(0.418,0.466,position.y)
         * smoothstep(0.343,0.366,-position.x+1.03*max(position.y-0.399,0.0));
      float crown = max(flap,fold);
      vLocalDye=vec4(nearDye,crown);`);
  shader.fragmentShader='varying vec4 vLocalDye;\n'+shader.fragmentShader;
}
const hatDye = `
  float scarlet=max(vLocalDye.a,1.0-smoothstep(0.135,0.31,vLocalDye.g/max(vLocalDye.r,0.018)));
  float dyeError=max(1.0-smoothstep(0.35,0.82,diffuseColor.r/max(vLocalDye.r,0.04)),
                     smoothstep(0.073,0.204,diffuseColor.g/max(0.015,diffuseColor.r)));
  vec3 repairRed=vec3(1.0,0.021,0.038)*clamp(vLocalDye.r,0.19,0.43);
  diffuseColor.rgb=mix(diffuseColor.rgb,repairRed,scarlet*mix(dyeError,1.0,0.27*vLocalDye.a));
  float hatIvory=(1.0-smoothstep(0.05,0.14,diffuseColor.r-max(diffuseColor.g,diffuseColor.b)))*(1.0-scarlet);
`;

// 5B2. AAA Accessory Material with Web-Style Holographic Energy Dissolve Transition!
//      Christmas Hat & Scarf: True matte plush velvet / woven wool with procedural fabric normal maps (ZERO plastic!)
//      Fox Mask: Refined porcelain & jade lacquer
function createAAAAccessoryMaterial(oldMat, kind, dissolveUniform) {
  const isScarf = kind === 'christmas_scarf';
  const isHat = kind === 'christmas_hat';
  const isSweater = kind === 'christmas_sweater';
  const isFox = kind === 'fox_mask';
  const isFabric = isScarf || isHat || isSweater;

  const maxAniso = Math.min(mobile ? 2 : Infinity, renderer.capabilities.getMaxAnisotropy());
  if (oldMat?.map) {
    oldMat.map.anisotropy = maxAniso;
    oldMat.map.needsUpdate = true;
  }
  if (oldMat?.normalMap) {
    oldMat.normalMap.anisotropy = maxAniso;
    oldMat.normalMap.needsUpdate = true;
  }

  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    map: oldMat?.map || null,
    // Keep original crisp Blender knit/fur normalMap so every woven yarn stitch pops (zero plastic shine via roughness 0.95!)
    normalMap: oldMat?.normalMap || (isScarf || isSweater ? knitWoolNormalMap : isHat ? plushFurNormalMap : null),
    normalScale: new THREE.Vector2(isFox ? 0.35 : isSweater ? 0.60 : 0.78, isFox ? 0.35 : isSweater ? 0.60 : 0.78),
    roughness: isFox ? 0.28 : 0.95,
    metalness: isFox ? 0.08 : 0.0,
    specularIntensity: isFox ? 1.0 : 0.03,
    clearcoat: isFox ? 0.65 : 0.0,
    clearcoatRoughness: isFox ? 0.16 : 1.0,
    sheen: isFabric ? (isSweater ? 0.72 : 0.85) : 0.18,
    sheenColor: new THREE.Color(isSweater ? 0xfff8f2 : isHat ? 0xfff4ee : isScarf ? 0xffe4dc : 0xfff0ec),
    sheenRoughness: isFabric ? 0.72 : 0.45,
    envMap: studioEnvMap,
    envMapIntensity: isFox ? 1.15 : 0.16,
    transparent: true,
    // FrontSide on Christmas Hat prevents dark backfaces from showing a hard rim through the feathered pom-pom edge!
    side: isHat ? THREE.FrontSide : THREE.DoubleSide,
    forceSinglePass: mobile,
  });

  const yRange = (isScarf || isSweater)
    ? new THREE.Vector2(-0.95, 0.04)
    : isHat
      ? new THREE.Vector2(-0.32, 0.92)
      : new THREE.Vector2(-0.14, 0.90);

  if (isScarf) {
    mat.sheen=0.54;
    mat.sheenRoughness=0.65;
    mat.sheenColor.set(0xffb8a9);
    mat.normalScale.setScalar(0.38);
    mat.roughness=0.89;
  }
  if (isScarf || isHat) mat.customProgramCacheKey = () => kind + '-base';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = atmosUniforms.uTime;
    shader.uniforms.uArmorReveal = atmosUniforms.uArmorReveal;
    shader.uniforms.uDissolve = dissolveUniform;
    shader.uniforms.uYRange = { value: yRange };
    if (isHat) sampleHatCloth(shader, mat.map);
    if (isScarf) injectWeave(shader);
    if (isScarf || isHat) injectPowder(shader,isScarf);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vAccWorldPos;
        varying vec3 vAccViewN;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vAccWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vAccViewN = normalize(normalMatrix * objectNormal);`
      );

    const fabricGradeSnippet = isSweater
      ? `// Soft, clean cream-white ribbed knit sweater (preserves crisp vertical knit texture without grey/yellow muddiness!)
        diffuseColor.rgb = min(vec3(1.0), pow(max(diffuseColor.rgb, vec3(0.002)), vec3(0.86)) * 1.12 + vec3(0.04, 0.036, 0.032));`
      : isScarf ? plaidYarn
      : isHat ? hatDye + crownRepair + `
        float isWhiteArea=hatIvory;
        vec3 crispWhite = min(vec3(1.0), pow(max(diffuseColor.rgb, vec3(0.002)), vec3(0.78)) * 1.24 + vec3(0.11, 0.105, 0.102));
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.42,0.78,0.76),crispWhite,isWhiteArea);`
      : `// Refined porcelain-jade fox mask: subtly clean & luminous ceramic tones
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.08 + vec3(0.02, 0.022, 0.025), 0.45);`;

    const velvetFuzzSnippet = isFabric
      ? `// Reference-matched warm backlit fleece rim
        vec3 fN = normalize(vAccViewN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 fV = normalize(vViewPosition);
        float fRim = pow(max(0.001, 1.0 - clamp(dot(fN, fV), 0.0, 1.0)), 2.1);
        float isWhiteFuzz = smoothstep(0.35, 0.72, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));
        vec3 fuzzCol = mix(vec3(0.82, 0.18, 0.16), vec3(1.0, 0.97, 0.94), isWhiteFuzz);
        gl_FragColor.rgb += fuzzCol * fRim * mix(0.24, 0.30, isWhiteFuzz) * uDissolve;
        `
      : '';

    const scarfHemSnippet = (isScarf || isSweater)
      ? `// Matching lower-hem holographic dissolve so scarf & sweater bottom blends seamlessly with studio atmosphere!
        float sHem = smoothstep(-0.92, -0.56, vAccWorldPos.y + (accPat - 0.5) * 0.18);
        float sEdge = smoothstep(0.04, 0.34, sHem) * (1.0 - smoothstep(0.34, 0.74, sHem));
        totalEmissiveRadiance += accHoloCol * sEdge * (0.65 + 0.35 * accPat) * uDissolve;
        accAlpha *= smoothstep(0.02, 0.56, sHem);`
      : '';

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uDissolve;
        uniform vec2 uYRange;
        varying vec3 vAccWorldPos;
        varying vec3 vAccViewN;
        ${accessoryNoise}`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        ${isHat || isScarf ? powderMask : ''}
        ${fabricGradeSnippet}
        ${isHat || isScarf ? 'diffuseColor.rgb=mix(diffuseColor.rgb,ice,snow);' : ''}`
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Unified Web-Style Holographic Energy Sweep Transition (uDissolve: 0 -> 1)
        ${accessorySweep}
        // Smoothly feather the grazing silhouette of white fur (uses hue mask so shadowed bottom feathers cleanly too!)
        ${isHat ? `vec3 bN = normalize(vAccViewN);
        vec3 bV = normalize(vViewPosition);
        float bNdv = clamp(dot(bN, bV), 0.0, 1.0);
        float baseSilSoft = mix(1.0, smoothstep(0.08, 0.44, bNdv), mix(0.68,0.96,isWhiteArea));
        accAlpha *= ${mobile ? 'mix(baseSilSoft, 1.0, .84 * isWhiteArea)' : 'baseSilSoft'};` : ''}
        ${scarfHemSnippet}
        diffuseColor.a *= accAlpha;
        if (diffuseColor.a < 0.015) discard;`
      )
      .replace(
        '#include <dithering_fragment>',
        `${velvetFuzzSnippet}
        #include <dithering_fragment>`
      );
  };

  return mat;
}

// 5B3. Reference-Matched 16-Layer Sherpa Fleece & Fine Cashmere Fur Shell Material!
//      Creates clumpy cloud-soft cream sherpa tufts on the white brim & pom-pom, fine cozy fuzz on the red hat & scarf,
//      and subtle sunlit backlit fur tips + tiny snow specks resting on top!
function createFluffyFurShellMaterial(oldMat, kind, shellIndex, totalShells, dissolveUniform) {
  const isScarf = kind === 'christmas_scarf';
  const isHat = kind === 'christmas_hat';
  const layerT = mobile ? (shellIndex - .35) / totalShells : shellIndex / totalShells;

  const mat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xffffff),
    map: oldMat?.map || null,
    roughness: 1.0,
    metalness: 0.0,
    envMap: studioEnvMap,
    envMapIntensity: 0.14,
    transparent: true,
    depthWrite: false,
    // CRITICAL: FrontSide ONLY! Prevents inverted-normal bright backfaces from creating a hard seam around the shadowed pom-pom!
    side: THREE.FrontSide,
  });

  const yRange = isScarf ? new THREE.Vector2(-0.95, 0.04) : new THREE.Vector2(-0.32, 0.92);
  // Lush 1.35cm fluffy sherpa fleece on the white hat trim & pom-pom; cozy 4.8mm cashmere fuzz on scarf!
  const maxFurLen = isHat ? 0.0135 : 0.0048;

  mat.customProgramCacheKey = () => kind + '-pile';
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = atmosUniforms.uTime;
    shader.uniforms.uArmorReveal = atmosUniforms.uArmorReveal;
    shader.uniforms.uDissolve = dissolveUniform;
    shader.uniforms.uYRange = { value: yRange };
    if (isHat) sampleHatCloth(shader, mat.map);
    if (isScarf) injectWeave(shader);
    if (isScarf || isHat) injectPowder(shader,isScarf);
    shader.uniforms.uLayerT = { value: layerT };
    shader.uniforms.uFurDensity = furDensity;
    shader.uniforms.uMaxFurLen = { value: maxFurLen };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uLayerT;
        uniform float uMaxFurLen;
        varying vec3 vFurWorldPos;
        varying vec3 vFurViewN;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // Smooth 16-layer outward extrusion with subtle curved tuft bend & gravity droop
        float furOffset = uLayerT * (uMaxFurLen + ${isScarf ? "0.004" : "0.0015"} * snowCatch);
        vec3 nDir = normalize(objectNormal);
        transformed += nDir * furOffset;
        transformed.y -= furOffset * 0.16 * uLayerT;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vFurWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vFurViewN = normalize(normalMatrix * objectNormal);`
      );

    const scarfHemCut = isScarf
      ? `float sHem = smoothstep(-0.92, -0.56, vFurWorldPos.y + (accPat - 0.5) * 0.18);
         furAlpha *= smoothstep(0.02, 0.56, sHem);`
      : '';

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTime;
        uniform float uDissolve;
        uniform vec2 uYRange;
        uniform float uLayerT;
        uniform float uFurDensity;
        varying vec3 vFurWorldPos;
        varying vec3 vFurViewN;
        float furHash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }
        float furSmoothNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(furHash(i), furHash(i + vec2(1.0, 0.0)), f.x),
            mix(furHash(i + vec2(0.0, 1.0)), furHash(i + vec2(1.0, 1.0)), f.x),
            f.y
          );
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        ${powderMask}
        ${isHat ? hatDye + crownRepair + 'float isWhiteFur=hatIvory;' :
          plaidPile}

        // White sherpa brim & pom-pom grow full-length curled plush tufts (1.0); red hat/scarf get smooth short velvet nap!
        float furHeightMask = mix(${isHat ? '0.46' : '0.62'}, 1.0, isWhiteFur);

        // Curly Sherpa Fleece Cluster + Ultra-Fine Backlit Wispy Tips (matches reference photo!)
        vec2 pileUV = ${isHat ? 'isWhiteFur>.5 ? vMapUv : rest.xy*.73 + rest.z * vec2(.21,.39)' : 'vMapUv'};
        vec2 curlShift = vec2(
          furSmoothNoise(pileUV * 95.0) - 0.5,
          furSmoothNoise(pileUV * 95.0 + vec2(17.3, 9.1)) - 0.5
        ) * (0.0020 * uLayerT);
        vec2 uvC = pileUV + curlShift;

        float sherpaClump = furSmoothNoise(uvC * ${isHat ? '130.0' : '165.0'});
        float fineFiber1  = furSmoothNoise(uvC * ${isHat ? '380.0' : '440.0'});
        float fineFiber2  = furSmoothNoise(uvC * ${isHat ? '740.0' : '820.0'});
        float furHeight = (sherpaClump * 0.34 + fineFiber1 * 0.42 + fineFiber2 * 0.24) * furHeightMask;

        // Dense inner root coverage (hides base mesh silhouette seam completely!) tapering smoothly to wispy outer tips
        float rootFill = (1.0 - smoothstep(0.0, 0.32, uLayerT)) * 0.55;
        float strandMask = smoothstep(uLayerT * 0.78 - 0.06, uLayerT * 0.78 + 0.16, furHeight + rootFill);
        float crystal = snow * (1.0-smoothstep(.16,.57,uLayerT+.22*(.5-grains.b)));
        strandMask = max(strandMask,crystal);
        if (strandMask < 0.02) discard;

        // Match the EXACT color & shadow response of the base mesh (no bright halo mismatch on dark underside!)
        vec3 baseMatchedWhite = min(vec3(1.0), pow(max(diffuseColor.rgb, vec3(0.002)), vec3(0.78)) * 1.24 + vec3(0.11, 0.105, 0.102));
        vec3 crispWhite = baseMatchedWhite * mix(0.98, 1.04, uLayerT);
        vec3 crispRed = diffuseColor.rgb * vec3(1.42, 0.78, 0.76) * mix(0.96, 1.06, uLayerT);
        diffuseColor.rgb = mix(mix(crispRed, crispWhite, isWhiteFur),ice,snow);

        // Synchronized holographic dissolve transition
        float an1 = furSmoothNoise(vFurWorldPos.xz * 13.0 + vec2(0.0, uTime * 0.55));
        float an2 = furSmoothNoise(vFurWorldPos.xy * 24.0 - vec2(uTime * 0.30, uTime * 0.75));
        float accPat = an1 * 0.62 + an2 * 0.38;
        float hNorm = clamp((vFurWorldPos.y - uYRange.x) / max(0.05, uYRange.y - uYRange.x), 0.0, 1.0);
        float sweepFront = uDissolve * 1.44 - 0.22;
        float revealGrad = smoothstep(hNorm - 0.16, hNorm + 0.16, sweepFront + (accPat - 0.5) * 0.22);

        // Seamless inner-to-outer density gradient: thick inner layers bridge base edge, outer layers feather gently!
        vec3 furN = normalize(vFurViewN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 furV = normalize(vViewPosition);
        float silWeight = pow(max(0.001, 1.0 - clamp(dot(furN, furV), 0.0, 1.0)), 1.20);
        float frontKeep = ${isScarf ? 'mix(0.070,0.036,isWhiteFur)' : 'mix(0.12,0.88,isWhiteFur)'};
        float edgeFocus = mix(frontKeep, 1.0, ${isScarf ? 'silWeight*silWeight' : 'silWeight'});

        float layerOpacity = mix(0.76, 0.08, pow(uLayerT, 0.72)) * max(edgeFocus,crystal*.43);
        float furAlpha = strandMask * layerOpacity * smoothstep(0.05, 0.55, revealGrad);
        if (uFurDensity > 1.) furAlpha = 1. - pow(1. - furAlpha, uFurDensity);
        ${scarfHemCut}
        diffuseColor.a *= furAlpha;
        if (diffuseColor.a < 0.01) discard;`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Gentle top-lit fur glow (modulated by upward normal so the shadowed bottom of the pom-pom stays naturally shaded!)
        vec3 fn = normalize(vFurViewN) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 fv = normalize(vViewPosition);
        float fRim = pow(max(0.001, 1.0 - clamp(dot(fn, fv), 0.0, 1.0)), 2.1);
        float topSun = smoothstep(-0.35, 0.65, fn.y);
        float isW = smoothstep(0.35, 0.70, dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));
        gl_FragColor.rgb += mix(vec3(0.55, 0.14, 0.12), vec3(0.92, 0.90, 0.88), isW) * fRim * topSun * 0.22 * uLayerT;
        #include <dithering_fragment>`
      );
  };

  return mat;
}

// 5C. MetaHuman-Grade Eyeball Iris/Sclera Shader (Crystal-Clear Deep Iris + Pure White Sclera!)
// The eyelid stays in the head frame while the eyeball rotates independently.
// Share the contact falloff with the cornea so neither layer leaks light.
const worldToFace = { value: new THREE.Matrix4() };
const lidClosure = { value: 0 };
function applyLidContact(shader) {
  shader.uniforms.uWorldToFace = worldToFace;
  shader.uniforms.uLidClosure = lidClosure;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      uniform mat4 uWorldToFace;
      varying vec2 vSocket;`)
    .replace('#include <project_vertex>', `#include <project_vertex>
      vSocket = (uWorldToFace * modelMatrix * vec4(transformed, 1.0)).xy;`);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec2 vSocket;
      uniform float uLidClosure;
      float lidOpening() {
        // Ellipse fitted to the upper lash line in the model's rest coordinates.
        float x = (abs(vSocket.x - 0.0022) - 0.1145) / 0.0478;
        float arc = sqrt(max(0.0, 1.0 - x*x));
        float top = 0.098 + 0.034 * arc + 0.0016 * x;
        float closed = 0.096 - 0.012 * arc;
        float closure = uLidClosure * (1.0 + 0.40 * (1.0 - uLidClosure));
        float gap = mix(top, closed, closure) - vSocket.y;
        float side = (1.0 - abs(x)) * 0.0478;
        return smoothstep(-0.001, 0.013, min(gap, side));
      }`);
}

function createAAAEyeballMaterial(oldMat, gufengMap = null) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xffffff),
    map: oldMat?.map || null,
    roughness: 0.22,
    metalness: 0.0,
    // Keep inner eyeball low-glare so the outer optical Cornea glass handles crisp catchlights without milky fog!
    clearcoat: 0.12,
    clearcoatRoughness: 0.14,
    envMap: studioEnvMap,
    envMapIntensity: 0.22,
  });

  mat.onBeforeCompile = (shader) => {
    applyLidContact(shader);
    shader.uniforms.uFoxIris = outfitState.fox.uniform;
    shader.uniforms.uIrisTime = atmosUniforms.uTime;
    if (gufengMap) {
      shader.uniforms.uGufengIris = { value: gufengMap };
      shader.uniforms.uIrisMix = outfitState.gufeng.uniform;
    }
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vEyeViewN;`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vEyeViewN = normalize(normalMatrix * objectNormal);`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vEyeViewN;
        uniform float uFoxIris, uIrisTime;
        ${gufengMap ? 'uniform sampler2D uGufengIris; uniform float uIrisMix;' : ''}
        vec3 cleanEyeSclera(vec3 eye, float scleraArea) {
          float eyeLum = dot(eye, vec3(0.299, 0.587, 0.114));
          float isBlueIris = smoothstep(0.03, 0.11, eye.b - eye.r * 0.92);
          float mask = smoothstep(0.24, 0.44, eyeLum) * (1.0 - isBlueIris) * scleraArea;
          return mix(eye, vec3(0.94, 0.925, 0.92), mask * 0.86);
        }`
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        vec3 naturalEye = cleanEyeSclera(diffuseColor.rgb, 1.0);
        diffuseColor.rgb = naturalEye;
        float radius = distance(vMapUv, vec2(0.5));
        ${gufengMap ? `
          vec3 jade = texture2D(uGufengIris, vMapUv).rgb;
          diffuseColor.rgb = mix(diffuseColor.rgb, cleanEyeSclera(jade, smoothstep(0.133, 0.144, radius)), uIrisMix);
          // Lift the painted fibers in their own color so the gaps between them stay dark.
          float innerIris = smoothstep(0.036, 0.044, radius) * (1.0 - smoothstep(0.093, 0.115, radius));
          float goldFiber = smoothstep(0.055, 0.32, jade.r - jade.b) * innerIris;
          totalEmissiveRadiance += jade * (0.15 * goldFiber * uIrisMix);
        ` : ''}
        // The bind-pose iris spans 139 texels of the original 1K map.
        // Keep the pupil and limbal ring dark. Retain the photographed fibers.
        if (uFoxIris > 0.0 && radius < .136) {
          float fiber = dot(naturalEye, vec3(.2126,.7152,.0722));
          float iris = smoothstep(.033,.041,radius)*(1.-smoothstep(.118,.136,radius));
          float inner = 1.-smoothstep(.05,.108,radius);
          vec3 ruby = fiber*mix(vec3(1.42,.047,.093),vec3(1.95,.095,.054),inner);
          float glow = (fiber*.82 + fiber*fiber*2.9) * (.69+.61*inner);
          diffuseColor.rgb += (ruby-naturalEye)*iris*uFoxIris;
          // A slow pulse underneath a smaller shimmer along the iris fibers.
          // Modulate emission only, leaving pigment and reflections intact.
          float pulse = .16*sin(3.25*uIrisTime + .48*sin(1.71*uIrisTime));
          float shimmer = .085*sin(7.4*uIrisTime + radius*39. + 2.6*fiber);
          glow *= 1. + pulse + shimmer;
          totalEmissiveRadiance += vec3(1.,.019,.011)*glow*iris*uFoxIris;
        }`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Soft upper-eyelid ambient occlusion crescent shadow (keeps natural eyeball depth, 100% original iris!)
        vec3 eN = normalize(vEyeViewN);
        float upperLidShadow = smoothstep(0.08, 0.58, eN.y);
        gl_FragColor.rgb *= mix(1.02, 0.66, upperLidShadow);
        float eyeFacing = dot(normalize(vViewPosition), eN);
        gl_FragColor.rgb *= mix(0.54, 1.0, smoothstep(0.24, 0.68, eyeFacing));
        float opening = lidOpening();
        // A direct specular lobe can still peak under the lid, even with the
        // cornea faded. Limit it to the local pigment only at the contact.
        vec3 occluded = min(gl_FragColor.rgb, diffuseColor.rgb) * vec3(0.23, 0.18, 0.17);
        gl_FragColor.rgb = mix(occluded, gl_FragColor.rgb, opening);
        #include <dithering_fragment>`
      );
    if (mobileDetail?.eco) finishLinear(shader);
  };

  mat.customProgramCacheKey = () => gufengMap ? 'eye-gufeng-blend' : 'eye-original';
  return mat;
}

// Each hairstyle keeps its own fade, including while both are visible during a switch.
const hairTipUniform = { value: ctrlTipFade.valueAsNumber };
const gufengTipUniform = { value: ctrlTipFade.valueAsNumber };

// 5D. AAA Two-Pass Cycles-Matched Silky Pearl Hair Shader
//     Pass 1 ('core'): Solid opaque depth core (zero sorting bugs, zero noise!)
//     Pass 2 ('blend'): Feather-soft smooth alpha-blended hair tips (Cycles-grade wispy bangs!)
const hairFills = [];
const singleLayerHair = { value: 0 };
function createCyclesHairMaterial(oldMap, hasColorAttr, colorItemSize, passMode = 'core', fadeScale = null) {
  const isBlendPass = passMode === 'blend';
  const hairMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xfafbff),
    map: oldMap || null,
    roughness: 0.44,
    metalness: 0.0,
    envMap: studioEnvMap,
    envMapIntensity: 0.24,
    side: THREE.DoubleSide,
    transparent: isBlendPass,
    forceSinglePass: mobile,
    depthWrite: !isBlendPass,
    depthTest: true,
  });

  if (isBlendPass) {
    hairMat.visible = !singleLayerHair.value;
    hairFills.push(hairMat);
  }
  if (hasColorAttr) {
    hairMat.defines = hairMat.defines || {};
    if (colorItemSize === 4) hairMat.defines.USE_COLOR_ALPHA = '';
    else hairMat.defines.USE_COLOR = '';
  }

  hairMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSingleLayerHair = singleLayerHair;
    if (fadeScale !== null) {
      shader.uniforms.uHairHemTime = atmosUniforms.uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float rearVisibility; varying float rearOpacity;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nrearOpacity = rearVisibility;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying float rearOpacity; uniform float uHairHemTime;\n${longHairHem}`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += tipHem.rgb;');
    }
    shader.uniforms.uTipFade = fadeScale === null ? hairTipUniform : gufengTipUniform;
    shader.uniforms.uFadeScale = { value: fadeScale ?? 0.52 };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vHairData;
        varying vec3 vHairLocalPos;
        varying vec3 vHairWorldPos;
        varying vec3 vHairViewNormal;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #if defined(USE_COLOR_ALPHA) || defined(USE_COLOR)
          vHairData = color.rgb;
        #else
          vHairData = vec3(1.0, 0.92, 0.5);
        #endif
        vHairLocalPos = position;
        ${mobileDetail?.eco && fadeScale !== null && !isBlendPass ? `
          // Low-resolution, single-layer bangs. Fan out the outer locks
          // and shorten their fade in bind space, before skinning.
          float fringe = (1. - smoothstep(.14, .20, abs(position.x)))
            * smoothstep(.18, .255, position.z)
            * smoothstep(.08, .13, position.y) * (1. - smoothstep(.27, .35, position.y));
          vHairData.r *= 1. + .55 * fringe;
          transformed.x += sign(position.x) * .022 * smoothstep(.047, .108, abs(position.x)) * fringe;
        ` : ''}`
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vHairWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vHairViewNormal = normalize(normalMatrix * objectNormal);`
      );

    const alphaSnippet = isBlendPass
      ? `// Pass 2 (Smooth Alpha Fill + Grazing Silhouette Feathering against dark backdrop!)
        float fromMax = ${fadeScale === null ? 'max(0.001, uTipFade * 0.52)' : 'clamp(uTipFade * uFadeScale, 0.001, 1.0)'};
        float tipAlpha = (uTipFade < 0.01) ? 1.0 : smoothstep(0.0, fromMax, clamp(vHairData.r, 0.0, 1.0));
        ${fadeScale !== null ? 'vec4 tipHem = hairHem(vHairWorldPos, uHairHemTime); tipAlpha *= rearOpacity * tipHem.a;' : ''}
        vec3 Nedge = (vHairViewNormal / max(length(vHairViewNormal), 0.0001)) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 Vedge = vViewPosition / max(length(vViewPosition), 0.0001);
        float ndvEdge = clamp(dot(Nedge, Vedge), 0.0, 1.0);
        // Softly feather ONLY the outermost grazing silhouette edge (prevents hard CGI cutout look!)
        float silSoft = smoothstep(0.03, 0.28, ndvEdge);
        float finalAlpha = tipAlpha * mix(silSoft, 1.0, 0.25);
        if (finalAlpha < 0.01 || finalAlpha >= 0.995) discard;
        diffuseColor.a *= finalAlpha * 0.78;`
      : `// Pass 1 (Stochastic Hashed Depth + Grazing Silhouette Softening — eliminates hard cutout rim!)
        float fromMax = ${fadeScale === null ? 'max(0.001, uTipFade * 0.52)' : 'clamp(uTipFade * uFadeScale, 0.001, 1.0)'};
        float tipAlpha = (uTipFade < 0.01) ? 1.0 : smoothstep(0.0, fromMax, clamp(vHairData.r, 0.0, 1.0));
        ${fadeScale !== null ? 'vec4 tipHem = hairHem(vHairWorldPos, uHairHemTime); tipAlpha *= rearOpacity * tipHem.a;' : ''}
        vec3 Nedge = (vHairViewNormal / max(length(vHairViewNormal), 0.0001)) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 Vedge = vViewPosition / max(length(vViewPosition), 0.0001);
        float ndvEdge = clamp(dot(Nedge, Vedge), 0.0, 1.0);
        float silSoft = smoothstep(0.02, 0.24, ndvEdge);
        float combAlpha = tipAlpha * mix(silSoft, 1.0, 0.18);
        // Replace some coverage of the omitted translucent pass.
        float coverage = tipAlpha * mix(.82, 1., silSoft);
        combAlpha = mix(combAlpha, coverage * (1.65 - .65 * coverage), uSingleLayerHair);
        if (combAlpha < 0.995) {
          float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
          if (combAlpha <= 0.0 || ign > combAlpha) discard;
        }`;

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uTipFade;
        uniform float uSingleLayerHair;
        uniform float uFadeScale;
        varying vec3 vHairData;
        varying vec3 vHairLocalPos;
        varying vec3 vHairWorldPos;
        varying vec3 vHairViewNormal;`
      )
      .replace(
        '#include <color_fragment>',
        `${alphaSnippet}
        float ao = mix(0.68, 1.05, clamp(vHairData.g, 0.0, 1.0));
        float strandVar = mix(0.94, 1.05, clamp(vHairData.b, 0.0, 1.0));
        vec3 liftedTex = mix(diffuseColor.rgb, vec3(0.97, 0.975, 0.99), 0.30);
        diffuseColor.rgb = liftedTex * ao * strandVar;`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Cycles Multi-Bounce White Hair Scatter + Silky Strand-Broken Kajiya-Kay Angel-Ring!
        vec3 N = (vHairViewNormal / max(length(vHairViewNormal), 0.0001)) * (gl_FrontFacing ? 1.0 : -1.0);
        vec3 V = vViewPosition / max(length(vViewPosition), 0.0001);
        vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        vec3 rawT = upView - N * dot(upView, N);
        vec3 T = rawT / max(length(rawT), 0.001);

        vec3 L1 = normalize(vec3(0.42, 0.60, 0.68));
        float NdotL = clamp(dot(N, L1), -1.0, 1.0);
        float multiBounce = max(0.0, (NdotL + 0.75) / 1.75) - max(0.0, NdotL);
        // Secondary left-side soft bounce so the shadow-side hair stays airy and bright instead of dark/muddy
        vec3 L2 = normalize(vec3(-0.62, 0.35, 0.62));
        float NdotL2 = clamp(dot(N, L2), -1.0, 1.0);
        float leftBounce = max(0.0, (NdotL2 + 0.65) / 1.65);
        vec3 scatterFill = (vec3(0.93, 0.95, 0.99) * multiBounce * 0.30 + vec3(0.92, 0.95, 1.0) * leftBounce * 0.16) * clamp(vHairData.g, 0.50, 1.0);

        float ang = atan(vHairLocalPos.z, vHairLocalPos.x);
        float fiberBreak = 0.68 + 0.32 * sin(ang * 190.0 + vHairLocalPos.y * 16.0) * cos(ang * 83.0 - vHairLocalPos.y * 9.0);

        vec3 H1 = normalize(L1 + V);
        vec3 T1raw = T + N * (-0.11 + 0.09 * vHairData.b);
        vec3 T1 = T1raw / max(length(T1raw), 0.001);
        float dotTH1 = clamp(dot(T1, H1), -0.999, 0.999);
        float sinTH1 = sqrt(max(0.0001, 1.0 - dotTH1 * dotTH1));
        float spec1 = pow(sinTH1, 62.0) * 0.30 * fiberBreak;

        vec3 T2raw = T + N * 0.13;
        vec3 T2 = T2raw / max(length(T2raw), 0.001);
        float dotTH2 = clamp(dot(T2, H1), -0.999, 0.999);
        float sinTH2 = sqrt(max(0.0001, 1.0 - dotTH2 * dotTH2));
        float spec2 = pow(sinTH2, 20.0) * 0.13 * (0.8 + 0.2 * fiberBreak);

        float ndv = clamp(dot(N, V), 0.0, 1.0);
        float fresnel = pow(max(0.0001, 1.0 - ndv), 2.3);
        vec3 rimGlow = vec3(1.0, 0.96, 0.92) * fresnel * 0.34 * clamp(vHairData.g, 0.45, 1.0);

        float aoSpec = smoothstep(0.55, 0.95, vHairData.g);
        // Cinema shallow-DOF atmospheric falloff: front bangs/cheeks stay crisp & bright,
        // while back hair behind the ears (worldZ < 0.0) melts softly into the moody studio backdrop!
        float backDepth = smoothstep(0.02, -0.32, vHairWorldPos.z);
        float frontWeight = 1.0 - backDepth * 0.65;
        gl_FragColor.rgb += (scatterFill + (vec3(1.0, 0.99, 0.98) * spec1 + vec3(0.95, 0.97, 1.0) * spec2) * aoSpec + rimGlow) * frontWeight;
        vec3 bgMistCol = vec3(0.072, 0.078, 0.098);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, bgMistCol, backDepth * 0.54);
        gl_FragColor.rgb = clamp(gl_FragColor.rgb, vec3(0.0), vec3(4.5));
        #include <dithering_fragment>`
      );
    if (mobileDetail?.eco) {
      shadeEcoHair(shader);
      finishLinear(shader);
    }
  };

  return hairMat;
}

// =============================================================================
// 6. Real-Time Verlet SpringBone Hair Physics Engine
// =============================================================================
function initHairSpringBones(rootObj, headBone) {
  rig.hairSpringNodes = [];
  if (!headBone) return;

  rootObj.updateMatrixWorld(true);
  const hairBones = [];
  headBone.traverse((obj) => {
    if (obj.isBone && (obj.name.startsWith('Hair_') || obj.name.startsWith('Hat_'))) {
      hairBones.push(obj);
    }
  });

  const curl = ['01', '02', '03'].map(suffix =>
    hairBones.find(bone => bone.name === 'Hair_Ahoge_' + suffix));
  rig.curl = curl.every(Boolean) ? new CurlMotion(headBone, curl) : null;
  for (const bone of hairBones) {
    if (rig.curl && curl.includes(bone)) continue;
    const isHat = bone.name.startsWith('Hat_');
    let childBone = null;
    for (const c of bone.children) {
      if (c.isBone && (c.name.startsWith('Hair_') || c.name.startsWith('Hat_'))) {
        childBone = c;
        break;
      }
    }

    const restLocalDir = new THREE.Vector3(0, 1, 0);
    let length = 0.14;
    if (childBone && childBone.position.lengthSq() > 1e-6) {
      length = childBone.position.length();
      restLocalDir.copy(childBone.position).normalize();
    } else if (bone.name === 'Hat_Pom') {
      length = 0.18;
    } else if (bone.name.includes('Ahoge')) {
      length = 0.065;
    } else if (bone.name.includes('Bang')) {
      length = 0.105;
    } else {
      length = 0.155;
    }

    const isAhoge = bone.name.includes('Ahoge');
    const isBang = bone.name.includes('Bang');
    if (mobile) {
      rig.mobileHair.bindShort(bone, isHat, isBang, isAhoge);
      continue;
    }
    const isHatPom = bone.name === 'Hat_Pom';
    const isTip = bone.name.includes('_03') || (!childBone && (isAhoge || isBang));

    const stiffness = isHatPom ? 0.09 : isHat ? 0.15 : isAhoge ? 0.28 : isBang ? 0.32 : isTip ? 0.14 : 0.22;
    const drag = isHatPom ? 0.14 : isHat ? 0.20 : isAhoge ? 0.20 : isBang ? 0.32 : 0.28;
    const gravityPower = isHat ? 0.0026 : isAhoge ? 0.0 : isBang ? 0.0018 : 0.0032;
    const maxAngleRad = THREE.MathUtils.degToRad(isHatPom ? 20 : isHat ? 15 : isAhoge ? 14 : isBang ? 14 : 24);
    const phase = bone.name.charCodeAt(Math.min(5, bone.name.length - 1)) * 1.7 + bone.name.length * 0.9;

    const restLocalQ = bone.quaternion.clone();
    const initTipW = restLocalDir.clone().multiplyScalar(length);
    bone.localToWorld(initTipW);

    rig.hairSpringNodes.push({
      bone,
      restLocalQ,
      restLocalDir,
      length,
      stiffness,
      drag,
      gravityPower,
      maxAngleRad,
      phase,
      currTip: initTipW.clone(),
      prevTip: initTipW.clone(),
    });
  }
}

function stepHairSpringPhysics(dt, timeSec, curlDt) {
  rig.curl?.step(curlDt, state.hairPhysics);
  outfitState.gufeng.motion?.update(dt, state.gufengStrength, outfitState.gufeng.current > 0.004, mobileDetail?.eco);
  if (mobile) {
    rig.mobileHair.step(dt, state.headRotY, state.headRotX,
      outfitState.originalReveal.value > .004 ? state.hairPhysics : 0,
      outfitState.christmas.uniform.value > .004 ? state.hairPhysics : 0,
      outfitState.gufeng.uniform.value > .004 ? state.gufengStrength.hair : 0);
    return;
  }
  const nodes = rig.hairSpringNodes;
  if (!nodes.length || !rig.headBone) return;

  const strength = state.hairPhysics;
  if (strength <= 0.001) {
    for (const n of nodes) n.bone.quaternion.copy(n.restLocalQ);
    return;
  }

  _vColliderW.set(0, 0.10, 0.01);
  rig.headBone.localToWorld(_vColliderW);
  const colliderRadius = 0.185;
  const subStepScale = Math.min(dt * 60, 1.5);

  for (const n of nodes) {
    const bone = n.bone;
    const parent = bone.parent;
    if (!parent) continue;

    // Update this chain only. Recursing from the head for every strand also
    // visits all other strands and accessories, including hidden outfits.
    bone.quaternion.copy(n.restLocalQ);
    bone.updateWorldMatrix(true, false);

    _vHeadW.setFromMatrixPosition(bone.matrixWorld);
    _vRestTipW.copy(n.restLocalDir).multiplyScalar(n.length);
    _vRestTipW.applyMatrix4(bone.matrixWorld);

    _vVel.subVectors(n.currTip, n.prevTip).multiplyScalar(1.0 - n.drag);

    const breezeX = Math.sin(timeSec * 1.65 + n.phase) * 0.00045 * strength;
    const breezeZ = Math.cos(timeSec * 1.25 + n.phase * 1.3) * 0.00035 * strength;

    const effStiffness = THREE.MathUtils.clamp(n.stiffness / Math.max(0.35, strength * 0.85), 0.05, 0.65);
    _vNext
      .copy(n.currTip)
      .addScaledVector(_vVel, subStepScale)
      .addScaledVector(_vPush.subVectors(_vRestTipW, n.currTip), effStiffness * subStepScale);

    _vNext.y -= n.gravityPower * strength * subStepScale;
    _vNext.x += breezeX * subStepScale;
    _vNext.z += breezeZ * subStepScale;

    _vPush.subVectors(_vNext, _vColliderW);
    const dist = _vPush.length();
    if (dist < colliderRadius && dist > 1e-5) {
      _vNext.copy(_vColliderW).addScaledVector(_vPush, colliderRadius / dist);
    }

    _vDirNow.subVectors(_vNext, _vHeadW);
    if (_vDirNow.lengthSq() < 1e-8) {
      _vNext.copy(_vRestTipW);
    } else {
      _vDirNow.normalize();
      _vNext.copy(_vHeadW).addScaledVector(_vDirNow, n.length);
    }

    n.prevTip.copy(n.currTip);
    n.currTip.copy(_vNext);

    _vDirRest.subVectors(_vRestTipW, _vHeadW).normalize();
    _vDirNow.subVectors(_vNext, _vHeadW).normalize();

    const dot = THREE.MathUtils.clamp(_vDirRest.dot(_vDirNow), -1, 1);
    const angle = Math.acos(dot);
    if (angle > 1e-5) {
      const clampedAngle = Math.min(angle * Math.min(strength, 1.35), n.maxAngleRad);
      const axis = _vPush.crossVectors(_vDirRest, _vDirNow).normalize();
      if (axis.lengthSq() > 1e-6) {
        _qDeltaW.setFromAxisAngle(axis, clampedAngle);
        parent.getWorldQuaternion(_qParentW);
        _qRestW.copy(_qParentW).multiply(n.restLocalQ);
        _qTargetW.copy(_qDeltaW).multiply(_qRestW);
        _qParentInv.copy(_qParentW).invert();
        _qLocal.copy(_qParentInv).multiply(_qTargetW);
        bone.quaternion.copy(_qLocal);
        bone.updateWorldMatrix(false, false);
      }
    }
  }
}

// =============================================================================
// 7. Load Character GLB & Wire AAA Materials + Real-Time Shadow Casting
// =============================================================================
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('/draco/');
const loader = new GLTFLoader();
loader.setDRACOLoader(dracoLoader);

// V18 Blender edit. Each level of detail has its own sparse bind-pose positions.
// Load alongside the rig, without touching indices, UVs, skinning or spring settings.
const shortHairSculpt = new THREE.FileLoader()
  .setResponseType('arraybuffer')
  .loadAsync(modelDir + 'short-hair-v18.bin')
  .catch(error => {
    console.warn('Using original short hair', error);
    return null;
  });

function applyHairSculpt(geometry, buffer) {
  if (!buffer) return;
  const position = geometry.attributes.position;
  const [vertexCount, edits] = new Uint32Array(buffer, 0, 2);
  if (position.count !== vertexCount || buffer.byteLength !== 8 + edits * 16) {
    console.warn('Short hair geometry does not match the sculpt');
    return;
  }
  const records = new Float32Array(buffer, 8);
  for (let i = 0; i < records.length; i += 4) {
    position.setXYZ(records[i], records[i + 1], records[i + 2], records[i + 3]);
  }
  position.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

loader.load(
  modelDir + 'character_hair_rig.glb?v=' + (mobile ? 'mobile-3' : 'fold-loom-2'),
  async (gltf) => {
    if (mobileDetail) await mobileDetail.register(gltf);
    const sculpt = await shortHairSculpt;
    const model = gltf.scene;
    scene.add(model);
    rig.root = model;

    const hairBlendClones = [];
    const furShellQueue = [];

    model.traverse((obj) => {
      if (obj.isBone) {
        if (obj.name === 'Neck') {
          rig.neckBone = obj;
          rig.neckRestQ.copy(obj.quaternion);
        } else if (obj.name === 'Head') {
          rig.headBone = obj;
          rig.headRestQ.copy(obj.quaternion);
        } else if (obj.name === 'DEF_Eye.L' || obj.name === 'DEF_EyeL' || obj.name === 'Eye_L') {
          rig.eyeL = obj;
          rig.eyeLRestQ.copy(obj.quaternion);
        } else if (obj.name === 'DEF_Eye.R' || obj.name === 'DEF_EyeR' || obj.name === 'Eye_R') {
          rig.eyeR = obj;
          rig.eyeRRestQ.copy(obj.quaternion);
        }
      }

      if (obj.isMesh) {
        obj.frustumCulled = false;
        const name = obj.name;
        const colorAttr = obj.geometry.attributes.color;

        if (name === 'Head_Mesh' || name.includes('e8a53cd6')) {
          rig.headMesh = obj;
          obj.castShadow = true;
          obj.receiveShadow = true;
          if (obj.morphTargetDictionary) {
            rig.blinkLIdx = obj.morphTargetDictionary['Blink_L'] ?? -1;
            rig.blinkRIdx = obj.morphTargetDictionary['Blink_R'] ?? -1;
          }
          obj.material = createAAASkinArmorMaterial(
            obj.material,
            !!colorAttr,
            colorAttr ? colorAttr.itemSize : 4
          );
        } else if (name.includes('Cyber_Wing') || name.includes('4877a659')) {
          // Original Blender Cyber Wings with frosted smoky-grey inner blur, pearl-white shell & bottom dissolve!
          obj.visible = true;
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.material = createAAACyberWingMaterial(obj.material);
          outfitState.armorMeshes.push(obj);
        } else if (name.includes('Cyber_Clothes') || name.includes('52b74dfc')) {
          // Extended Cybernetic Outfit with smooth Holographic Energy Dissolve at lower hem!
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.material = createAAACyberArmorMaterial(obj.material);
          outfitState.armorMeshes.push(obj);
        } else if (name.includes('Christmas_Sweater') || name.includes('46e1c792')) {
          // Cozy cream-white ribbed knit sweater (replaces Cyber_Clothes & Cyber_Wings in Christmas mode 2!)
          obj.castShadow = false;
          obj.receiveShadow = true;
          obj.visible = false;
          obj.renderOrder = 3.8;
          obj.material = createAAAAccessoryMaterial(obj.material, 'christmas_sweater', outfitState.christmas.uniform);
          outfitState.christmas.meshes.push(obj);
        } else if (name.includes('Christmas_Hat') || name.includes('da8c402c')) {
          const origHatMat = obj.material;
          fitPowder(obj,false);
          obj.castShadow = false;
          // Match FurShells (receiveShadow = false) so the base pom-pom never gets a dark shadow-map cutoff against bright fur!
          obj.receiveShadow = false;
          obj.visible = false;
          obj.renderOrder = 4;
          obj.material = createAAAAccessoryMaterial(origHatMat, 'christmas_hat', outfitState.christmas.uniform);
          outfitState.christmas.meshes.push(obj);
          furShellQueue.push({ src: obj, origMat: origHatMat, kind: 'christmas_hat', group: outfitState.christmas });
        } else if (name.includes('Christmas_Scarf') || name.includes('39265ab8')) {
          const origScarfMat = obj.material;
          fitScarfWeave(obj);
          fitPowder(obj,true);
          obj.castShadow = false;
          obj.receiveShadow = true;
          obj.visible = false;
          obj.renderOrder = 4;
          obj.material = createAAAAccessoryMaterial(origScarfMat, 'christmas_scarf', outfitState.christmas.uniform);
          outfitState.christmas.meshes.push(obj);
          furShellQueue.push({ src: obj, origMat: origScarfMat, kind: 'christmas_scarf', group: outfitState.christmas });
        } else if (name.includes('Fox_Mask') || name.includes('82c0d0c4')) {
          obj.castShadow = false;
          obj.receiveShadow = true;
          obj.visible = false;
          obj.renderOrder = 4;
          obj.material = createAAAAccessoryMaterial(obj.material, 'fox_mask', outfitState.fox.uniform);
          outfitState.fox.meshes.push(obj);
        } else if (name.includes('Hair_Clip') || name.includes('b8fba624')) {
          // Cybernetic Hair Clips — strictly separated from hair so real PBR metallic/roughness/normal maps shine!
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.material = createAAACyberClipMaterial(obj.material);
        } else if (name.includes('fe37b486')) {
          applyHairSculpt(obj.geometry, sculpt);
          if (sculpt && obj.isSkinnedMesh) bindCurl(obj);
          // AAA Two-Pass Silky Pearl Hair (ONLY the actual hair mesh!):
          obj.castShadow = true;
          obj.receiveShadow = false;
          obj.renderOrder = 1;
          const oldMap = obj.material?.map || null;
          const hasCol = !!colorAttr;
          const colSz = colorAttr ? colorAttr.itemSize : 4;
          obj.material = createCyclesHairMaterial(oldMap, hasCol, colSz, 'core');

          const blendMat = createCyclesHairMaterial(oldMap, hasCol, colSz, 'blend');
          hairBlendClones.push({ src: obj, blendMat });
        } else if (name.startsWith('Cornea')) {
          // Pure Additive Optical Glass Cornea: ZERO milky white haze over the iris, ZERO darkening of white sclera!
          // Renders ONLY crisp, lifelike twin studio catchlights & wet tear-film reflections!
          obj.castShadow = false;
          obj.receiveShadow = false;
          const corneaMat = new THREE.MeshPhysicalMaterial({
            color: 0x000000,
            transparent: true,
            opacity: 1.0,
            blending: THREE.AdditiveBlending,
            roughness: 0.018,
            metalness: 0.0,
            ior: 1.44,
            clearcoat: 1.0,
            clearcoatRoughness: 0.015,
            reflectivity: 1.0,
            envMap: studioEnvMap,
            envMapIntensity: 1.45 * state.corneaScale,
            depthWrite: false,
          });
          // Keep 100% of the exact physical studio-envMap reflection look, while strictly clamping NaN/Inf spikes
          // so UnrealBloomPass NEVER flashes square blocks on Windows ANGLE!
          corneaMat.onBeforeCompile = (shader) => {
            applyLidContact(shader);
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <dithering_fragment>',
              `if (any(isnan(gl_FragColor.rgb)) || any(isinf(gl_FragColor.rgb))) {
                gl_FragColor.rgb = vec3(0.0);
              }
              // Fade the additive glass reflection into the limbus.
              float facing = saturate(dot(normal, normalize(vViewPosition)));
              gl_FragColor.rgb = clamp(gl_FragColor.rgb, vec3(0.0), vec3(2.6)) * smoothstep(0.63, 0.86, facing) * lidOpening();
              #include <dithering_fragment>`
            );
            if (mobileDetail?.eco) {
              finishLinear(shader);
              // Additive highlights now blend in display space.
              shader.fragmentShader = shader.fragmentShader.replace('#include <dithering_fragment>',
                'gl_FragColor.rgb *= .48;\n#include <dithering_fragment>');
            }
          };
          obj.material = corneaMat;
          obj.renderOrder = 3;
          rig.corneaMats.push(corneaMat);
          rig.corneaMeshes.push(obj);
        } else if (name.startsWith('Eyeball')) {
          obj.castShadow = false;
          // The global shadow bias detaches the lash shadow from the lid.
          obj.receiveShadow = false;
          obj.material = createAAAEyeballMaterial(obj.material);
          outfitEyes.push({ mesh: obj, original: obj.material, gufeng: null });
        } else if (/^(Teeth|Gums|Tongue)/.test(name)) {
          // The closed mouth admits very little light. Keep tiny openings at
          // the lip corners from exposing fully lit enamel or gum highlights.
          obj.material = new THREE.MeshBasicMaterial({ color: 0x652d32 });
        } else if (name.startsWith('Earring') || name.startsWith('Torus')) {
          // 24K Brushed Gold Earrings
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.material = new THREE.MeshPhysicalMaterial({
            color: new THREE.Color(0xffd278),
            metalness: 0.96,
            roughness: 0.16,
            clearcoat: 0.4,
            envMap: studioEnvMap,
            envMapIntensity: 2.1,
          });
        } else if (obj.material) {
          obj.receiveShadow = true;
          obj.material.envMap = studioEnvMap;
          obj.material.envMapIntensity = 0.85;
        }
      }
    });

    // Attach Pass 2 Smooth Alpha Hair-Tip Clones sharing the exact same SkinnedMesh skeleton!
    for (const { src, blendMat } of hairBlendClones) {
      let blendMesh;
      if (src.isSkinnedMesh) {
        blendMesh = new THREE.SkinnedMesh(src.geometry, blendMat);
        blendMesh.bind(src.skeleton, src.bindMatrix);
      } else {
        blendMesh = new THREE.Mesh(src.geometry, blendMat);
      }
      blendMesh.name = `${src.name}_AlphaTips`;
      blendMesh.position.copy(src.position);
      blendMesh.quaternion.copy(src.quaternion);
      blendMesh.scale.copy(src.scale);
      blendMesh.frustumCulled = false;
      blendMesh.castShadow = false;
      blendMesh.receiveShadow = false;
      blendMesh.renderOrder = 2;
      if (src.parent) src.parent.add(blendMesh);
    }

    // Attach 16 Ultra-Fine Sherpa Fleece & Cashmere Fur Shell Layers to Christmas Hat & Scarf!
    for (const { src, origMat, kind, group } of furShellQueue) {
      for (let s = 1; s <= furLayers; s++) {
        const furMat = createFluffyFurShellMaterial(origMat, kind, s, furLayers, group.uniform);
        let furMesh;
        if (src.isSkinnedMesh) {
          furMesh = new THREE.SkinnedMesh(src.geometry, furMat);
          furMesh.bind(src.skeleton, src.bindMatrix);
        } else {
          furMesh = new THREE.Mesh(src.geometry, furMat);
        }
        furMesh.name = `${src.name}_FurShell_${s}`;
        furMesh.userData.furLayer = s;
        furMesh.position.copy(src.position);
        furMesh.quaternion.copy(src.quaternion);
        furMesh.scale.copy(src.scale);
        furMesh.frustumCulled = false;
        furMesh.castShadow = false;
        furMesh.receiveShadow = false;
        furMesh.visible = false;
        furMesh.renderOrder = 4 + s * 0.05;
        if (src.parent) src.parent.add(furMesh);
        group.meshes.push(furMesh);
      }
    }

    // Frame portrait cleanly around HEAD + upper shoulders & top of wings!
    const focusObj = rig.headMesh || model;
    const headBox = new THREE.Box3().setFromObject(focusObj);
    const headCenter = headBox.getCenter(new THREE.Vector3());
    model.position.x -= headCenter.x;
    model.position.y -= headCenter.y - 0.06;
    model.position.z -= headCenter.z;

    camera.position.set(0, state.baseCamY, baseCamZ / state.zoom);
    camera.lookAt(0, state.baseCamY, 0);

    initHairSpringBones(model, rig.headBone);
    model.updateMatrixWorld(true);
    restHeadFrame = rig.headBone.matrixWorld.clone().invert().multiply(model.matrixWorld);
    for (const mask of outfitState.fox.meshes) fitFoxRunes(mask);
    installLashes(rig, restHeadFrame, lidClosure);
    model.traverse(obj => {
      if (!obj.isMesh || !/fe37b486|Hair_Clip|Earring|Torus/.test(obj.name)) return;
      if (obj.name.includes('fe37b486')) obj.material.defines.OUTGOING_HAIR = 1;
      const ear = /Earring|Torus/.test(obj.name);
      (ear ? outfitState.originalEarrings : outfitState.originalHeadwear).push(obj);
      obj.userData.restShadow = obj.castShadow;
      // The sweep varies by uniform. Identical left and right accessories
      // can reuse the same program. Keep both hair coverage passes distinct.
      const pass = obj.name.includes('fe37b486') ? (obj.material.transparent ? 'tips' : 'core') : 'hardware';
      useOutfitSweep(obj.material, ear ? outfitState.earringReveal : outfitState.originalReveal, atmosUniforms.uTime, false, 'original-' + pass);
    });
    if (mobile && requestedOutfit < 3) notice.textContent = '';
    styleSwitch.capture();
    if (requestedOutfit !== 1) setOutfitMode(requestedOutfit);
    warmPortrait().catch(error => console.warn('Outfit warmup skipped',error));

    hudInfo.textContent =
      `渲染引擎已就绪\n` +
      `弹簧骨骼 ${rig.mobileHair?.joints.length ?? rig.hairSpringNodes.length} 个\n` +
      `左眼${rig.eyeL ? '✓' : '✗'} / 右眼${rig.eyeR ? '✓' : '✗'} · 眨眼${rig.blinkLIdx >= 0 ? '已启用' : '已关闭'}`;
  },
  (xhr) => {
    if (xhr.total) {
      const pct = Math.round((xhr.loaded / xhr.total) * 100);
      if (mobile && requestedOutfit < 3) notice.textContent = pct < 100 ? `Loading · ${pct}%` : 'Preparing portrait…';
      hudInfo.textContent = `正在加载角色模型… ${pct}%`;
    }
  },
  (err) => {
    console.error('GLB load error:', err);
    if (mobile) notice.textContent = 'Unable to load portrait. Refresh to retry.';
    hudInfo.textContent = `模型加载失败：${err.message || err}`;
  }
);

// =============================================================================
// 8. Autonomous Natural Blinking
// =============================================================================
let nextBlinkAt = 2.4;
let blinkProgress = -1;

function updateBlink(dt, timeSec) {
  if (!rig.headMesh || rig.blinkLIdx < 0 || rig.blinkRIdx < 0) return;

  if (blinkProgress < 0 && timeSec >= nextBlinkAt) blinkProgress = 0;

  let blinkVal = 0;
  if (blinkProgress >= 0) {
    blinkProgress += dt / 0.22; // gentle 220ms natural blink
    if (blinkProgress >= 1.0) {
      blinkProgress = -1;
      nextBlinkAt = timeSec + 3.2 + Math.random() * 3.6;
      blinkVal = 0;
    } else {
      // Soft effortless eyelid touch (peak 0.62 instead of squeezing 1.0; smooth ease-in-out)
      const s = Math.sin(blinkProgress * Math.PI);
      blinkVal = s * s * 0.62;
    }
  }
  rig.headMesh.morphTargetInfluences[rig.blinkLIdx] = blinkVal;
  rig.headMesh.morphTargetInfluences[rig.blinkRIdx] = blinkVal;
}

// =============================================================================
// 9. Input & HUD Wiring
// =============================================================================
function setPointerNormalized(clientX, clientY) {
  state.mouseX = (clientX / window.innerWidth) * 2 - 1;
  state.mouseY = -((clientY / window.innerHeight) * 2 - 1);
}

// Draw above the scene so the OS cannot add a shadow to the white ring.
if (!mobile) {
  const ring = document.createElement('span');
  ring.id = 'ringCursor';
  ring.setAttribute('aria-hidden', 'true');
  document.body.append(ring);
  const hideRing = () => document.body.classList.remove('ring-active');
  const moveRing = e => {
    if (e.pointerType !== 'mouse') return hideRing();
    ring.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
    if (!document.body.classList.contains('ring-active')) document.body.classList.add('ring-active');
  };
  window.addEventListener('pointermove', moveRing, true);
  window.addEventListener('pointerdown', moveRing, true);
  document.documentElement.addEventListener('pointerenter', moveRing);
  document.documentElement.addEventListener('pointerleave', hideRing);
  window.addEventListener('pointercancel', hideRing);
  window.addEventListener('blur', hideRing);
  document.addEventListener('visibilitychange', hideRing);
}

window.addEventListener('pointermove', e => {
  if (!mobile || e.pointerType === 'mouse') setPointerNormalized(e.clientX, e.clientY);
});

function setZoom(value) {
  state.zoom = THREE.MathUtils.clamp(value, .4, 2.4);
  ctrlZoom.value = state.zoom.toFixed(2);
  valZoom.textContent = state.zoom.toFixed(2);
}

window.addEventListener('wheel', (e) => {
  if (hud.contains(e.target)) return;
  setZoom(state.zoom - e.deltaY * 0.0008);
}, { passive: true });

const styleSwitch = createStyleSwitch({
  renderer, scene, camera, rig, composer, mobile, backdrop: backdropMesh,
  outfits: outfitLayers, eyes: outfitEyes,
  atmosphere: [sunbeams, dust, snow, moonLights.points, springDrift.points],
  contact: applyLidContact, resetSamples: () => quality.reset(),
  button: document.getElementById('toggleStyle'),
});

const restore = document.getElementById('restoreUi');
let revealTimer;
function showToggle() {
  if (!document.body.classList.contains('ui-hidden')) return;
  document.body.classList.add('reveal-toggle');
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => document.body.classList.remove('reveal-toggle'), 2200);
}
function setUiHidden(hidden) {
  document.body.classList.toggle('ui-hidden', hidden);
  switchUi.inert = hidden;
  hud.inert = hidden;
  if (hidden && !hud.classList.contains('collapsed')) toggleCalibrationDrawer();
  if (!hidden) document.body.classList.remove('reveal-toggle');
}
function toggleCalibrationDrawer() {
  const closed = hud.classList.toggle('collapsed');
  document.body.classList.toggle('hud-open', !closed);
  toggleHudBtn.setAttribute('aria-expanded', String(!closed));
}
window.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'F11') {
    e.preventDefault();
    if (e.repeat) return;
    setUiHidden(false);
    toggleCalibrationDrawer();
  } else if (e.repeat) return;
  else if (e.key.toLowerCase() === 'c' && !e.isComposing &&
      !e.target.closest?.('input, select, textarea, [contenteditable]')) styleSwitch.toggle();
  else if (e.key.toLowerCase() === 'h') setUiHidden(!switchUi.inert);
  else if (e.key === 'Escape') {
    if (switchUi.inert) setUiHidden(false);
    else if (!hud.classList.contains('collapsed')) toggleCalibrationDrawer();
  } else if (/^[1-4]$/.test(e.key)) setOutfitMode(e.key);
});

for (const btn of outfitBtns) {
  btn.addEventListener('click', () => setOutfitMode(btn.dataset.outfit));
  const anticipate = async () => {
    if (!restHeadFrame || !preloadLooks()) return;
    const id = Number(btn.dataset.outfit);
    await loadLook(id);
    if (lookReady(id)) styleSwitch.prepareOutfit(id);
  };
  btn.addEventListener('pointerenter',anticipate);
  btn.addEventListener('focus',anticipate);
}
toggleHudBtn.addEventListener('click', toggleCalibrationDrawer);
document.getElementById('closeHud').addEventListener('click', toggleCalibrationDrawer);
document.getElementById('hideUi').addEventListener('click', () => {
  setUiHidden(true);
  showToggle();
});
restore.addEventListener('click', () => setUiHidden(false));
canvas.addEventListener('pointerdown', showToggle);

if (mobile) {
  setupMobileInput({
    canvas, setZoom, zoom: () => state.zoom,
    cycle: direction => setOutfitMode((requestedOutfit + direction + 3) % 4 + 1),
    toggleUI: () => setUiHidden(!switchUi.inert),
    aim: (x, y) => {
      state.mouseX = THREE.MathUtils.clamp(x, -1, 1);
      state.mouseY = THREE.MathUtils.clamp(y, -1, 1);
    },
  });
}

ctrlGaze.addEventListener('input', () => {
  state.gazeStrength = parseFloat(ctrlGaze.value);
  valGaze.textContent = state.gazeStrength.toFixed(2);
});
ctrlHead.addEventListener('input', () => {
  state.headFollow = parseFloat(ctrlHead.value);
  valHead.textContent = state.headFollow.toFixed(2);
});
for (const input of document.querySelectorAll('input[data-motion]')) {
  const key = input.dataset.motion;
  state.gufengStrength[key] = input.valueAsNumber;
  const readout = document.getElementById('value-' + key);
  input.addEventListener('input', () => {
    state.gufengStrength[key] = input.valueAsNumber;
    readout.textContent = input.valueAsNumber.toFixed(2);
  });
}
ctrlHairPhys.addEventListener('input', () => {
  state.hairPhysics = parseFloat(ctrlHairPhys.value);
  valHairPhys.textContent = state.hairPhysics.toFixed(2);
});
if (ctrlTipFade) {
  ctrlTipFade.addEventListener('input', () => {
    const uniform = outfitState.mode === 4 ? gufengTipUniform : hairTipUniform;
    uniform.value = ctrlTipFade.valueAsNumber;
    valTipFade.textContent = uniform.value.toFixed(2);
  });
}
if (ctrlAtmos) {
  ctrlAtmos.addEventListener('input', () => {
    const v = parseFloat(ctrlAtmos.value);
    atmosUniforms.uIntensity.value = v;
    cinemaCRTPass.uniforms.uAtmos.value = v;
    valAtmos.textContent = v.toFixed(2);
  });
}
if (ctrlRetro) {
  ctrlRetro.addEventListener('input', () => {
    const v = parseFloat(ctrlRetro.value);
    cinemaCRTPass.uniforms.uRetro.value = v;
    valRetro.textContent = v.toFixed(2);
  });
}
ctrlZoom.addEventListener('input', () => {
  state.zoom = parseFloat(ctrlZoom.value);
  valZoom.textContent = state.zoom.toFixed(2);
});
ctrlRadius.addEventListener('input', () => {
  state.corneaScale = parseFloat(ctrlRadius.value);
  valRadius.textContent = state.corneaScale.toFixed(2);
  for (const m of rig.corneaMats) m.envMapIntensity = 1.45 * state.corneaScale;
});
ctrlCamY.addEventListener('input', () => {
  state.camYOffset = parseFloat(ctrlCamY.value);
  valCamY.textContent = state.camYOffset.toFixed(2);
});
ctrlDebugMask.addEventListener('change', () => {
  const wf = ctrlDebugMask.checked;
  for (const m of rig.corneaMats) m.wireframe = wf;
});

const qualitySelect = document.getElementById('ctrlQuality');
const qualityStatus = document.getElementById('valQuality');
for (let i = profiles.length - 1; i >= 0; i--) {
  qualitySelect.add(new Option(profiles[i].name, String(i)));
}
// A manually selected saver can start directly, without first compiling
// the shadow and postprocessing variants on every phone reload.
const saverKey = 'utopia.mobile.eco';
if (mobile) {
  try {
    if (localStorage.getItem(saverKey) === '1') {
      qualitySelect.value = '0';
      quality.select('0');
    }
  } catch { /* Private browsing can disallow storage. */ }
}

function showQuality() {
  const fps = quality.fps === null ? '测量中' : quality.fps + ' 帧/秒';
  qualityStatus.textContent = profiles[quality.level].name + ' · ' + fps;
}

// Sample evenly across the pile, including the tips, instead of clipping
// the outermost shells. Also used during the Christmas reveal.
function keepLayer(mesh) {
  const layer = mesh.userData.furLayer;
  if (!layer) return true;
  // At low shell counts prioritize the dense inner fleece over empty tips.
  if (mobile && profiles[quality.level].fur <= 2) {
    const count = profiles[quality.level].fur;
    return (count >= 1 && layer === 1) || (count === 2 && layer === 3);
  }
  const fraction = profiles[quality.level].fur / furLayers;
  return Math.floor(layer * fraction) !== Math.floor((layer - 1) * fraction);
}

let viewportDirty = true;
let displayRatio = 0;
let appliedLevel = -1;
let reducedBuffer = false;
function applyQuality() {
  const w = Math.max(1, window.innerWidth);
  const h = Math.max(1, window.innerHeight);
  displayRatio = window.devicePixelRatio;
  const profile = profiles[quality.level];
  reducedBuffer = quality.reducedBuffer;
  const ratio = pixelRatioFor(profile, w, h, displayRatio, renderer.capabilities.maxTextureSize)
    * (reducedBuffer ? .8 : 1);
  renderer.setDrawingBufferSize(w, h, ratio);
  if (mobile) {
    mobileDetail.select(!!profile.eco);
    outputPass.scale = profile.bloom;
    renderer.shadowMap.enabled = !profile.eco;
  }
  // Release the HDR targets when drawing directly to the canvas.
  if (profile.eco || styleSwitch.onlyInk) composer.setSize(1, 1);
  else composer.setSize(canvas.width, canvas.height);
  cinemaCRTPass.uniforms.uResolution.value.set(w, h);
  particleRatio.value = ratio;
  springDrift.resize(w, h, ratio, profile.particles);
  moonLights.resize(w, h, ratio, profile.particles);
  for (const points of [dust, snow]) {
    const geometry = points.geometry;
    geometry.setDrawRange(0, Math.round(geometry.attributes.position.count * profile.particles));
  }
  const shadow = keyLight.shadow;
  const shadowSize = Math.max(1, profile.shadow);
  if (shadow.mapSize.x !== shadowSize) {
    shadow.map?.dispose();
    shadow.map = null;
    shadow.mapSize.setScalar(shadowSize);
  }
  renderer.shadowMap.needsUpdate = !profile.eco;
  singleLayerHair.value = profile.singleLayer || reducedBuffer ? 1 : 0;
  for (const material of hairFills) material.visible = !singleLayerHair.value;
  furDensity.value = Math.min(mobile ? 5 : 16, 16 / Math.max(1, profile.fur));
  const winter = outfitState.christmas;
  for (const mesh of winter.meshes) {
    if (mesh.userData.furLayer) mesh.visible = winter.uniform.value > .004 && keepLayer(mesh);
  }
  appliedLevel = quality.level;
  showQuality();
}

qualitySelect.addEventListener('change', () => {
  quality.select(qualitySelect.value);
  if (mobile) {
    try {
      if (qualitySelect.value === '0') localStorage.setItem(saverKey, '1');
      else localStorage.removeItem(saverKey);
    } catch { /* The current selection still works without persistence. */ }
  }
  showQuality();
});
window.addEventListener('resize', () => { viewportDirty = true; });
document.addEventListener('visibilitychange', () => {
  quality.reset();
  rig.mobileHair?.reset();
  rig.curl?.reset();
  nextMobileFrame = 0;
});

function updateQuality(now) {
  if (viewportDirty || displayRatio !== window.devicePixelRatio) {
    viewportDirty = false;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    framePortrait();
    quality.reset();
    applyQuality();
  }
  // Loading, shader compilation and overlapping outfits aren't representative
  // of sustained performance. Measure the raw rAF interval after settling.
  if (!restHeadFrame || styleSwitch.changing || outfitLayers.some(group => group.current !== group.target)) {
    quality.reset();
  } else if (quality.sample(now)) {
    showQuality();
  }
  if (quality.level !== appliedLevel || quality.reducedBuffer !== reducedBuffer) applyQuality();
}

// =============================================================================
// 10. Main 60fps Animation Loop (with Micro-Saccades + 3D Camera Parallax!)
// =============================================================================
const clock = new THREE.Clock();
let nextSaccadeAt = 1.6;
let saccadeTargetX = 0;
let saccadeTargetY = 0;
let saccadeX = 0;
let saccadeY = 0;

let nextMobileFrame = 0;
let shadowTime = -Infinity, shadowYaw = 0, shadowPitch = 0;

function updatePortraitShadows(now, transitioning) {
  const age = now - shadowTime;
  const moved = Math.abs(state.headRotY - shadowYaw) + Math.abs(state.headRotX - shadowPitch);
  // Reuse the depth map while the portrait is nearly still. Refresh on the
  // last frame of a dissolve too, so hidden outfits never leave a shadow.
  const interval = mobile ? 32 : 15;
  const idle = mobile ? 125 : 68;
  if (renderer.shadowMap.needsUpdate || transitioning || age >= idle ||
      (age >= interval && moved > (mobile ? .008 : .0035))) {
    renderer.shadowMap.needsUpdate = true;
    shadowTime = now;
    shadowYaw = state.headRotY;
    shadowPitch = state.headRotX;
  }
}

function renderPhoto() {
  if (mobileDetail?.eco) renderer.render(scene, camera);
  else composer.render();
}

function animate(now = performance.now()) {
  requestAnimationFrame(animate);
  if (document.hidden) return;
  // Avoid rendering 90/120 full post-processing passes a second on phones.
  if (mobile) {
    if (now + 1 < nextMobileFrame) return;
    const period = 1000 / 60;
    if (now - nextMobileFrame >= period) nextMobileFrame = now;
    nextMobileFrame += period;
  }
  updateQuality(now);
  const elapsed = clock.getDelta();
  if (mobile && elapsed > .15) rig.mobileHair.reset();
  const dt = Math.min(elapsed, mobile ? .05 : .033);
  const t = clock.elapsedTime;

  // Update atmospheric dust, volumetric sunbeams & retro CRT wave timers
  atmosUniforms.uTime.value = t;
  cinemaCRTPass.uniforms.uTime.value = t;

  // Subtle living eye micro-saccades (tiny organic gaze darts every 1.4~3.2s)
  if (t >= nextSaccadeAt) {
    saccadeTargetX = (Math.random() - 0.5) * 0.022;
    saccadeTargetY = (Math.random() - 0.5) * 0.016;
    nextSaccadeAt = t + 1.4 + Math.random() * 1.9;
  }
  const lerpSacc = 1 - Math.exp(-18 * dt);
  saccadeX += (saccadeTargetX - saccadeX) * lerpSacc;
  saccadeY += (saccadeTargetY - saccadeY) * lerpSacc;

  // Keep tracking responsive below 20 fps without giving springs a large timestep.
  const followDt = mobileDetail?.eco ? Math.min(elapsed, .10) : dt;
  const lerpGaze = 1 - Math.exp(-12 * followDt);
  const lerpHead = 1 - Math.exp(-5.5 * followDt);
  state.targetX += (state.mouseX - state.targetX) * lerpGaze;
  state.targetY += (state.mouseY - state.targetY) * lerpGaze;

  // Gentle 3D camera parallax (makes sunlit dust motes & character pop with real cinema depth!)
  const camXTarget = state.targetX * (mobile ? .024 : .038);
  const camYTarget = state.baseCamY + state.camYOffset + state.targetY * (mobile ? .016 : .024);
  camera.position.x += (camXTarget - camera.position.x) * 0.08;
  camera.position.y += (camYTarget - camera.position.y) * 0.12;
  camera.position.z += (baseCamZ / state.zoom - camera.position.z) * 0.14;
  camera.lookAt(0, state.baseCamY + state.camYOffset, 0);

  if (rig.headBone) {
    const idleYaw = Math.sin(t * 0.72) * 0.024;
    const idlePitch = Math.sin(t * 1.15) * 0.014;
    const idleRoll = Math.cos(t * 0.58) * 0.014;

    const targetHeadYaw = state.targetX * state.headFollow * 0.56 + idleYaw;
    const targetHeadPitch = -state.targetY * state.headFollow * 0.34 + idlePitch;

    state.headRotY += (targetHeadYaw - state.headRotY) * lerpHead;
    state.headRotX += (targetHeadPitch - state.headRotX) * lerpHead;

    const totalRoll = idleRoll - state.headRotY * 0.14;

    // Natural anatomical split: 25% Neck + 75% Head (chin & jaw now move 100% solidly with Head!)
    if (rig.neckBone) {
      _euler.set(state.headRotX * 0.25, state.headRotY * 0.25, totalRoll * 0.25, 'YXZ');
      _qEuler.setFromEuler(_euler);
      rig.neckBone.quaternion.copy(rig.neckRestQ).multiply(_qEuler);

      _euler.set(state.headRotX * 0.75, state.headRotY * 0.75, totalRoll * 0.75, 'YXZ');
      _qEuler.setFromEuler(_euler);
      rig.headBone.quaternion.copy(rig.headRestQ).multiply(_qEuler);
    } else {
      _euler.set(state.headRotX, state.headRotY, totalRoll, 'YXZ');
      _qEuler.setFromEuler(_euler);
      rig.headBone.quaternion.copy(rig.headRestQ).multiply(_qEuler);
    }
  }

  // Fixed vertical pitch sign + subtle living eye micro-saccades!
  const eyeYaw = THREE.MathUtils.clamp(state.targetX * 0.32 * state.gazeStrength + saccadeX, -0.44, 0.44);
  const eyePitch = THREE.MathUtils.clamp(state.targetY * 0.24 * state.gazeStrength + saccadeY, -0.32, 0.32);

  if (rig.eyeL && rig.eyeR) {
    _euler.set(eyePitch, 0, eyeYaw, 'XYZ');
    _qEuler.setFromEuler(_euler);
    rig.eyeL.quaternion.copy(rig.eyeLRestQ).multiply(_qEuler);
    rig.eyeR.quaternion.copy(rig.eyeRRestQ).multiply(_qEuler);
  }

  updateBlink(dt, t);

  // Perfectly synchronized holographic transitions for Christmas Outfit + Geometric Circle Backdrop + Snowfall, & Fox Mask!
  const artTransition = outfitState.fox.current !== outfitState.fox.target ||
                        outfitState.gufeng.current !== outfitState.gufeng.target;
  const dissolveSpeed = artTransition ? 1.15 : 1.55;
  const transitioning = artTransition || outfitState.christmas.current !== outfitState.christmas.target;
  for (const group of outfitLayers) {
    if (group.target !== group.current) {
      const step = dissolveSpeed * followDt;
      if (group.current < group.target) {
        group.current = Math.min(group.target, group.current + step);
      } else {
        group.current = Math.max(group.target, group.current - step);
      }
      // Shared smooth ease-in-out curve -> expanding & contracting backdrop circle stays 100% in lockstep with hat & scarf!
      const eased = group.current * group.current * (3 - 2 * group.current);
      group.uniform.value = eased;
      if (group === outfitState.gufeng) {
        for (const eye of outfitEyes) eye.mesh.material = eased > 0 ? eye.gufeng : eye.original;
      }
      if (group === outfitState.christmas) {
        atmosUniforms.uChristmasBg.value = eased;
        // Gently warm up the rim & bounce lights during Christmas mode so the character melts into the festive candlelight!
        rimLight.color.setRGB(1.0, 0.894 - eased * 0.14, 0.768 - eased * 0.32);
        rimLight.intensity = 1.45 + eased * 0.45;
        bounceLight.color.setRGB(1.0, 0.878 - eased * 0.12, 0.80 - eased * 0.28);
        bounceLight.intensity = 0.38 + eased * 0.22;
      }
      const isVisible = eased > 0.004;
      const castsShadow = eased > 0.65;
      for (const m of group.meshes) {
        m.visible = isVisible && keepLayer(m);
        // Tiny tassels and metal links contribute dozens of depth draws.
        // Keep the mask, hair and winter silhouette as mobile casters.
        if (mobile && group === outfitState.fox) m.castShadow = castsShadow && /Fox_Mask|82c0d0c4/.test(m.name);
        else if (group === outfitState.gufeng) m.castShadow = castsShadow && m.userData.gufengCastsShadow && (!mobile || m.name === 'GufengHair_core');
        else if (!m.userData.furLayer) m.castShadow = castsShadow;
      }
    }
  }

  // Fade out the warm dust and beams only for the moonlit portrait.
  studioAtmosphere.value = atmosUniforms.uIntensity.value * (1 - outfitState.fox.uniform.value);
  dust.visible = studioAtmosphere.value > 0;
  sunbeams.visible = dust.visible && !mobileDetail?.eco;
  snow.visible = atmosUniforms.uChristmasBg.value >= .01;
  lockStudioBackground(outfitState.gufeng.uniform.value);
  moonLights.points.visible = outfitState.fox.uniform.value > 0 && atmosUniforms.uIntensity.value > 0;
  springDrift.points.visible = outfitState.gufeng.uniform.value > 0 && atmosUniforms.uIntensity.value > 0;
  const classic = 1 - outfitState.gufeng.uniform.value;
  if (classic !== outfitState.originalReveal.value) {
    outfitState.originalReveal.value = classic;
    for (const mesh of outfitState.originalHeadwear) {
      mesh.visible = classic > 0.004;
      mesh.castShadow = mesh.userData.restShadow && classic > 0.65;
    }
  }
  const earrings = Math.max(0, classic - outfitState.fox.uniform.value);
  if (earrings !== outfitState.earringReveal.value) {
    outfitState.earringReveal.value = earrings;
    for (const mesh of outfitState.originalEarrings) {
      mesh.visible = earrings > 0.004;
      mesh.castShadow = mesh.userData.restShadow && earrings > 0.65;
    }
  }
  const armor = Math.max(0, earrings - outfitState.christmas.uniform.value);
  if (armor !== atmosUniforms.uArmorReveal.value) {
    atmosUniforms.uArmorReveal.value = armor;
    for (const mesh of outfitState.armorMeshes) {
      mesh.visible = armor > 0.004;
      mesh.castShadow = armor > 0.65;
    }
  }
  if (rig.root) {
    // Update only the head chain before the springs. The renderer will then
    // update the whole hierarchy, once, with the new spring rotations.
    rig.headBone?.updateWorldMatrix(true, false);
    if (restHeadFrame) {
      worldToFace.value.multiplyMatrices(rig.headBone.matrixWorld, restHeadFrame).invert();
      lidClosure.value = rig.headMesh.morphTargetInfluences?.[rig.blinkLIdx] ?? 0;
    }
    outfitState.fox.motion?.(dt, outfitState.fox.uniform.value > 0.004);
    stepHairSpringPhysics(dt, t, elapsed);
  }

  drawGaze(t,state.targetX,state.targetY,Math.hypot(eyeYaw,eyePitch)*180/Math.PI,rig.headMesh?.morphTargetInfluences?.[rig.blinkLIdx] ?? 0);
  if (renderer.shadowMap.enabled && rig.root) updatePortraitShadows(now, transitioning);
  styleSwitch.render(elapsed, profiles[quality.level], renderPhoto);
}

animate();
