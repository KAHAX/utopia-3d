import * as THREE from 'three';
import { springWave } from './gufeng-spring.js';

// The four film palettes (cobalt, winter teal, lacquer and peach).
// Use the same radial coordinate and the same envelopes as the photo studio.
const layers = springWave + `
  uniform float uChristmasBg, uKitsuneBg, uGufengBg, uTime, uIntensity;
  vec4 costumesAt(vec2 uv, out float edge) {
    vec3 a = vec3(uChristmasBg,uKitsuneBg,uGufengBg);
    // The costume masks are spatially constant outside a reveal. Skip
    // three radial distances and six exponentials for stationary skies.
    if (!any(greaterThan(a*(1.-a),vec3(0.)))) {
      edge=0.;
      return vec4(max(0.,1.-dot(a,vec3(1.))),a);
    }
    vec3 d = vec3(waveDistance(uv,a.x,uWaveSides.x),
                  waveDistance(uv,a.y,uWaveSides.y),
                  waveDistance(uv,a.z,uWaveSides.z));
    vec3 w = vec3(waveCover(d.x,a.x),waveCover(d.y,a.y),waveCover(d.z,a.z));
    vec3 ring = d*.5*length(vec2(uAspect,1.));
    vec3 light = smoothstep(vec3(.025),vec3(.25),min(a,1.-a)) *
                 (exp(-ring*ring*9600.)*.46+exp(-ring*ring*274.)*.16);
    edge = max(light.x,max(light.y,light.z));
    float sum = dot(w,vec3(1.));
    return vec4(max(0.,1.-sum),w/max(1.,sum));
  }`;

const sky = layers + `
  varying vec2 screen;
  float mist(vec2 q) {return exp(-dot(q,q));}
  float ray(float d, float width) {return exp(-abs(d)/max(.0002,width));}
  vec3 winter(vec2 p, float t) {
    vec3 c = mix(vec3(.012,.223,.322),vec3(.058,.569,.424),1.-screen.y);
    c += vec3(.08,.34,.31)*mist((p-vec2(-.25,.10))*vec2(1.98,2.5));
    c += vec3(.15,.21,.35)*mist((p-vec2(.34,-.24))*vec2(2.8,2.9));
    c += vec3(.32,.16,.045)*mist((p-vec2(.48+.02*cos(t),.15))*vec2(3.1,4.));
    return c;
  }
  vec3 seraph(vec2 p, float t) {
    float l = screen.y-.23*p.x;
    vec3 c = mix(vec3(.141,.424,.925),vec3(.092,.116,.663),clamp(l,0.,1.));
    c += vec3(.104,.205,.231)*mist(p*vec2(1.8,1.72));
    float d = p.y-p.x+.022*sin(t*.78);
    float beam = ray(d+.017,.029)*.30 + ray(d-.14,.058)*.29 + ray(d-.165,.009)*.14;
    c += vec3(.20,.59,.69)*beam*smoothstep(-.41,.37,p.y);
    vec2 axis=mat2(.79,-.613,.613,.79)*(p-vec2(.012,.062));
    float orbit=length(axis*vec2(1.,2.78))-.577-.012*cos(t*.74);
    c += vec3(.46,.87,1.)*(ray(orbit,.00137)*.272+ray(orbit-.009,.00083)*.158)
         *smoothstep(-.09,.23,p.y);
    return c;
  }
  vec3 kitsune(vec2 p,float t) {
    vec3 c=mix(vec3(.26,.035,.16),vec3(.85,.094,.265),1.-screen.y);
    vec2 q=p-vec2(.018*cos(t*.5),.025+.012*sin(t*.74));
    float r=length(q),radius=.342+.008*sin(t*.78);
    float d=r-radius, a=atan(q.y,q.x)-.21*t;
    c=mix(c,vec3(.094,.038,.21),.56*(1.-smoothstep(-.017,.008,d)));
    float gleam=pow(max(.0,.5+.5*cos(a*2.0)),11.);
    c+=vec3(.94,.38,.19)*ray(d,.041)*(.18+.24*gleam);
    c+=vec3(1.,.69,.40)*(ray(d,.00162)*(.66+.33*gleam)+ray(d+.007,.00091)*.41);
    c+=vec3(.46,.12,.04)*mist((p-vec2(-.49,-.18))*vec2(2.46,3.2));
    return c;
  }
  vec3 blossom(vec2 p,float t) {
    vec3 c=mix(vec3(.386,.114,.498),vec3(.96,.49,.59),1.-screen.y);
    c+=vec3(.31,.12,.073)*mist((p-vec2(.35,-.11))*vec2(2.5,2.));
    c+=vec3(.23,.12,.23)*mist((p-vec2(-.38,.16))*vec2(2.32,2.7));
    float a=p.y-.454*p.x+.244*p.x*p.x-.025*sin(4.*p.x+t*.54);
    float b=a-.29-.156*sin(2.46*p.x-.8);
    float h=a+.16+.072*cos(6.*p.x+t*.32);
    float veil=ray(b,.016)*.19+ray(h,.039)*.16;
    float filament=ray(b-.009,.0013)*.56+ray(b+.004,.00085)*.39+
                   ray(h+.025,.0011)*.46+ray(h-.012,.002)*.31;
    float pulse=.45+.41*sin(8.*p.x-t*.87);
    c+=vec3(1.,.8,.4)*(filament*pulse+veil)*smoothstep(.04,.29,abs(p.x));
    return c;
  }
  void main() {
    vec2 p=(screen-.5)*vec2(uAspect,1.);
    float edge;
    vec4 mix4=costumesAt(screen,edge);
    vec3 col=vec3(0.);
    if(mix4.x>.0001)col+=seraph(p,uTime)*mix4.x;
    if(mix4.y>.0001)col+=winter(p,uTime)*mix4.y;
    if(mix4.z>.0001)col+=kitsune(p,uTime)*mix4.z;
    if(mix4.w>.0001)col+=blossom(p,uTime)*mix4.w;
    col*=1.-.17*smoothstep(.15,.79,length(screen-.5));
    col+=edge*vec3(.93,.98,1.);
    gl_FragColor=vec4(pow(max(col,vec3(0.)),vec3(2.2)),1.);
  }`;

