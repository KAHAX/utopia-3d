import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { StyleSwitch } from '../src/cel-style.js';
import { classify, costumePass } from '../src/cel-materials.js';
import { inkSky } from '../src/cel-sky.js';

test('the portrait starts in real light and the wipe can be reversed mid-frame', () => {
  const style = new StyleSwitch();
  assert.equal(style.advance(.1), 0);
  assert.equal(style.changing, false);
  style.enabled = true;
  assert.equal(style.changing, true);
  for (let i=0; i<8; i++) style.advance(1/30);
  const half = style.advance(0);
  assert.ok(half > .46 && half < .50);
  style.enabled = false;
  assert.equal(style.advance(0), half);
  assert.ok(style.advance(1/30) < half);
  for (let i=0; i<12; i++) style.advance(1/30);
  assert.equal(style.amount, 0);
  assert.equal(style.changing, false);
});

test('a suspended frame does not skip the wipe and reduced motion bypasses it', () => {
  const style = new StyleSwitch();
  style.enabled = true;
  assert.ok(style.advance(5) < .1);
  assert.equal(style.advance(0,true), 1);
  assert.equal(style.changing, false);
  style.enabled = false;
  assert.equal(style.advance(0,true), 0);
});

function portraitPart(name, material=new THREE.MeshStandardMaterial()) {
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(),material);
  mesh.name = name;
  return mesh;
}

test('the two hair passes share a palette but glass and lash fibers keep their own shading', () => {
  for (const [name,kind] of [['fe37b486_AlphaTips','hair'], ['GufengHair_core','hair'],
      ['Eyeball_L','iris'], ['Cornea_R',undefined], ['K_Silk','other']]) {
    const mesh = portraitPart(name);
    assert.equal(classify(mesh,mesh.material,null),kind,name);
  }
  const skin = portraitPart('Face');
  assert.equal(classify(skin,skin.material,skin),'skin');
  const lashes = portraitPart('Lash_Fibers',new THREE.MeshBasicMaterial());
  assert.equal(classify(lashes,lashes.material,null),undefined);
});

test('late outfits, material swaps and render errors leave the original rig intact', () => {
  const scene = new THREE.Scene();
  const face = portraitPart('Face');
  const eye = portraitPart('Eyeball_R');
  const jade = portraitPart('Earring_Jade',new THREE.MeshPhysicalMaterial({ transmission:.74 }));
  scene.add(face,eye);
  const base = eye.material, natural = face.material, gem = jade.material;
  const outfit = base.clone();
  const pass = costumePass({},()=>{});
  let first, variant;
  pass(scene,face,()=>{
    first=face.material;
    variant=eye.material;
    assert.notEqual(first,natural);
    assert.notEqual(variant,base);
  });
  assert.equal(face.material,natural);
  assert.equal(eye.material,base);
  scene.add(jade);
  eye.material=outfit;
  assert.throws(()=>pass(scene,face,()=>{
    assert.equal(face.material,first);
    assert.notEqual(eye.material,variant);
    assert.equal(jade.material.transmission,0);
    throw new Error('interrupted');
  }),/interrupted/);
  assert.equal(jade.material,gem);
  assert.equal(gem.transmission,.74);
  assert.equal(eye.material,outfit);
  assert.equal(face.material,natural);
  eye.material=base;
  pass(scene,face,()=>assert.equal(eye.material,variant));
  assert.equal(eye.material,base);
});

test('the cel shader reuses the source maps and receives live controls by reference', () => {
  const scene = new THREE.Scene();
  const mesh = portraitPart('fe37b486');
  scene.add(mesh);
  const base=mesh.material;
  base.map=new THREE.Texture();
  base.defines.USE_COLOR_ALPHA='';
  const tipFade={ value:1.5 };
  base.onBeforeCompile=shader=>{shader.uniforms.uTipFade=tipFade;};
  const time={value:.4};
  costumePass({celTime:time},()=>{})(scene,null,()=>{
    assert.equal(mesh.material.map,base.map);
    assert.notEqual(mesh.material.defines,base.defines);
    assert.equal(mesh.material.defines.USE_COLOR_ALPHA,'');
    const shader={uniforms:{},fragmentShader:'void main(){}'};
    mesh.material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.celTime,time);
    assert.equal(shader.uniforms.uTipFade,tipFade);
    assert.doesNotMatch(shader.fragmentShader,/IS_[A-Z]+|TINT_STRENGTH/);
    assert.match(shader.fragmentShader,/vHairLocalPos/);
  });
  assert.equal(mesh.material,base);
});

test('the sky shares the four costume fades and reduces particle density on mobile', () => {
  const keys=['uAspect','uWaveSides','uTime','uIntensity','uChristmasBg','uKitsuneBg','uGufengBg'];
  const source={uniforms:Object.fromEntries(keys.map(k=>[k,{value:0}]))};
  const sky=inkSky(source,{value:new THREE.Vector2(800,600)});
  for(const key of keys) {
    assert.equal(sky.material.uniforms[key],source.uniforms[key]);
    assert.equal(sky.points.material.uniforms[key],source.uniforms[key]);
  }
  assert.equal(sky.points.visible,false);
  sky.update(1.7,1);
  const count=sky.points.geometry.drawRange.count;
  assert.ok(count<=sky.points.geometry.getAttribute('position').count);
  sky.update(.52,.12);
  assert.ok(sky.points.geometry.drawRange.count>0 && sky.points.geometry.drawRange.count<count);
});
