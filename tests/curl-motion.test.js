import test from 'node:test';
import assert from 'node:assert/strict';
import { Bone, BufferGeometry, Float32BufferAttribute, Uint16BufferAttribute } from 'three';
import { bindCurl, CurlMotion } from '../src/curl-motion.js';

function make() {
  const head = new Bone(), bones = [new Bone(), new Bone(), new Bone()];
  head.add(bones[0]);
  bones[0].add(bones[1]);
  bones[1].add(bones[2]);
  for (const [i,b] of bones.entries()) b.rotation.set(.47, i * .63, -.2);
  return new CurlMotion(head, bones);
}

test('the tapered hook stays attached to the last joint, without moving the hair mesh', () => {
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute([.124,.549,.077, .061,.544,-.02, -.044,.621,.02], 3));
  g.setAttribute('skinIndex', new Uint16BufferAttribute(new Array(12).fill(0), 4));
  g.setAttribute('skinWeight', new Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0], 4));
  const snapshot = g.attributes.position.array.slice();
  const bones = ['Head','Hair_Ahoge_01','Hair_Ahoge_02','Hair_Ahoge_03'].map(name=>({name}));
  bindCurl({geometry:g,skeleton:{bones}});
  assert.deepEqual(g.attributes.position.array, snapshot);
  assert.equal(g.attributes.skinIndex.getW(0), 3);
  assert.equal(g.attributes.skinWeight.getW(0), 1);
  assert.equal(g.attributes.skinWeight.getX(1), 1);
  const w = g.attributes.skinWeight.array.slice(8);
  assert.ok(w[1]>0 && w[2]>0 && Math.abs(w.reduce((a,b)=>a+b)-1)<1e-6);
});

test('the tip peaks later than the root, rebounds and settles across frame rates', () => {
  for (const fps of [15,30,60,120]) {
    const curl = make();
    const samples = curl.links.map(()=>[]);
    for (let i=0;i<=fps*2;i++) {
      const u=Math.min(i/fps/.18,1);
      curl.head.rotation.y=.27*u*u*(3-2*u);
      curl.step(1/fps,1);
      curl.links.forEach((j,k)=>samples[k].push(j.angle.z));
    }
    const peaks=samples.map(x=>Math.max(...x));
    assert.ok(peaks[2]>peaks[0] && peaks[2]<.08);
    assert.ok(samples[2].indexOf(peaks[2])>=samples[0].indexOf(peaks[0]));
    assert.ok(Math.min(...samples[2])<-.0005);
    for (const j of curl.links) assert.ok(j.bone.quaternion.angleTo(j.rest)<.0001);
  }
});

test('fast direction changes, lost frames and strength zero cannot leave a twisted chain',()=>{
  const curl = make();
  for(let i=0;i<180;i++) {
    curl.head.rotation.set(.22*Math.sin(i*.42),i%2?-.3:.3,.09*Math.cos(i));
    curl.step([.012,.04,.025,.11][i%4],2);
    for(const j of curl.links) assert.ok(j.bone.quaternion.angleTo(j.rest)<.18);
  }
  curl.step(.54,2);
  for(const j of curl.links) assert.ok(j.bone.quaternion.angleTo(j.rest)<1e-6);
  curl.step(.016,1);
  curl.step(.016,0);
  for(const j of curl.links) assert.ok(j.bone.quaternion.angleTo(j.rest)<1e-6);
});

