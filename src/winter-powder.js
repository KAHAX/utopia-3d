import * as THREE from 'three';

// Cache a top-down height buffer in garment space. The position and exposure
// attributes stay on the same threads during skinning, including the pom-pom.
export function fitPowder(mesh, scarf) {
  const g = mesh.geometry;
  const p = scarf ? g.attributes.clothPos : g.attributes.position;
  const n = g.attributes.normal.clone();
  if (scarf) n.transformDirection(mesh.matrix);
  const size = 256, scale = size / 1.4;
  const roof = new Float32Array(size * size).fill(-2);
  const gx = i => (p.getX(i) + .7) * scale;
  const gz = i => (p.getZ(i) + .7) * scale;
  const index = g.index.array;
  for (let k=0; k<index.length; k+=3) {
    const a=index[k], b=index[k+1], c=index[k+2];
    const ax=gx(a), bx=gx(b), cx=gx(c), az=gz(a), bz=gz(b), cz=gz(c);
    const det=(bx-ax)*(cz-az)-(cx-ax)*(bz-az);
    if (Math.abs(det)<1e-5) continue;
    const xmax=Math.max(ax,bx,cx), zmax=Math.max(az,bz,cz);
    for (let z=Math.ceil(Math.min(az,bz,cz)); z<=zmax; z++) {
      for (let x=Math.ceil(Math.min(ax,bx,cx)); x<=xmax; x++) {
        const u=((x-ax)*(cz-az)-(z-az)*(cx-ax))/det;
        const v=((z-az)*(bx-ax)-(x-ax)*(bz-az))/det;
        if (u<0 || v<0 || u+v>1) continue;
        const y=(1-u-v)*p.getY(a)+u*p.getY(b)+v*p.getY(c);
        const cell=z*size+x;
        roof[cell]=Math.max(roof[cell],y);
      }
    }
  }

  const deposit = new Uint8Array(p.count);
  const smooth=THREE.MathUtils.smoothstep;
  for (let i=0;i<p.count;i++) {
    const y=p.getY(i);
    const height=scarf ? smooth(y,-.4,-.19) : smooth(y,.18,.46);
    if (!height || n.getY(i)<.05) continue;
    let sky=0;
    const center=Math.round(gz(i))*size+Math.round(gx(i));
    for(let z=-1;z<=1;z++) for(let x=-1;x<=1;x++) {
      sky += 1-smooth(roof[center+x+z*size]-y,.012,.058);
    }
    deposit[i]=Math.round(255 * height * (sky/9) * smooth(n.getY(i),scarf ? .085 : .024,scarf ? .96 : .84));
  }
  g.setAttribute('snowCatch',new THREE.BufferAttribute(deposit,1,true));
}

// A single tile packs windswept patches, stray flakes and short velvet fibres.
// The shell pass needs just one extra filtered lookup, independent of UV islands.
function powderTile() {
  let seed=73147;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const size=512;
  const data=new Uint8Array(size*size*4);
  const smooth=t=>t*t*(3-2*t);
  const mix=(a,b,t)=>a+t*(b-a);
  const field = count => {
    const points=Float32Array.from({length:count*count},rand);
    return (x,y)=>{
      const sx=x*count/size, sy=y*count/size;
      const i=sx|0, j=sy|0;
      const u=smooth(sx-i),v=smooth(sy-j);
      const at=(a,b)=>points[(a%count)+(b%count)*count];
      return mix(mix(at(i,j),at(i+1,j),u),mix(at(i,j+1),at(i+1,j+1),u),v);
    };
  };
  const broad=field(6), tuft=field(21), grain=field(62), nap=field(160);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const k=4*(y*size+x), a=grain(x,y), b=nap(x,y), c=rand();
    data[k]=255*(.34*broad(x,y)+.30*tuft(x,y)+.19*a+.105*b+.065*c);
    data[k+2]=255*(.22*a+.46*b+.32*c);
    data[k+3]=255*c;
  }
  for(let j=0;j<1900;j++) {
    const px=rand()*size,py=rand()*size,r=.7+3.8*rand()**4;
    for(let y=Math.floor(py-r);y<=py+r;y++) for(let x=Math.floor(px-r);x<=px+r;x++) {
      const k=4*(((y+size)%size)*size+(x+size)%size)+1;
      const f=1-THREE.MathUtils.smoothstep(Math.hypot(x-px,y-py)/r+rand()*.28, .28,1.14);
      data[k]=Math.max(data[k],255*f);
    }
  }
  const map=new THREE.DataTexture(data,size,size);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

let powder;
export function injectPowder(shader,scarf) {
  shader.uniforms.uPowder={value:powder??=powderTile()};
  shader.vertexShader = 'attribute float snowCatch; varying vec4 vWinter;\n'+shader.vertexShader
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      vWinter = vec4(${scarf?'clothPos':'position'}, snowCatch);`);
  shader.fragmentShader = `varying vec4 vWinter;
    uniform sampler2D uPowder;
    const float powderLoad=${scarf ? '0.251' : '0.346'};
  \n`+shader.fragmentShader;
}

export const powderMask=`
  vec3 rest=vWinter.xyz;
  vec2 fibre=rest.xz+rest.y*vec2(.13,-.69);
  vec4 grains=texture2D(uPowder, fibre*1.91);
  float sky=vWinter.w;
  float dust=smoothstep(.012,.74,sky);
  float cap=smoothstep(.834,1.01,grains.r + powderLoad*sky + .22*(grains.b-.5) + .11*(grains.a-.5));
  float flakes=smoothstep(.08,.82,grains.g)*(.50+.5*grains.b);
  float snow=max(cap*.84,flakes)*dust;
  snow *= .76+.24*grains.b;
  vec3 ice=mix(vec3(.56,.663,.78),vec3(1.04,1.12,1.19),grains.b);
`;

// Restore the red folded panel where the scanned UV islands contain
// highlights from the trim. Use the same local dye on base and pile.
export const crownRepair=`
  float panel = smoothstep(.63,.697,rest.y-.70*rest.x)
    * (1.0-smoothstep(-.172,-.068,rest.x))
    * smoothstep(.28,.43,rest.y);
  float nap = .7*grains.b+.19*grains.r+.11*grains.a;
  vec3 velvet = vec3(.307,.0058,.013) * (.545 + .9*nap);
  diffuseColor.rgb=mix(diffuseColor.rgb,velvet,panel);
  hatIvory*=1.0-panel;
`;

