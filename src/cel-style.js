import { portraitPrep, whenPending } from './portrait-prep.js';
import * as THREE from 'three';
import { costumePass } from './cel-materials.js';
import { createInk } from './cel-ink.js';
import { inkSky } from './cel-sky.js';

export class StyleSwitch {
  enabled = false;
  amount = 0;

  get changing() { return this.amount !== Number(this.enabled); }

  advance(dt, instant=false) {
    const delta = Math.min(.068, Math.max(0,dt)) / .54;
    if (instant) this.amount = Number(this.enabled);
    else this.amount = THREE.MathUtils.clamp(this.amount + (this.enabled ? delta : -delta),0,1);
    return this.amount*this.amount*(3-2*this.amount);
  }
}

export function createStyleSwitch({renderer, scene, camera, rig, backdrop, atmosphere,
    composer, contact, mobile, resetSamples, button, outfits, eyes}) {
  const style = new StyleSwitch();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const originalSky = backdrop.material;
  const sky = originalSky.uniforms;
  const shared = {
    airColor: {value:new THREE.Vector3()},
    celSize: {value:new THREE.Vector2(1,1)},
    celTime: sky.uTime, celFox:sky.uKitsuneBg, celSpring:sky.uGufengBg,
    celGlint:{value:0},
  };
  const swap = costumePass(shared,contact,mobile);
  let ink, weather, parked=false;
  let gleamStart=-Infinity;
  const labels=button.querySelector('span');
  let requested = false, waiting = null;
  let initialized = false;
  const initInk = () => {
    if (!ink) {
      ink = createInk(renderer,camera,shared);
      weather = inkSky(originalSky,shared.celSize);
      scene.add(weather.points);
    }
    return {ink,weather};
  };
  const programs = portraitPrep({renderer,camera,scene,rig,composer,outfits,eyes,
    materialFor:swap.materialFor,backdrop,inkPass:initInk});

  function prepare(cel = true) {
    const jobs = [programs.prepare(1,cel)];
    for(let i=0; i<outfits.length; i++) {
      if (outfits[i].current || outfits[i].target) jobs.push(programs.prepare(i+2,cel));
    }
    return whenPending(jobs);
  }
  function prepareOutfit(mode, cel) {
    if (cel !== undefined) return programs.prepare(mode,cel);
    if (!style.changing && requested === style.enabled) return programs.prepare(mode,requested);
    return whenPending([programs.prepare(mode,true),programs.prepare(mode,false)]);
  }
  function engage() {
    waiting = initialized ? prepare(requested) : null;
    const pending = !initialized || !!waiting;
    if (pending) button.setAttribute('aria-busy','true');
    else button.removeAttribute('aria-busy');
    labels.textContent = pending ? 'Shading…' : requested ? 'Realistic' : 'Cel Shade';
    if (waiting) {
      const task = waiting;
      task.then(() => { if (waiting === task) engage(); });
    }
    if (pending) return waiting;
    style.enabled = requested;
    document.body.classList.toggle('cel-active',requested);
    if (requested) gleamStart = sky.uTime.value;
    resetSamples();
  }
  function toggle() {
    requested = !requested;
    const hint = requested ? 'Switch to realistic rendering' : 'Switch to cel shading';
    button.title = hint+' (C)';
    button.setAttribute('aria-label',hint);
    return engage();
  }
  function capture() {
    programs.capture();
    initialized = true;
    if (requested) engage();
  }
  button.addEventListener('click',toggle);
  const anticipate = () => prepare(!requested);
  button.addEventListener('pointerenter',anticipate);
  button.addEventListener('focus',anticipate);
  function tint() {
    const f=sky.uKitsuneBg.value, s=sky.uGufengBg.value, w=sky.uChristmasBg.value;
    const base=Math.max(0,1-f-s-w);
    const sum=Math.max(1,f+s+w);
    shared.airColor.value.set(
      (.451*base+w+f+s)/sum, (.906*base+.949*w+.718*f+.831*s)/sum,
      (base+.678*w+.451*f+.659*s)/sum,
    );
    shared.celGlint.value=reducedMotion.matches ? 0 :
      Math.exp(-(((sky.uTime.value-gleamStart-.39)/.164)**2));
  }
  function paint() { renderer.render(scene,camera); }
  const prior=[];
  function render(dt,profile,photo) {
    const blend=style.advance(dt,reducedMotion.matches);
    const {width,height}=renderer.domElement;
    if(parked && blend<1) {
      if(!profile.eco) composer.setSize(width,height);
      parked=false;
    }
    if (blend===0) {
      photo();
      if(ink && ink.plate.width!==1) {
        ink.releasePhoto();
        ink.size(1,1,false);
      }
      return;
    }
    initInk();
    if(blend<1) {
      // Both sides of the moving boundary use this frame's pose. Neither
      // simulation nor the camera is stepped twice, even on a fast reversal.
      // The final studio pass already writes display RGB. Feed its texture
      // directly into the wipe instead of copying the canvas every frame.
      if (profile.eco) {
        photo();
        ink.snapshot();
      } else {
        const wasOnScreen = composer.renderToScreen;
        composer.renderToScreen = false;
        try {
          photo();
          ink.snapshot(composer.readBuffer.texture);
        } finally {
          composer.renderToScreen = wasOnScreen;
        }
      }
    } else if(!parked) {
      ink.releasePhoto();
      composer.setSize(1,1);
      parked=true;
    }
    ink.size(width,height,!!profile.eco || (mobile ? !!profile.singleLayer : profile.fur === 4),blend);
    weather.update(camera.aspect,profile.particles);
    tint();
    for(let i=0;i<atmosphere.length;i++) {
      prior[i]=atmosphere[i].visible;
      atmosphere[i].visible=false;
    }
    backdrop.material=weather.material;
    weather.points.visible=sky.uIntensity.value>0;
    renderer.setRenderTarget(ink.plate);
    try {
      swap(scene,rig.headMesh,paint);
    } finally {
      renderer.setRenderTarget(null);
      backdrop.material=originalSky;
      weather.points.visible=false;
      for(let i=0;i<atmosphere.length;i++) atmosphere[i].visible=prior[i];
    }
    ink.draw(blend);
  }
  return {render,toggle,prepare,prepareOutfit,capture,
    get canPrepare(){return programs.supported;},
    get requested(){return requested;},
    get changing(){return style.changing || requested !== style.enabled;},
    get onlyInk(){return style.enabled && !style.changing;}};
}

