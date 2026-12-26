import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// Adapt the film's depth / colour pen to a variable pixel budget.
// The normal path uses one ring of taps around each pixel. Keep the
// longer nib for silhouettes and lighter, interrupted marks on the hair.
const stroke = `
  varying vec2 st;
  uniform sampler2D image, depthMap, studio;
  uniform vec2 celSize, clipPlane, origin;
  uniform float progress, celSpring, inkScale, radius;
  uniform bool draft;
  vec3 displayRGB(vec3 c) { return pow(max(vec3(0.),c),vec3(.454545)); }
  float luma(vec3 c) { return dot(c,vec3(.262,.59,.148)); }
  float viewDepth(vec2 uv) {
    float nearZ=clipPlane.x,farZ=clipPlane.y;
    return nearZ*farZ/(farZ+(nearZ-farZ)*texture2D(depthMap,uv).r);
  }
  float isHair(float a) { return 1.-smoothstep(.065,.39,a); }
  vec3 inkAt(vec2 px) {
    vec4 here=texture2D(image,st);
    float z=viewDepth(st);
    vec3 color=displayRGB(here.rgb);
    if(z>8.) return color;
    float y=luma(color);
    float width=inkScale*(1.02-.19*smoothstep(.21,.91,y));
    float edge=0.,contrast=0.,detail=0.,strength=0.,nearHair=0.,samples=0.;
    vec3 avg=vec3(0.),silk=vec3(0.);
    float borderDist=.0;
    for(int j=0;j<4;j++) {
      if(draft && (j==1 || j==3)) continue;
      vec2 d=vec2(cos(.78539816*float(j)),sin(.78539816*float(j)))*px*width;
      float da=viewDepth(st+d)-z,db=viewDepth(st-d)-z;
      float delta=abs(clamp(da,-.045,.045)+clamp(db,-.045,.045));
      edge=max(edge,smoothstep(.006,.033,delta));
      borderDist=max(borderDist,max(abs(da),abs(db)));
      vec4 pa=texture2D(image,st+d),pb=texture2D(image,st-d);
      vec3 a=displayRGB(pa.rgb),b=displayRGB(pb.rgb);
      float ma=isHair(pa.a),mb=isHair(pb.a);
      nearHair+=ma+mb;
      silk+=ma*a+mb*b;
      avg+=a+b;
      samples+=2.;
      float light=luma(a+b);
      contrast=max(contrast,max(length(a-color),length(b-color)));
      detail=max(detail,smoothstep(.129,.51,length(a-b))*smoothstep(.0,.089,abs(light-2.*y)+.015));
      strength=max(strength,smoothstep(.061,.32,.5*light-y));
    }
    float hair=isHair(here.a);
    float lip=1.-smoothstep(.035,.21,abs(here.a-.50));
    float ring=nearHair/samples;
    float pen=max(.78*edge*smoothstep(.04,.225,contrast),detail*.455+strength*.218);
    float fading=1.-smoothstep(.076,.246,st.y);
    float hem=fading*(1.-smoothstep(.11,.42,contrast));
    float falloff=1.-hem*.956;
    vec3 tint=mix(vec3(.079,.069,.218),vec3(.372,.09,.206),
                    smoothstep(.0,.18,color.r-color.b));
    tint+=vec3(.08,.06,.087)*y;
    // Keep fine strokes in highlights but resolve isolated sub-pixel hair
    // cards into their neighbours before applying the ink.
    float coarse=1.-smoothstep(480.,1250.,celSize.y);
    float aa=smoothstep(.102,.56,contrast)*(.081+.134*coarse);
    vec3 paper=mix(color,avg/samples,.099+aa);
    if (hair>.01) {
      float perimeter=edge*(1.-smoothstep(.61,.954,ring))*smoothstep(.033,.196,contrast);
      float seam=smoothstep(.025,.089,borderDist)*edge;
      float hairInk=max(.51*perimeter,max(.19*seam,.123*detail));
      hairInk*=(.38+.62*smoothstep(.13,.56,ring))*(1.-.264*coarse);
      paper=mix(paper,avg/samples,hair*(1.-smoothstep(.015,.54,ring))*.65);
      pen=mix(pen,hairInk,hair);
      tint=mix(tint,mix(vec3(.267,.207,.569),vec3(.105,.086,.265),perimeter),hair);
      paper=mix(paper,silk/max(.001,nearHair),.23*hair*smoothstep(.02,.46,ring));
      falloff*=1.-.8*fading*celSpring;
    } else if (ring>0.) {
      float gap=smoothstep(.61,.96,ring);
      paper=mix(paper,silk/max(.001,nearHair),gap*.76);
      pen*=1.-.72*smoothstep(.0,.39,ring)-.27*gap;
    }
    // The mouth seam is painted by the skin material, not by a depth edge.
    pen*=falloff*(1.-.961*lip);
    pen*=mix(.74,1.,smoothstep(.18,.52,st.y));
    paper=mix(paper,min(paper,tint),pen);
    // Catch only HDR reflections and stretch them in physical pixels at 45°.
    if(!draft && y>.28) {
      float beam=0.,halo=0.;
      vec2 axis=px*.707107*inkScale;
      for(int k=-5;k<=5;k++){
        float i=float(k);
        vec2 off=axis*i*(1.28+abs(i)*.94);
        vec3 c=k==0 ? here.rgb : texture2D(image,st+off).rgb;
        float sparkle=smoothstep(1.125,1.925,luma(c))*exp(-abs(i)*.37);
        beam+=sparkle;
        halo+=sparkle*float(abs(k)<3);
      }
      paper+=vec3(1.,.956,.83)*beam*.121+vec3(.65,.81,1.)*halo*.046;
    }
    return mix(paper,vec3(luma(paper)),.025);
  }
  void main() {
    vec2 px=1./celSize;
    vec3 paper;
    if(progress>=1.) {
      paper=inkAt(px);
    } else {
      float d=length((st-origin)*celSize)/celSize.y-radius;
      if(d>=.026) {
        paper=texture2D(studio,st).rgb;
      } else {
        paper=inkAt(px);
        if(d>-.026) paper=mix(paper,texture2D(studio,st).rgb,smoothstep(-.026,.026,d));
      }
      float aa=max(.00138,px.y*1.35);
      float crown=exp(-abs(d)/aa)+.25*exp(-abs(d+.009)/aa);
      float halo=.26*exp(-abs(d)*69.);
      paper+=vec3(.66,.881,1.)*(crown+halo)*smoothstep(0.,.09,min(progress,1.-progress));
    }
    gl_FragColor=vec4(clamp(paper,0.,1.),1.);
  }`;

