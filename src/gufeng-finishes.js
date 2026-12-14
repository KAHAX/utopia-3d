import * as THREE from 'three';

// These patches run before the outfit sweep, so they share its lighting,
// alpha and hem. Keep their program keys distinct even for untextured meshes.
function finish(mat, key, { vertex = '', data = '', project = '', uniforms = {}, color = '', roughness = '', normal = '', physicalPatch = '', light = '' }) {
  mat.customProgramCacheKey = () => 'dynasty-' + key;
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <project_vertex>', '#include <project_vertex>\n'+project)
      .replace('#include <common>', `#include <common>
        varying vec3 vCraftPos;
        ${vertex}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vCraftPos = position;
        ${data}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vCraftPos;
        ${vertex.replace(/attribute .*?;/g,'')}
        // Fade detail smaller than a pixel, including during zooms.
        float threadWave(float phase) {
          return cos(phase) * (1.0 - smoothstep(1.2, 3.8, fwidth(phase)));
        }`)
      .replace('#include <map_fragment>', '#include <map_fragment>\n'+color)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n'+roughness)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n'+normal)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n'+physicalPatch)
      .replace('#include <opaque_fragment>', light+'\n#include <opaque_fragment>');
  };
  return mat;
}

function physical(base) {
  const mat = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(mat,base);
  mat.defines.PHYSICAL = '';
  return mat;
}

// The two mirrored bun covers share a color atlas. Measure relief on the
// actual scrolls so their worn high points do not depend on baked lighting.
function goldLattice(mesh) {
  const metal = physical(mesh.material);
  const geo = mesh.geometry, { position, normal } = geo.attributes;
  const tris = geo.index.array;
  const patch = new Map(), ids = new Uint32Array(position.count);
  const p = new THREE.Vector3(), d = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i=0;i<position.count;i++) {
    const key = p.fromBufferAttribute(position,i).toArray().join(',');
    if (!patch.has(key)) patch.set(key,patch.size);
    ids[i] = patch.get(key);
  }
  const sum = new Float32Array(patch.size), count = new Uint16Array(patch.size);
  for (let i=0;i<tris.length;i++) {
    const a=tris[i], b=tris[i%3===2 ? i-2 : i+1];
    d.fromBufferAttribute(position,b).sub(p.fromBufferAttribute(position,a)).normalize();
    sum[ids[a]] += d.dot(n.fromBufferAttribute(normal,a));
    count[ids[a]]++;
  }
  const depth = Float32Array.from(ids,k=>sum[k]/Math.max(1,count[k]));
  geo.setAttribute('recess',new THREE.BufferAttribute(depth,1));
  metal.side = THREE.FrontSide;
  metal.metalness = 0.94;
  metal.roughness = 0.255;
  metal.clearcoat = 0.12;
  metal.clearcoatRoughness = 0.20;
  metal.envMapIntensity = 1.18;
  return finish(metal,'pierced-gold',{
    vertex:'attribute float recess; varying float vRecess;',
    data:'vRecess=recess;',
    color: `
      // Reinterpret the baked color as wear: satin recesses, polished crests.
      float patina = dot(diffuseColor.rgb,vec3(0.30,0.58,0.12));
      float cavity = smoothstep(-0.04,0.30,vRecess);
      float polish = 0.72*smoothstep(0.035,0.40,patina)+0.28*(1.0-smoothstep(-0.42,0.10,vRecess));
      vec3 q = vCraftPos * 230.0;
      vec2 grainUV = vec2(q.x + 0.52*q.z,q.y - 0.37*q.z);
      float filterWidth = max(length(dFdx(grainUV)),length(dFdy(grainUV)));
      float hammer = (accSmoothNoise(grainUV)-0.5)*(1.0-smoothstep(0.55,1.35,filterWidth));
      float fleck = (accSmoothNoise(grainUV*3.8)-0.5)*(1.0-smoothstep(0.12,0.37,filterWidth));
      vec3 goldTone = mix(vec3(0.31,0.128,0.032),vec3(0.91,0.55,0.20),polish);
      diffuseColor.rgb = goldTone*(0.87+0.12*hammer+0.09*fleck)*(1.0-0.32*cavity);
    `,
    roughness: `roughnessFactor = clamp(0.31-0.125*polish+0.07*cavity+0.073*hammer+0.06*fleck,0.165,0.38);`,
    normal: `
      vec3 tooling = vec3(hammer, fleck, -0.38*hammer);
      normal = normalize(normal + 0.068 * (tooling-normal*dot(tooling,normal)));
    `,
    light: `
      // A faint warm bounce keeps the thin gold scrolls legible in the dark studio.
      outgoingLight += diffuseColor.rgb*(0.054+0.04*polish);
    `
  });
}