const pointData = `
  varying vec3 item;
  varying vec4 turn;   // orientation and local highlight offset
  varying vec4 sprite; // centre, base radius in pixels, local shape radius
  varying vec3 sheen;  // incident light, half length, scale
  const float sector=1.04719755;
  const float armEnd=.71;
  const float branchWidth=.047;
  bool isShard(float t) {return t>.59 && t<.87;}
  bool isCrystal(float t) {return t>.69 && t<.87;}
`;

// One point batch with a separate clock, velocity and size per particle.
// Height-based sizing and metric rotations keep snow and glints round at any aspect.
const particles = layers + `
  uniform vec2 celSize;
  attribute vec2 phase;
` + pointData + `
  void main() {
    float style=phase.x;
    float size=position.z;
    float time=uTime*(.48+.68*size);
    float spin=phase.y*6.28318;
    vec2 velocity=vec2(.046,.046);
    float radius=.020;
    if(style==1.) {velocity=vec2(.018,-.082);radius=.030;}
    if(style==2.) {velocity=vec2(.006,.027);radius=.046;}
    if(style==3.) {velocity=vec2(.062,-.059);radius=.033;}
    vec2 drift=(velocity*time+vec2(.021*sin(time*.96+spin),.01*cos(time*.72+spin*4.)));
    vec2 span=vec2(1.16,1.2);
    vec2 uv=fract(position.xy+drift/vec2(uAspect,1.)/span)*span+.5-.5*span;
    float edge;
    vec4 w=costumesAt(uv,edge);
    float cover=w[int(style)]*min(1.36,uIntensity);
    if(cover<.002) {
      gl_Position=vec4(2.,2.,2.,1.);
      gl_PointSize=1.;
      return;
    }
    // Separate the slower optical pulse from the original drift and spin.
    // Signed phase is zero at the crest and wraps only at minimum light.
    float seed=fract(dot(position.xy,vec2(17.371,43.719)));
    const float rate=.21;
    float phaseToPeak=fract(time*rate+seed+.25)-.5;
    float sparkle=pow(.5+.5*cos(phaseToPeak*6.28318531),6.);
    float rotation=style==3. ? .68 : .38;
    float angle=spin+time*rotation;
    float type=phase.y;
    bool defocused=style==1. && type<.28;
    if(defocused)radius=.083;
    // Wider views have more motes. Only their most reflective facets
    // reach the peak together. Defocused bokeh never casts a hard streak.
    // Give the larger, pale snow crystals and petals room to show the
    // fine line beyond their silhouette without bleaching their centre.
    bool pale=style==1. || style==3.;
    bool petal=style==3. && type<.61;
    float wide=smoothstep(.70,1.70,uAspect)*(pale ? .74 : 1.);
    float light=smoothstep(.31+.20*wide,.995,sparkle)*
                smoothstep(.29+.35*wide,.935,size);
    if(petal)light*=.86;
    if(defocused || light<=.004)light=0.;
    float unit=clamp(celSize.y/1050.,.66,1.92);
    float reach=fract(dot(position.yx,vec2(23.67,13.04)));
    float halfLength=(7.+size*(40.+22.*reach))*sqrt(light)*unit*(pale ? 1.16 : 1.);
    float base=max(2.,.5*celSize.y*radius*(.29+.84*size*size));
    // The same contour drives the pigment and its specular highlight.
    // Half a pixel places the anchor in the antialiased boundary.
    float contour=style==0. ? (isShard(type) ? .155 : .138) :
                  style==1. ? .14 : style==2. ? .078 : .102;
    vec2 cs=vec2(cos(angle),sin(angle));
    vec2 anchor=vec2(0.);
    if(light>0.) {
      if(style==1. && isCrystal(type)) {
        // Choose the tip facing the key light at the peak. Lock that arm
        // for the whole pulse, including when it rotates past a neighbour.
        float atPeak=angle-phaseToPeak*(rotation/rate);
        float tip=angle+sector*round((2.35619449-atPeak)/sector);
        anchor=vec2(cos(tip),sin(tip))*((armEnd+branchWidth)*base+.35);
      } else if(petal) {
        vec2 ridge=vec2(-.13/(1.06+1.6*abs(cs.x)),-.46);
        anchor=mat2(cs.x,-cs.y,cs.y,cs.x)*ridge*base;
        anchor.y=-anchor.y;
      } else {
        // Tangent to the upper-left edge of the luminous bead or shard.
        anchor=vec2(-.70710678,.70710678)*max(1.,contour*base+.55);
      }
    }
    float padding=max(abs(anchor.x),abs(anchor.y));
    float bounds=max(.74*halfLength+2.*unit,22.*unit);
    gl_PointSize=2.*(light>0. ? max(base,bounds+padding) : base);
    sprite=vec4(uv*celSize,base,contour);
    sheen=vec3(light,halfLength,unit);
    gl_Position=vec4(uv*2.-1.,.9999,1.);
    item=vec3(style,type,cover*(.55+.44*size));
    turn=vec4(cs,anchor);
  }`;

