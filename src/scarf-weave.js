import * as THREE from 'three';

// _LOOM carries the surface coordinates fitted to the original scarf checks.
// The crease weight separates the different turns of the wrap.
export function fitScarfWeave(mesh) {
  mesh.updateMatrix();
  const geo=mesh.geometry;
  const pos=geo.attributes.position.clone().applyMatrix4(mesh.matrix);
  geo.setAttribute('clothPos',pos);
  fitBorder(geo,pos);
}

// Samples along the actual raised fold, in cylindrical sections of the
// scarf's bind pose: azimuth, radius, drop, outward normal elevation.
// The lip rolls upward into the neck on the left and under the right wrap.
const foldSections = [
  [-180,417,205,10], [-171,431,164,30], [-163,407,131,73],
  [-155,357,109,72], [-145,343,83,72], [-135,362,74,80],
  [-125,368,79,69], [-115,363,104,52], [-105,347,115,47],
  [-90,326,130,43], [-75,305,141,34], [-65,296,157,33],
  [-55,296,173,22], [-45,300,187,13], [-35,299,201,5],
  [-25,302,218,0], [-15,308,232,0], [0,317,261,0],
  [15,330,296,0], [30,354,331,2], [42,366,361,3],
  [55,387,394,0], [65,415,411,0], [75,434,419,0],
  [85,452,416,0], [95,483,415,5], [101,511,403,4],
  [108,539,388,-8], [115,552,362,-10], [125,530,336,-6],
  [135,504,316,-4], [145,475,300,-2], [155,443,283,0],
  [167,419,253,0],
];

function fitBorder(geo,pos) {
  const rad=Math.PI/180;
  const rail=new THREE.CatmullRomCurve3(foldSections.map(([a,r,h]) =>
    new THREE.Vector3(r*Math.sin(a*rad),-h,r*Math.cos(a*rad))),true);
  const count=320, length=rail.getLength(), ds=length/count;
  const repeats=Math.round(length/225);
  const frames=Array.from({length:count},(_,i)=>{
    const u=i/count;
    const point=rail.getPointAt(u), t=rail.getTangentAt(u);
    const index=rail.getUtoTmapping(u)*foldSections.length;
    const k=Math.floor(index);
    const tilt=THREE.MathUtils.lerp(foldSections[k][3],
      foldSections[(k+1)%foldSections.length][3],index-k)*rad;
    const front=new THREE.Vector3(point.x,0,point.z).normalize().multiplyScalar(Math.cos(tilt));
    front.y=Math.sin(tilt);
    const across=front.clone().cross(t).normalize();
    front.crossVectors(t,across).normalize();
    return {point,t,front,across};
  });

  const wrap=new THREE.BufferAttribute(new Float32Array(pos.count*4),4);
  const p=new THREE.Vector3(), d=new THREE.Vector3();
  for (let i=0;i<pos.count;i++) {
    p.fromBufferAttribute(pos,i).multiplyScalar(1000);
    if (p.y < -540) continue;
    let dist=Infinity,k=0;
    for (let j=0;j<count;j++) {
      const s=p.distanceToSquared(frames[j].point);
      if (s<dist) {dist=s;k=j;}
    }
    const {point,t,front,across}=frames[k];
    d.subVectors(p,point);
    const u=k*ds+d.dot(t);
    const depth=d.dot(front);
    // Count rows around the rounded cross section rather than on a plane.
    const side=d.dot(across);
    const v=side * Math.sqrt(1+depth*depth/(side*side+64));
    const contact=(1-THREE.MathUtils.smoothstep(Math.abs(depth),21,39))
      * (1-THREE.MathUtils.smoothstep(dist,41*41,54*54));
    // A circular coordinate keeps both yarn and motif continuous across
    // the rear seam, even on a triangle shared by the first and last repeat.
    const phase=2*Math.PI*(u*repeats/length+0.04);
    wrap.setXYZW(i,Math.cos(phase),Math.sin(phase),v,contact);
  }
  geo.setAttribute('borderUV',wrap);
}

// Two traditional eightfold motifs with contrasting diamond fillers.
// Each chart cell corresponds to one loop of yarn, including the selvedges.
function stitchChart() {
  const snow = [
    '111111111',
    '110101100',
    '101100010',
    '111100000',
    '100011110',
    '110011000',
    '110010100',
    '101010010',
    '100000000',
  ];
  const star = [
    '101011111',
    '011101110',
    '111100100',
    '011110000',
    '100111110',
    '110010010',
    '111010110',
    '110011110',
    '100000000',
  ];
  const width=60, height=25;
  const cells=new Uint8Array(width*height);
  for(let j=0;j<height;j++) for(let i=0;i<width;i++) {
    const x=Math.abs(i%30-15), y=Math.abs(j-12);
    const tile=i<30?snow:star;
    const diamond=15-x+y;
    let yarn=0;
    if(x<=8 && y<=8 && tile[y][x]==='1') yarn=255;
    if(x+y===0) yarn=145;
    if(diamond===3 || (x===10 && y===6)) yarn=204;
    if(diamond===0) yarn=168;
    if(x===11 && y===1 && i>=30) yarn=144;
    if(y===10 && i%2===0) yarn=151;
    if(y===12) yarn=i%2===1?96:46;
    cells[j*width+i]=yarn;
  }
  const map=new THREE.DataTexture(cells,width,height,THREE.RedFormat);
  map.wrapS=THREE.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=THREE.LinearMipmapLinearFilter;
  map.magFilter=THREE.LinearFilter;
  map.needsUpdate=true;
  return map;
}