export function createInk(renderer, camera, shared) {
  const half = renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float');
  const plate = new THREE.WebGLRenderTarget(1,1,{
    type:half ? THREE.HalfFloatType : THREE.UnsignedByteType,
    depthTexture:new THREE.DepthTexture(1,1,THREE.UnsignedIntType),
    generateMipmaps:false,
  });
  const u={
    image:{value:plate.texture},depthMap:{value:plate.depthTexture},studio:{value:null},
    celSize:shared.celSize, celSpring:shared.celSpring, progress:{value:1},radius:{value:0},
    origin:{value:new THREE.Vector2(.5,.53)},clipPlane:{value:new THREE.Vector2(camera.near,camera.far)},
    draft:{value:false},inkScale:{value:1},
  };
  const paper = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms:u, depthWrite:false,depthTest:false,toneMapped:false,
    vertexShader:'varying vec2 st; void main(){st=uv; gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:stroke,
  }));
  return {
    plate, material:paper.material,
    size(width,height,draft,progress=1) {
      plate.setSize(width,height);
      shared.celSize.value.set(width,height);
      u.inkScale.value=THREE.MathUtils.clamp(height/1280,.84,1.85);
      u.draft.value=draft;
      // During the wipe only the expanding disc needs the cel scene.
      // Keep a guard band for the blended edge and the longest glint tap.
      plate.scissorTest=progress<1;
      if(plate.scissorTest) {
        const {x,y}=u.origin.value;
        const far=Math.hypot(Math.max(x,1-x)*width,Math.max(y,1-y)*height);
        const r=progress*(far+.174*height)-.087*height;
        u.radius.value=r/height;
        const pad=Math.max(1,r+.026*height+23*u.inkScale.value+2);
        const left=Math.max(0,Math.floor(x*width-pad));
        const bottom=Math.max(0,Math.floor(y*height-pad));
        const right=Math.min(width,Math.ceil(x*width+pad));
        const top=Math.min(height,Math.ceil(y*height+pad));
        plate.scissor.set(left,bottom,right-left,top-bottom);
      }
    },
    snapshot(texture) {
      if (texture) {
        u.studio.value=texture;
        return;
      }
      const {width,height}=renderer.domElement;
      const tex=u.studio.value?.isFramebufferTexture ? u.studio.value : null;
      if(!tex || tex.image.width!==width || tex.image.height!==height) {
        tex?.dispose();
        u.studio.value=new THREE.FramebufferTexture(width,height);
      }
      renderer.copyFramebufferToTexture(u.studio.value);
    },
    draw(progress) {
      u.progress.value=progress;
      paper.render(renderer);
    },
    releasePhoto() {
      if(u.studio.value?.isFramebufferTexture) u.studio.value.dispose();
      u.studio.value=null;
    },
  };
}