const flecks = pointData + `
  float soft(float d,float w) {return 1.-smoothstep(w,w+max(fwidth(d),.003),d);}
  vec4 pigment(vec2 p,float r) {
    if(r>1.)return vec4(0.);
    float kind=item.x, pattern=item.y;
    vec2 u=mat2(turn.x,turn.y,-turn.y,turn.x)*p;
    vec3 color=vec3(.92,.983,1.);
    float a=0.;
    if(kind==0.) {
      vec2 q=abs(mat2(.7071,-.7071,.7071,.7071)*p);
      float chip=soft(isShard(pattern) ? q.x+q.y*.325 : r,sprite.w);
      a=.58*chip+.24*exp(-r*r*6.);
      color=mix(vec3(.39,.71,1.),color,chip);
    } else if(kind==1.) {
      if(pattern<.28) {
        a=.23*exp(-r*r*4.);
        color=pattern<.071?vec3(1.,.61,.25):vec3(.48,.91,1.);
      } else if(isCrystal(pattern)) {
        float theta=abs(mod(atan(u.y,u.x)+.5*sector,sector)-.5*sector);
        vec2 arm=r*vec2(cos(theta),sin(theta));
        float branch=min(abs(arm.y-(arm.x-.34)),abs(arm.y-(arm.x-.15))+.02);
        float d=min(max(arm.y,arm.x-armEnd),max(branch,arm.y-.147));
        a=soft(d,branchWidth)+.43*exp(-r*r*4.);
      } else a=soft(r,sprite.w)+.64*exp(-r*r*7.);
    } else if(kind==2.) {
      float bead=soft(r,sprite.w);
      a=bead+.46*(exp(-r*r*6.)*.53+exp(-r*r*34.));
      color=mix(vec3(1.,.33,.045),vec3(1.,.95,.56),bead);
    } else if(pattern<.61) {
      u.x*=1.06+1.6*abs(turn.x);
      u.y+=.09;
      float petal=length(u*vec2(1.+.37*u.y,.79))+.19*exp(-abs(u.x)*10.)*max(0.,-u.y);
      a=soft(petal,.567)+.2*exp(-r*r*4.);
      color=mix(vec3(1.,.29,.47),vec3(1.,.93,.88),clamp(.57-.74*u.y-.28*u.x,0.,1.));
      color+=.13*exp(-abs(u.x+.15*u.y)*21.);
    } else {
      a=soft(r,sprite.w)+.5*exp(-r*r*7.);
      color=vec3(1.,.94,.57);
    }
    float opacity=min(.98,a*item.z);
    return vec4(color*opacity,opacity);
  }
  void main() {
    // In framebuffer pixels a moving sparkle stays pinned to its source
    // as the sprite expands, even at a fractional device pixel ratio.
    vec2 offset=gl_FragCoord.xy-sprite.xy;
    vec2 p=vec2(offset.x,-offset.y)/sprite.z;
    float r=length(p);
    if(r>1. && sheen.x==0.)discard;
    vec4 fleck=pigment(p,r);
    if(sheen.x>0.) {
      // Keep the bead and snowflake centres steady even where the soft
      // diffraction halo would otherwise wash across the whole particle.
      float radius2=max(1.,dot(turn.zw,turn.zw));
      float rim=smoothstep(max(.5,.04*radius2),.81*radius2,dot(offset,offset));
      offset-=turn.zw;
      vec2 q=offset/sheen.z;
      float d2=dot(q,q);
      float along=abs(offset.x+offset.y)*.70710678;
      float across=abs(offset.x-offset.y)*.70710678;
      float t=along/max(1.,sheen.y);
      float taper=1.-smoothstep(0.,1.,t);
      float width=.41+.57*taper*sheen.z;
      float blade=exp2(-1.8*across*across/(width*width))*taper*taper;
      float veil=exp2(-.23*across*across/(sheen.z*sheen.z))*taper*taper;
      // An icy or champagne penumbra with one white diffraction streak.
      vec3 tint=item.x<1.5 ? vec3(.34,.77,1.) : vec3(1.,.58,.23);
      float halo=(.19*exp2(-.014*d2)+.56*exp2(-.14*d2))*(1.-smoothstep(220.,464.,d2));
      float hot=1.45*exp2(-.56*d2);
      fleck.rgb+=item.z*sheen.x*rim*(vec3(hot+1.04*blade)+tint*(halo+.16*veil));
    }
    gl_FragColor=fleck;
  }`;