const chart=stitchChart();

export function injectWeave(shader) {
  shader.uniforms.uKnitChart={value:chart};
  const varyings = 'varying vec4 vLoom; varying vec4 vBorder; varying vec3 vCloth;\n';
  shader.vertexShader = varyings + 'attribute vec4 _loom; attribute vec4 borderUV; attribute vec3 clothPos;\n' + shader.vertexShader
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n vLoom=vec4(_loom.xy*(32767.0/16.0),_loom.zw); vBorder=borderUV; vCloth=clothPos;');
  shader.fragmentShader = varyings + yarnFunctions + shader.fragmentShader;
}

const yarnFunctions = `
  uniform sampler2D uKnitChart;

  vec2 borderCourse() {
    float phase=atan(vBorder.y,vBorder.x+0.000001);
    return vec2(60.0*phase/6.2831853+15.5,vBorder.z/2.94+12.5);
  }

  vec2 unwrapCourse(vec2 delta) {
    return vec2(delta.x-60.0*round(delta.x/60.0),delta.y);
  }

  float jacquard(vec2 cell) {
    const vec2 size=vec2(60.0,25.0);
    vec2 texel=floor(cell)+0.5+0.87*(smoothstep(0.18,0.82,fract(cell))-0.5);
    float yarn=textureGrad(uKnitChart,texel/size,unwrapCourse(dFdx(cell))/size,unwrapCourse(dFdy(cell))/size).r;
    return yarn*vBorder.w*(1.0-smoothstep(35.0,38.0,abs(vBorder.z)));
  }

  float knit(vec2 uv) {
    vec2 aa=abs(unwrapCourse(dFdx(uv)))+abs(unwrapCourse(dFdy(uv)));
    float fade=1.0-smoothstep(0.32,0.98,max(aa.x,aa.y));
    vec2 lo=fract(uv)-0.5;
    float twist=6.28318*(lo.y+0.92*abs(lo.x));
    float rib=cos(12.56637*lo.x-3.14159);
    return (0.63*cos(twist)+0.37*rib)*fade;
  }
`;

export const plaidYarn = `
  vec2 grid=vLoom.xy;
  vec2 cell=borderCourse();
  float band=vBorder.w*(1.0-smoothstep(32.0,43.0,abs(vBorder.z)));
  float motif=jacquard(cell);
  // One checked repeat spans four columns of staggered seed stitches.
  // Both yarn colours share the same woven coordinates on each fold.
  vec2 plaid=grid/vec2(170.0,139.0);
  vec2 dist=abs(fract(plaid+0.5)-0.5);
  vec2 check=1.0-smoothstep(vec2(0.069),vec2(0.108),dist);
  vec2 pin=1.0-smoothstep(vec2(0.003),vec2(0.023),abs(dist-0.111));
  float ground=(1.0-band)*vLoom.z;
  vec2 spot=plaid*vec2(4.0,4.0);
  vec2 pixel=fwidth(spot);
  spot.x+=0.5*mod(floor(spot.y),2.0);
  vec2 q=abs(fract(spot)-0.5)*vec2(1.22,1.0);
  // In tight folds the measured stretch also affects the yarn footprint.
  float size=mix(0.60,1.0,vLoom.w);
  float aa=clamp(0.52*max(pixel.x,pixel.y),0.042,0.16);
  float seed=(1.0-smoothstep(0.096*size-aa,0.096*size+aa,q.x+q.y))
    * smoothstep(0.10,0.68,vLoom.w);
  float oatmeal=(0.42*seed+0.037*pin.x+0.047*pin.y)*ground;
  float coverage=max(motif,oatmeal);
  float slub=accSmoothNoise(vCloth.xy*170.0+vCloth.z*104.0);
  float lint=accSmoothNoise(vCloth.xy*590.0-vCloth.z*210.0);
  float stitch=mix(knit(grid/vec2(3.99,3.71)+0.14*vec2(slub,lint))*vLoom.z,knit(cell),band);
  float cavity=0.32+0.68*smoothstep(0.004,0.192,texture2DLodEXT(map,vMapUv,2.4).r);
  vec3 berry=mix(vec3(0.295,0.003,0.018),vec3(0.54,0.011,0.033),0.45+0.20*band+0.14*slub);
  berry*=1.0-0.31*(check.x+check.y)*ground;
  vec3 cream=mix(vec3(0.78,0.463,0.235),vec3(0.98,0.851,0.677),smoothstep(0.33,0.86,motif));
  diffuseColor.rgb=mix(berry,cream,coverage)*cavity;
  diffuseColor.rgb*=1.0+0.49*stitch+0.24*(slub-0.5)+0.32*(lint-0.5);
`;

export const plaidPile = `
  float isWhiteFur=jacquard(borderCourse());
  float pileShade=0.32+0.68*smoothstep(0.004,0.19,diffuseColor.r);
  diffuseColor.rgb=mix(vec3(0.251,0.005,0.020),vec3(0.58,0.45,0.32),isWhiteFur)*pileShade;
`;
