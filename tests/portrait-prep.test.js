import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { compileCache, whenPending } from '../src/portrait-prep.js';
import { costumePass } from '../src/cel-materials.js';
import { profiles } from '../src/adaptive-quality.js';
import { createInk } from '../src/cel-ink.js';

test('hover, idle and activation share one preflight and cached calls are synchronous', async () => {
  const cached = compileCache();
  let finish;
  let calls = 0;
  const start = () => new Promise(resolve => { ++calls; finish = resolve; });
  const a = cached('cel/4',start);
  assert.equal(cached('cel/4',start),a);
  const all = whenPending([null,a,undefined]);
  finish();
  await all;
  assert.equal(whenPending([cached('cel/4',start)]),null);
  assert.equal(calls,1);
  assert.equal(cached('real/4',()=>{}),undefined);
  const b = cached('real/4',start);
  assert.equal(calls,2);
  finish();
  await b;
});

test('a preflight failure falls back to the live renderer without blocking a switch', async t => {
  const cache = compileCache();
  const warn = t.mock.method(console,'warn',()=>{});
  const error = new Error('context reset');
  await cache('one',()=>Promise.reject(error));
  assert.equal(cache('two',()=>{ throw error; }),null);
  assert.equal(cache('one',()=>assert.fail('retried rejected entry')),null);
  assert.equal(cache('two',()=>assert.fail('retried thrown entry')),null);
  assert.equal(warn.mock.callCount(),2);
});

test('cel fleece covers the full coat with four draws on all desktop tiers', () => {
  const pass = costumePass({},()=>{});
  const scene = new THREE.Scene();
  const base = new THREE.MeshStandardMaterial({transparent:true,side:THREE.DoubleSide});
  const density = {value:1};
  base.onBeforeCompile = shader => {shader.uniforms.uFurDensity=density;};
  for (let i=1; i<=16; ++i) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry(),base);
    mesh.name = 'Christmas_Hat_FurShell_'+i;
    mesh.userData.furLayer = i;
    scene.add(mesh);
  }
  for (const {fur} of profiles) {
    density.value=16/fur;
    scene.children.forEach((mesh,i)=>{
      mesh.visible = Math.floor((i+1)*fur/16)!==Math.floor(i*fur/16);
    });
    pass(scene,null,()=>{
      const kept = scene.children.filter(mesh => mesh.visible && mesh.material.visible);
      assert.deepEqual(kept.map(mesh=>mesh.userData.furLayer),[4,8,12,16]);
      for (const mesh of kept) {
        const shader = {uniforms:{},fragmentShader:'void main() {}'};
        mesh.material.onBeforeCompile(shader);
        assert.equal(shader.uniforms.uFurDensity.value,1);
        assert.equal(shader.uniforms.uLayerT.value,(mesh.userData.furLayer-1.5)/16);
        assert.equal(mesh.material.forceSinglePass,true);
      }
    });
    assert.equal(density.value,16/fur);
    assert.ok(scene.children.every(mesh=>mesh.material===base && mesh.material.visible===true));
  }
  const phone=costumePass({},()=>{},true);
  for (const mesh of scene.children.slice(0,4)) {
    const shader = {uniforms:{},fragmentShader:'void main() {}'};
    const material = phone.materialFor(mesh,base,null);
    assert.equal(material.visible,true);
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms.uFurDensity,density);
  }
});

test('the wipe clips only the invisible cel area and releases only owned snapshots', () => {
  const ink = createInk({extensions:{has:()=>true}},new THREE.PerspectiveCamera(),
    {celSize:{value:new THREE.Vector2()},celSpring:{value:0}});
  for (const [w,h] of [[1920,1080],[359,830],[692,334]]) {
    ink.size(w,h,false,.18);
    assert.equal(ink.plate.scissorTest,true);
    const {x,y,z:width,w:height}=ink.plate.scissor;
    assert.ok(x>=0 && y>=0 && width*height<w*h);
    assert.ok(x+width<=w && y+height<=h);
    assert.ok(x<=.5*w && x+width>=.5*w && y<=.53*h && y+height>=.53*h);
    ink.size(w,h,false,1);
    assert.equal(ink.plate.scissorTest,false);
  }
  const photo = new THREE.WebGLRenderTarget(8,8);
  let released=false;
  photo.texture.addEventListener('dispose',()=>{released=true;});
  ink.snapshot(photo.texture);
  ink.releasePhoto();
  assert.equal(released,false);
  assert.equal(ink.material.uniforms.studio.value,null);
  ink.plate.dispose();
  photo.dispose();
});