export function inkSky(background, celSize) {
  const {uAspect,uWaveSides,uTime,uIntensity,uChristmasBg,uKitsuneBg,uGufengBg} = background.uniforms;
  const uniforms={uAspect,uWaveSides,uTime,uIntensity,uChristmasBg,uKitsuneBg,uGufengBg,celSize};
  const material = new THREE.ShaderMaterial({
    depthWrite:false,uniforms,
    vertexShader: 'varying vec2 screen; void main(){screen=uv;gl_Position=vec4(position.xy,1.,1.);}',
    fragmentShader: sky,
  });
  const geometry = new THREE.BufferGeometry();
  const pos=[], params=[];
  let seed=321201;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let i=0;i<560;i++) {
    for(let kind=0;kind<4;kind++) {
      if (kind!==1 && i%5===1) continue;
      pos.push(rand(),rand(),rand());
      params.push(kind,rand());
    }
  }
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  geometry.setAttribute('phase',new THREE.Float32BufferAttribute(params,2));
  const points=new THREE.Points(geometry,new THREE.ShaderMaterial({
    // Premultiplied colour lets the highlight add light without covering
    // the sky or requiring a second particle pass.
    uniforms,depthWrite:false,depthTest:true,transparent:true,premultipliedAlpha:true,
    vertexShader: particles, fragmentShader:flecks,
  }));
  points.frustumCulled=false;
  points.renderOrder=-8;
  points.visible=false;
  return {material,points, update(aspect, density){
    const portion=THREE.MathUtils.clamp(aspect*1.55,.72,2.64);
    const quality=.32+.68*density;
    geometry.setDrawRange(0,Math.floor(geometry.attributes.position.count*.338*portion*quality));
  }};
}

