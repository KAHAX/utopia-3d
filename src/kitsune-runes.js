import * as THREE from 'three';

// The paths are drawn in the frontal bind-pose projection. Hand-fit the two
// eye openings with a small vertical offset for the asymmetry of the sculpt.
const strokes = [
  // Lower lid, flicked in at the bridge.
  'M326 505 C327 606 367 689 461 670 Q535 651 599 715 L592 702 Q630 724 649 769 Q629 745 590 736 L602 728 Q542 677 472 695 C386 721 316 639 326 505Z',
  // Split flame underneath the outer corner and its fine return stroke.
  'M201 667 C277 694 256 578 342 656 Q371 690 422 707 C337 693 352 754 301 673 Q283 650 270 666 Q244 690 201 667Z',
  'M343 724 C395 697 456 698 489 718 Q438 704 402 731 Q388 743 385 764 Q382 730 343 724Z',
  'M360 741 C351 758 349 763 347 773 Q345 757 334 742 Q346 749 360 741Z',
  // A slender lacquer stroke along the brow ridge.
  'M371 425 Q399 479 482 492 C534 501 570 506 604 554 Q565 522 496 516 Q403 508 371 425Z',
  'M431 455 Q464 477 520 488 Q463 487 431 455Z',
];
const bridge = 'M704 490 C712 546 727 563 716 590 L704 616 L692 590 C681 563 696 546 704 490Z M704 547 Q697 570 704 590 Q711 570 704 547Z M704 625 L711 638 L704 651 L697 638Z';

function makeLacquer() {
  // One mipmapped atlas. R is pigment, G and B are two scattering radii.
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'black';
  ctx.fillRect(0,0,2048,1024);
  ctx.globalCompositeOperation = 'lighter';
  const marks = new Path2D();
  for (const stroke of strokes) {
    const path = new Path2D(stroke);
    marks.addPath(path);
    marks.addPath(path, new DOMMatrix([-1,0,0,1,1407,-3]));
  }
  marks.addPath(new Path2D(bridge));
  ctx.setTransform(1.6,0,0,1.6,-96,-448);
  for (const [color,blur] of [['#f00',0],['#0f0',10],['#00f',33]]) {
    ctx.fillStyle = color;
    ctx.filter = blur ? 'blur('+blur+'px)' : 'none';
    ctx.fill(marks,'evenodd');
  }
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = false;
  map.anisotropy = 4;
  return map;
}

export function fitFoxRunes(mesh) {
  const material = mesh.material;
  const finish = material.onBeforeCompile;
  const rest = mesh.matrixWorld.clone();
  let map;
  material.customProgramCacheKey = () => 'kitsune-porcelain-cinnabar';
  material.onBeforeCompile = (shader, renderer) => {
    finish.call(material,shader,renderer);
    shader.uniforms.uFoxArt = {value:map ??= makeLacquer()};
    shader.uniforms.uFoxRest = {value:rest};
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform mat4 uFoxRest; varying vec3 vPorcelain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPorcelain = (uFoxRest * vec4(position,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uFoxArt; varying vec3 vPorcelain;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Reference plate 1400 x 1000, 28 degree FOV, zoom 2. Never use
        // the moving camera to sample the pigment.
        vec2 panel = vec2(700.,500.) + vec2(vPorcelain.x,.12-vPorcelain.y)
                         * (4010.781 / (2.38-vPorcelain.z));
        vec2 uvRune = (panel - vec2(60.,280.))/vec2(1280.,640.);
        vec3 mark = texture2D(uFoxArt,uvRune).rgb;
        float x = abs(panel.x - 704.);
        float distanceAlong = (x + (690.-panel.y)*.34)/610.;
        float beat = 6.2831853*(distanceAlong*.91-uTime*.368);
        float crest = exp(9.*(cos(beat)-1.));
        float flicker = .5+.5*sin(4.6*uTime+distanceAlong*10.);
        float fire = .058 + .086*flicker + .87*crest;
        float glaze = dot(diffuseColor.rgb,vec3(.21,.72,.07));
        vec3 vermilion = vec3(.38,.002,.008)*(.56+.38*glaze);
        diffuseColor.rgb *= 1. - vec3(.0,.42,.36)*(mark.g+.5*mark.b)*fire;
        diffuseColor.rgb = mix(diffuseColor.rgb,vermilion,mark.r);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float spill = mark.g*.52 + mark.b*.34;
        totalEmissiveRadiance += vec3(1.,.005,.015) * (mark.r*1.28 + spill)*fire
                  + vec3(.60,.052,.024)*mark.r*crest*crest;`)
      .replace('#include <opaque_fragment>', `
        // Tinted lacquer suppresses neutral reflections between moving glints.
        outgoingLight.gb *= 1. - mark.r*(.69 - .25*crest);
        #include <opaque_fragment>`);
  };
}