// Preserve the original atlas for soft shading in the folds. The embroidery
// needs an uninterrupted panel across the many small exported UV islands.
function brocade(mesh, {weave, relief}) {
  const silk = physical(mesh.material);
  const p = mesh.geometry.attributes.position;
  const panel = new Float32Array(p.count*2);
  for (let i=0;i<p.count;i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // Fit the main panel beneath the clasp, including the depth of the bust.
    panel[i*2] = 0.455 + 1.25*x;
    panel[i*2+1] = (-y-0.173+0.20*(z-0.049))*1.61;
  }
  mesh.geometry.setAttribute('uv1',new THREE.BufferAttribute(panel,2));
  for (const map of [weave,relief]) {
    map.channel = 1;
    map.flipY = false;
    map.wrapT = THREE.MirroredRepeatWrapping;
    map.anisotropy = 4;
  }
  silk.roughnessMap = weave;
  silk.normalMap = relief;
  silk.metalnessMap = null;
  silk.metalness = 0;
  silk.normalScale.set(0.61,0.61);
  silk.sheen = 0.54;
  silk.sheenRoughness = 0.37;
  silk.sheenColor.set(0xffdbc7);
  silk.anisotropy = 0.60;
  silk.anisotropyRotation = 1.48;
  silk.envMapIntensity = 0.47;
  silk.specularIntensity = 0.78;
  silk.map.anisotropy = 4;
  return finish(silk,'peony-illuminated-silk',{
    roughness: `
      vec2 cut = vCraftPos.xy;
      float side = abs(cut.x);
      float sleeve = smoothstep(0.282,0.36,side);
      vec2 cuffUv = vec2(0.785+(side-0.419)*0.98-0.32*vCraftPos.z,
                         0.082-1.53*(cut.y+0.35)+0.16*vCraftPos.z);
      vec3 embroidery = mix(texelRoughness.rgb,texture2D(roughnessMap,cuffUv).rgb,sleeve);
      float panelFront = smoothstep(-0.16,-0.007,vCraftPos.z);
      float fish = smoothstep(0.026,0.706,embroidery.b)*panelFront*(1.0-sleeve);
      // The position of the decoration belongs to the cloth. Its visibility
      // and the response of the leaf are independent of the thread texture.
      float peony = exp(-pow2((cut.x+0.022)/0.213)-pow2((cut.y+0.413)/0.124));
      float shoulder = exp(-pow2((side-0.432)/0.104)-pow2((cut.y+0.453)/0.102));
      vec2 drift = vec2(cut.x+0.53*cut.y,cut.y-0.28*cut.x);
      float cloud = accSmoothNoise(drift*vec2(6.3,10.8)+vec2(1.7,5.9));
      float silkField = 0.55*cloud+0.45*accSmoothNoise(drift*vec2(14.8,7.3)+2.1);
      float motif = smoothstep(0.20,0.84,0.86*silkField+0.59*peony+0.31*shoulder);
      float visibility = panelFront*(0.35+0.65*motif);
      vec2 cloth = mix(texture2DLodEXT(roughnessMap,vRoughnessMapUv,3.45).rg,
                       texture2DLodEXT(roughnessMap,cuffUv,3.45).rg,sleeve);
      float edge = mix(texture2D(roughnessMap,vRoughnessMapUv,0.94).g,
                       texture2D(roughnessMap,cuffUv,0.94).g,sleeve);
      float line = smoothstep(0.055,0.51,0.83*embroidery.g+0.76*edge);
      // Leave sections of each stem in silk. The long central scallops and
      // selected curls on the sleeve receive most of the gold.
      float brush = accSmoothNoise(vec2(cut.x*13.1+cut.y*8.3,cut.y*16.4-cut.x*4.7)+4.24);
      float facing = 0.5+0.5*sin(24.0*cut.x-35.0*cut.y+3.5*cloud);
      float leaf = smoothstep(0.33,0.79,0.6*brush+0.34*facing+0.19*peony+0.10*shoulder);
      float foil = line*leaf*(0.26+0.74*sqrt(motif))*panelFront*(1.0-fish);
      // Remove the outline from the albedo before tinting: bare sections
      // blend back into the yarn instead of leaving dark lines around petals.
      float ground = clamp(cloth.r-0.28*cloth.g,0.0,1.0);
      float stitches = clamp(embroidery.r-0.36*embroidery.g-ground,-0.21,0.21)*visibility;
      float depth = mix(0.32,ground,visibility);
      float petal = 1.0-smoothstep(0.12,0.55,depth);
      vec2 loom = vNormalMapUv*vec2(2660.0,1840.0);
      float warp = threadWave(loom.x+0.55*sin(loom.y*0.071));
      float weft = threadWave(loom.y+0.46*sin(loom.x*0.087));
      float weaveLight = 0.62*warp+0.38*weft;
      // A fine reversing twill picks up the narrow satin reflection.
      // Evaluate in cloth space so the grain stays sewn to the garment.
      vec2 silkUv = vec2(cut.x + 0.22*cut.y, cut.y - 0.22*cut.x + 0.16*vCraftPos.z);
      float chevron = asin(0.97*sin(silkUv.x*168.0 + 2.2*cloud));
      float twill = threadWave(1480.0*silkUv.y+6.7*chevron+2.0*sin(87.0*silkUv.y)+4.0*brush);
      float fold = texture2DLodEXT(map, vMapUv, 3.7).g;
      float occlusion = mix(0.59,0.96,smoothstep(0.18,0.91,fold));
      // A soft occlusion lobe under the collar and at the sleeve joins.
      float inset = exp(-pow2((side-0.296-0.044*sin(6.0*cut.y))/0.046));
      occlusion *= 1.0-0.215*inset*smoothstep(0.30,0.51,-cut.y);
      // Warm apricot in folds, blush-beige on the half tones, pale pearl
      // on the tops of the jacquard. Shadows gather around the mandarin collar.
      float collar = 1.0-smoothstep(0.33,0.50,-cut.y);
      float recess = collar*exp(-12.0*side*side);
      vec3 pearl = vec3(0.66,0.439,0.328);
      vec3 blush = vec3(0.385,0.188,0.123);
      vec3 almond = vec3(0.299,0.158,0.098);
      vec3 satin = mix(pearl,blush,smoothstep(0.09,0.46,depth));
      satin = mix(satin,almond,smoothstep(0.42,0.90,depth));
      satin *= mix(vec3(1.0),vec3(1.02,0.99,0.93),recess);
      satin *= (1.0-1.06*stitches+0.019*weaveLight + 0.012*twill);
      vec3 vermilion = mix(vec3(0.84,0.095,0.032),vec3(0.69,0.011,0.002),embroidery.b);
      vec3 amber = vec3(0.90,0.343,0.070);
      diffuseColor.rgb = mix(mix(satin,vermilion,fish),amber,foil)*occlusion;
      float silkRoughness = clamp(0.328-0.066*petal+0.065*stitches+0.07*fish-0.018*weaveLight,0.25,0.44);
      roughnessFactor = mix(silkRoughness,0.195,foil);
    `,
    normal: `
      vec3 cuffRelief = texture2D(normalMap,cuffUv).xyz*2.0-1.0;
      cuffRelief.xy *= normalScale * vec2(sign(cut.x),1.0);
      normal = mix(normal,normalize(tbn*cuffRelief),sleeve);
      // The breast panel folds diagonally toward the seam, while the
      // sleeve pleats fall vertically out of the shoulder.
      float gather = smoothstep(0.34,0.55,-cut.y);
      float crossFold = cut.y - 0.255*cut.x - 0.29*cut.x*cut.x + 0.012*sin(15.0*cut.x+0.8);
      float roll = (crossFold+0.54)/0.052;
      float valley = (crossFold+0.625)/0.031;
      float slope = (0.88*roll*exp(-roll*roll)+0.54*valley*exp(-valley*valley))*gather;
      float cuff = side + 0.26*cut.y + 0.012*sin(cut.y*19.0);
      float pleat = 0.225*sin(72.0*cuff)+0.105*sin(148.0*cuff+1.2);
      vec3 drape = mix(slope*(tbn[1]+0.27*tbn[0]),pleat*(tbn[0]-0.26*tbn[1]),sleeve);
      normal = normalize(mix(nonPerturbedNormal,normal,mix(0.22,0.90,visibility)+0.18*foil)
                         + drape*panelFront+(tbn[0]*warp+tbn[1]*weft)*0.015);
    `,
    physicalPatch: `
      material.sheenColor *= (0.74+0.40*petal)*(1.0-0.81*fish);
      float metal = 0.83*foil;
      material.diffuseColor *= 1.0-metal;
      material.specularColor = mix(material.specularColor*(1.0-0.62*fish),amber,metal);
      material.sheenColor *= 1.0-0.94*foil;
      material.anisotropy *= 1.0-metal;
      material.alphaT = mix(material.alphaT,pow2(material.roughness)+0.024,metal);
    `,
    light: `
      // The broad satin reflection follows the garment folds. The relief
      // breaks up its narrower core and changes the thread direction locally.
      vec3 eye = normalize(vViewPosition);
      vec3 R = reflect(-eye,normal);
      vec3 N = normalize(nonPerturbedNormal+drape*panelFront);
      vec3 smoothR = reflect(-eye,N);
      float softBand = smoothR.y-0.78+0.23*smoothR.x;
      float fineBand = R.y-0.78+0.23*R.x;
      float reflectionBand = 0.22*exp(-19.0*softBand*softBand)+0.85*exp(-117.0*fineBand*fineBand);
      float face = smoothstep(-0.05,0.46,N.z);
      float rim = pow(1.0-clamp(dot(eye,N),0.0,1.0),2.0);
      float sideLight = exp(-26.0*pow2(abs(R.x)-0.855)-3.1*pow2(R.y-0.26));
      float satinLift = 0.15+0.61*petal-1.16*stitches;
      float sheen = reflectionBand*(0.93-0.61*recess)*face + (0.34+0.33*sleeve)*sideLight + 1.06*rim;
      // Two gently tapered satin bands turn across the panel instead of
      // following individual petals. Their position shifts with the view.
      float shift = 0.036*eye.y + 0.015*eye.x + 0.0028*sin(42.0*cut.x+7.0*cut.y);
      float ridge = (crossFold + 0.542 + shift + 0.009*sin(26.0*cut.x+0.5))/0.013;
      float second = (crossFold + 0.640 + shift - 0.015*sin(18.0*cut.x))/0.012;
      float falloff = (1.0-sleeve)*gather;
      float sweep = (exp(-ridge*ridge)*(1.0-smoothstep(-0.15,0.22,cut.x))
                  + 0.62*exp(-second*second)*smoothstep(-0.26,0.06,cut.x))*falloff;
      float grazing = pow(1.0-clamp(dot(eye,normal),0.0,1.0),1.65);
      float cuffFlash = exp(-192.0*pow2(abs(R.x)-0.68))*sleeve;
      float pattern = clamp(1.0-1.3*stitches,0.56,1.36);
      float filament = exp(-155.0*pow2(R.y+0.31*R.x-0.58));
      sheen += (0.63*filament+0.49*exp(-142.0*pow2(R.y-0.97)))*pattern;
      sheen += (0.55+0.86*max(0.0,normal.z))*sweep + 0.84*cuffFlash + 0.75*grazing;
      vec3 lightTint = mix(vec3(1.0,0.46,0.22),vec3(1.0,0.76,0.58),smoothstep(0.09,0.90,sheen));
      // A narrow satin lobe breaks across the changing grain of the silk.
      float twist = (R.x-smoothR.x)*0.82 + (R.y-smoothR.y)*1.41;
      float streak = exp(-pow2(2.05*ridge+twist))*smoothstep(0.01,0.93,sweep);
      float edgeSheen = exp(-pow2(2.14*second+twist))*falloff;
      float wrap = exp(-pow2((side-0.471-0.33*(-cut.y-0.461)+shift)/0.014));
      float crest = exp(-pow2(14.0*(R.y-0.905+0.11*R.x)));
      float gleam = (1.5*streak + 0.60*edgeSheen + 1.18*wrap + 0.84*crest)
                  * clamp(1.0-3.4*stitches,0.21,1.74);
      float contact = 0.36*exp(-pow2(0.69*ridge+1.54))*falloff;
      outgoingLight -= contact*totalDiffuse;
      outgoingLight -= (totalDiffuse+totalSpecular)*clamp(0.48*stitches,-0.12,0.16)*(1.0-fish);
      outgoingLight *= 1.0-0.18*fish;
      float pleatRim = exp(-pow2((cuff-0.298+0.006*R.x)/0.006))*sleeve;
      float glancing = exp(-pow2(18.0*(R.x+0.29*R.y-0.71)))*smoothstep(0.18,0.54,-cut.y);
      vec3 silkLight = lightTint*sheen*satinLift + vec3(1.0,0.70,0.46)*(gleam+0.68*pleatRim+0.38*glancing);
      silkLight *= max(0.0,1.0+0.24*twill*(1.0-0.76*peony)*(0.4+0.6*silkField)-0.27*line*visibility);
      outgoingLight += silkLight*occlusion*(1.0-0.99*fish)*(1.0-0.89*foil);

      // A soft reflection follows the broad folds. A thinner flash follows
      // the embossed lip. Neither modulates the hem or the outfit reveal.
      vec3 specDir = mix(smoothR,R,0.46);
      float shiftLight = 0.065*sin(0.62*uOutfitTime);
      float reflection = specDir.x + 0.41*specDir.y - 0.27 + shiftLight;
      float trim = exp(-42.0*pow2(reflection)) + 0.85*exp(-84.0*pow2(specDir.y-0.35*specDir.x-0.56-shiftLight));
      float flash = exp(-220.0*pow2(reflection))*smoothstep(0.15,0.74,leaf);
      vec3 gilding = vec3(1.0,0.44,0.11)*(0.094+1.35*trim)
                   + vec3(1.0,0.83,0.49)*1.67*flash;
      outgoingLight += foil*occlusion*gilding;
    `
  });
}

// The GLB contains separate threads and bead shells packed into shared meshes.
// Connect copies at UV seams before identifying each piece by its bounds.
function parts(geo) {
  const p=geo.attributes.position, tri=geo.index.array;
  const ids = new Map(), parents = new Uint32Array(p.count);
  function root(i) {
    while (parents[i] !== i) i = parents[i] = parents[parents[i]];
    return i;
  }
  for(let i=0;i<p.count;i++) {
    const key=p.getX(i)+','+p.getY(i)+','+p.getZ(i);
    if(!ids.has(key)) ids.set(key,i);
    parents[i]=ids.get(key);
  }
  for(let i=0;i<tri.length;i+=3) {
    const a=root(tri[i]);
    parents[root(tri[i+1])]=a;
    parents[root(tri[i+2])]=a;
  }
  const groups=new Map(), point=new THREE.Vector3();
  for(let i=0;i<p.count;i++) {
    const k=root(i);
    if (!groups.has(k)) groups.set(k,{indices:[],box:new THREE.Box3()});
    const group=groups.get(k);
    group.indices.push(i);
    group.box.expandByPoint(point.fromBufferAttribute(p,i));
  }
  return [...groups.values()];
}

// Interpolate a curved edge through the authored endpoint normals. The knot
// is only a few hundred triangles and otherwise facets at portrait zoom.
function softenKnot(geo) {
  const a=geo.attributes;
  const point=[], norm=[], bead=[];
  for(let i=0;i<a.position.count;i++){
    point.push(new THREE.Vector3().fromBufferAttribute(a.position,i));
    norm.push(new THREE.Vector3().fromBufferAttribute(a.normal,i));
  }
  for(const {indices,box} of parts(geo)) {
    const lacquer = box.max.x-box.min.x < 0.06;
    for(const i of indices) bead[i]=+lacquer;
  }
  const indices=geo.index.array;
  const edges=new Map(), next=[];
  function split(i,j) {
    const key=Math.min(i,j)*65536+Math.max(i,j);
    if(edges.has(key)) return edges.get(key);
    const index=point.length;
    const d=point[j].clone().sub(point[i]);
    const mid=point[i].clone().lerp(point[j],0.5);
    mid.addScaledVector(norm[i],-0.125*d.dot(norm[i]));
    mid.addScaledVector(norm[j], 0.125*d.dot(norm[j]));
    point.push(mid);
    norm.push(norm[i].clone().add(norm[j]).normalize());
    bead.push(bead[i]);
    edges.set(key,index);
    return index;
  }
  for(let i=0;i<indices.length;i+=3) {
    const a=indices[i],b=indices[i+1],c=indices[i+2];
    const u=split(a,b),v=split(b,c),w=split(c,a);
    next.push(a,u,w, u,b,v, w,v,c, u,v,w);
  }
  const out=new THREE.BufferGeometry().setFromPoints(point);
  out.setAttribute('normal',new THREE.Float32BufferAttribute(norm.flatMap(n=>n.toArray()),3));
  out.setAttribute('lacquer',new THREE.Float32BufferAttribute(bead,1));
  out.setIndex(next);
  return out;
}

function frogKnot(mesh) {
  mesh.geometry=softenKnot(mesh.geometry);
  const mat = new THREE.MeshPhysicalMaterial({
    name: mesh.material.name, color:0xb61818, roughness:0.39, clearcoat:0.38,
    clearcoatRoughness:0.16, envMapIntensity:0.57,
    sheen:0.26,sheenColor:0xff582c,sheenRoughness:0.53
  });
  return finish(mat,'silk-knot',{
    vertex:'attribute float lacquer; varying float vLacquer;',
    data:'vLacquer=lacquer;',
    color:`
      vec3 p = vCraftPos * 1000.0;
      vec2 knot = vec2(abs(p.x-6.0), p.y+319.0);
      float upper = smoothstep(-3.0,4.0,knot.y);
      vec2 loop = vec2(knot.x-mix(21.0,23.9,upper),knot.y-mix(-16.7,18.5,upper));
      float r = length(loop);
      float angle = atan(loop.y,loop.x);
      float fade = smoothstep(6.0,13.0,knot.x) * smoothstep(2.0,6.0,abs(knot.y));
      float phase = angle*27.0 + (r-14.0)*1.22;
      float twist = threadWave(phase)*fade;
      float ply = threadWave(phase*3.0+0.75*sin(phase))*fade;
      float beadCloud = accSmoothNoise(p.xy*0.21+p.z*0.07);
      float behind = smoothstep(7.5,17.0,length(vec2(knot.x,knot.y+3.0)));
      vec3 dyed = vec3(0.39,0.005,0.009)*(0.65+0.35*behind)*(1.0+0.16*twist+0.09*ply);
      vec3 redLacquer = vec3(0.37,0.005,0.005)*(0.74+0.39*beadCloud);
      diffuseColor.rgb = mix(dyed,redLacquer,vLacquer);
    `,
    roughness:'roughnessFactor=mix(0.46-0.048*twist,0.225,vLacquer);',
    physicalPatch:`
      material.clearcoat *= vLacquer;
      material.specularColor *= mix(0.46,0.87,vLacquer);
    `,
    normal:`
      vec2 loom = vec2(loop.x*sign(p.x-6.0),loop.y)/max(1.0,r);
      vec3 bias = (viewMatrix*vec4(loom,0.,0.)).xyz;
      float ridge = threadWave(phase-1.571)*fade*(1.0-vLacquer);
      normal = normalize(normal+(bias-normal*dot(normal,bias))*ridge*0.15);
    `,
    light:`
      float polished = clamp(dot(normal,normalize(vViewPosition)),0.0,1.0);
      outgoingLight += vLacquer*vec3(0.19,0.012,0.004)*pow(1.0-polished,1.7);
    `
  });
}

function cord(mesh, bright) {
  const mat = physical(mesh.material);
  mat.sheen = 0.48;
  mat.sheenRoughness = 0.44;
  mat.sheenColor.set(0xff6746);
  mat.color.set(bright ? 0xd42b1c : 0x9e0911);
  mat.roughness = bright ? 0.36 : 0.445;
  mat.metalness = 0;
  mat.envMapIntensity = 0.52;
  mat.specularIntensity = 0.70;
  return finish(mat,'silk-cord',{
    color:`
      vec3 coil = vCraftPos*1000.0;
      float dye = accSmoothNoise(vec2(coil.x-coil.z,coil.y)*0.42);
      diffuseColor.rgb *= 0.89+0.21*dye;
    `,
    roughness:'roughnessFactor += (dye-0.5)*0.064;',
    light:`
      vec3 Vc = normalize(vViewPosition);
      vec3 Hc = normalize(Vc+vec3(0.42,0.60,0.68));
      float wrap = pow(1.0-clamp(dot(Vc,normal),0.0,1.0),2.1);
      float gloss = pow(max(0.0,dot(Hc,normal)),12.0);
      outgoingLight += vec3(1.0,0.32,0.17)*(0.069*gloss+0.06*wrap);
    `
  });
}


// Thin tubes resolve to isolated pixels at portrait distance. Fit a ribbon
// through each exported thread and integrate its width in screen space.
// All positions stay in the original swinging earring's local frame.
function tassel(mesh) {
  const geo = mesh.geometry, p = geo.attributes.position;
  const V = THREE.Vector3;
  const center = new THREE.Box3().setFromBufferAttribute(p).getCenter(new V());
  const coords=[], normals=[], indices=[], silk=[], axis=[];
  const strands = parts(geo).sort((a,b)=>a.box.max.z-b.box.max.z);
  for (const {box,indices: ids} of strands) {
    const length = box.max.y-box.min.y;
    if (length<0.001) continue;
    const mid = box.getCenter(new V());
    const shade = 0.5+0.5*Math.sin(8329*mid.x+5162*mid.z);
    // Small hanks of silk, fuller through the body and slightly parted at the ends.
    const radius = 0.00054+0.00020*shade;
    const path=[];
    for (let j=0;j<=5;j++) {
      const y=box.max.y-length*j/5;
      const point=new V();
      let sum=0;
      for (const i of ids) {
        const distance=(p.getY(i)-y)/length;
        const weight=1/Math.pow(0.003+distance*distance,2);
        point.x+=weight*p.getX(i);
        point.z+=weight*p.getZ(i);
        sum+=weight;
      }
      point.divideScalar(sum);
      const spread = 1 + 0.13*THREE.MathUtils.smoothstep(j/5,0,0.86);
      point.x = center.x + (point.x-center.x)*spread;
      point.z = center.z + (point.z-center.z)*spread;
      const arc = Math.sin(Math.PI*j/5)*j/5;
      point.x += 0.0025*arc*Math.sin(209*mid.z+121*mid.x);
      point.z += 0.0020*arc*Math.cos(178*mid.x);
      point.y=y;
      path.push(point);
    }
    for (let j=0;j<path.length;j++) {
      const point=path[j], t=j/5, k=coords.length/3;
      const dir=path[Math.max(0,j-1)].clone().sub(path[Math.min(5,j+1)]).normalize();
      const face=new V(point.x-center.x,0.0015,point.z-center.z).normalize();
      const across = new V(dir.y,-dir.x,0).normalize();
      for (const side of [-1,1]) {
        const pos=point.clone().addScaledVector(across,radius*side);
        coords.push(pos.x,pos.y,pos.z);
        normals.push(face.x,face.y,face.z);
        axis.push(dir.x,dir.y,dir.z);
        silk.push(t,shade,side,radius);
      }
      if (j) indices.push(k-2,k,k-1,k-1,k,k+1);
    }
  }
  const ribbon = new THREE.BufferGeometry();
  ribbon.setAttribute('position',new THREE.Float32BufferAttribute(coords,3));
  ribbon.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));
  ribbon.setAttribute('filament',new THREE.Float32BufferAttribute(silk,4));
  ribbon.setAttribute('silkAxis',new THREE.Float32BufferAttribute(axis,3));
  ribbon.setIndex(indices);
  mesh.geometry=ribbon;
  const heightPx = { value: 1 };
  mesh.onBeforeRender = renderer => { heightPx.value=renderer.domElement.height; };
  const mat = physical(mesh.material);
  mat.roughness=0.53;
  mat.specularIntensity=0.18;
  mat.envMapIntensity=0.34;
  mat.side=THREE.DoubleSide;
  mat.forceSinglePass=true;
  mat.transparent=true;
  mat.depthWrite=false;
  return finish(mat,'tassel',{
    uniforms:{ heightPx },
    vertex:'attribute vec4 filament; attribute vec3 silkAxis; varying vec4 vThread; varying vec3 vSilkDir; uniform float heightPx;',
    data:`
      vThread = filament;
      vSilkDir = normalMatrix * mat3(skinMatrix) * silkAxis;
    `,
    project:`
      float pixel = max(1e-7,-2.0*mvPosition.z/(projectionMatrix[1][1]*heightPx));
      vec2 across = normalize(vec2(vSilkDir.y,-vSilkDir.x));
      mvPosition.xy += across*(0.76*pixel*filament.z);
      gl_Position = projectionMatrix*mvPosition;
      vThread.w = filament.w*length(modelViewMatrix[0].xyz)/pixel;
      vThread.z = filament.z*(vThread.w+0.76);
    `,
    color:`
      float along = vThread.x;
      float tint = vThread.y;
      float endLight = smoothstep(0.72,1.0,along);
      float capShade = smoothstep(0.015,0.19,along);
      float width = vThread.w*(1.0-0.35*endLight);
      float coverage = smoothstep(-0.74,0.74,width-vThread.z)-smoothstep(-0.74,0.74,-width-vThread.z);
      diffuseColor.a *= coverage*(1.0-smoothstep(0.89,1.0,along));
      if(diffuseColor.a < 0.004) discard;
      vec3 red = mix(vec3(0.30,0.004,0.007),vec3(0.63,0.018,0.012),tint);
      diffuseColor.rgb = red*(0.47+0.53*capShade)*(1.0-0.16*endLight);
    `,
    normal:`
      vec3 Vt = normalize(vViewPosition);
      vec3 bundle = normalize(vNormal);
      vec3 Tt = normalize(vSilkDir);
      normal = normalize(bundle+Vt*1.38);
    `,
    light:`
      vec3 Ht = normalize(Vt + vec3(0.48,0.52,0.70));
      float tilt = dot(Ht,Tt)-0.27+0.06*(tint-0.5);
      float filamentLight = exp(-32.0*tilt*tilt)*smoothstep(-0.2,0.95,dot(bundle,Ht));
      outgoingLight += vec3(1.0,0.26,0.12)*(0.052+0.12*tint)*filamentLight*capShade*(1.0-0.72*endLight);
    `
  });
}

export function ornamentFinish(mesh, fabric) {
  const base=mesh.material, name=base.name;
  if(name==='Gufeng_BunOpenwork') return goldLattice(mesh);
  if(name==='Gufeng_Brocade') return brocade(mesh, fabric);
  if(name==='Gufeng_Knot') return frogKnot(mesh);
  if(name.includes('vermilion silk')) return tassel(mesh);
  if(/三股蚕丝|丝线高光/.test(name)) return cord(mesh,name.includes('丝线高光'));
  return null;
}
