// UTOPIA • pigments from the V34 film, evaluated in view and bind space.
// RGB is linear in the render target. A spare coverage channel tells the
// contour pass where the opaque hair and the soft lip seam are.
const locks = `
 vec3 hp=vHairLocalPos;
 float az=atan(hp.x,hp.z+.016);
 float front=smoothstep(-.135,.253,hp.z);
 float side=abs(sin(az));
 float crown=smoothstep(.17,.494,hp.y);
 float fiber=clamp(vHairData.g,0.,1.);
 float strand=clamp(vHairData.b,0.,1.);
 float area=clamp(.48+.26*front+.16*crown-.089*side+.071*hp.x,0.,1.);
 float key=.39*area+.21*(NdotL*.5+.5)+.143*fiber+.085*strand+.172*clamp(lum,.6,1.14);
 float root=smoothstep(.438,.54,hp.y);
 float fringe=bell((hp.y-.185)/.081)*front;
 float ends=1.-smoothstep(-.091,.096,hp.y);
 key+=.032*(clamp(hp.y*2.,0.,1.)-.49)-.072*root-.046*fringe+.021*ends;
 float angle=sin(az*14.+hp.y*6.)+.43*cos(az*31.-hp.y*7.);
 float lock=clamp(.5+.33*angle,0.,1.);
 key+=.015*(lock-.5);
 // Three values, and a much narrower silk highlight. Separate sky and bounce
 // colours keep the white bob silver at every palette change.
 vec3 shadeColor=mix(vec3(.366,.375,.697),vec3(.568,.593,.884),celBand(.532,key,.043));
 vec3 sky0=mix(vec3(.735,.759,.988),vec3(.807,.721,.928),.48*airColor.r);
 vec3 ground=mix(vec3(.984,.723,.891),vec3(.45,.90,1.),airColor.b*.7);
 vec3 low=mix(shadeColor,sky0,celBand(.626,key,.023));
 vec3 high=mix(vec3(.797,.831,.981),vec3(1.,.926,.934),.275+.32*hp.x+.14*airColor.r);
 paint=mix(low,high,celBand(.754,key,.024));
 paint+=.046*(key-.68)+.022*(strand-.5);

 float easel=celBand(.61,-N.x-.12*N.y,.148)*(1.-.43*front);
 paint=mix(paint,ground,.14*easel+.091*ends);
 vec3 H=normalize(vec3(.51,.49,.72)+V0);
 float facingBand=clamp(dot(N,H),0.,1.);
 float brightLocks=celBand(.857,facingBand+.045*strand,.027)*celBand(.797,key,.063);
 paint+=vec3(.034,.028,.024)*brightLocks;
 // Specular line of action follows moving lock normals and the original scalp.
 float tilt=dot(N0,vec3(-.019,.012,.007))-.014*dot(V0,N0);
 float crest=hp.y+.052*side-.341+.017*NdotL+.0058*angle+tilt;
 float chisel=sin(39.*az+hp.y*5.3);
 float breakUp=celBand(.51,lock+.16*chisel+.113*(strand-.5),.136);
 float width=.0058+.016*lock+.003*chisel;
 float milk=archLight(crest,width);
 float softGlow=bell(crest/.04);
 float accent=archLight(crest+.031+.005*lock,.0024)*smoothstep(.50,.93,lock);
 float bandMask=smoothstep(.33,.79,front)*smoothstep(.14,.77,fiber)*(1.-root);
 float band=clamp(milk*(.16+.79*breakUp)+.21*softGlow+accent*.749,0.,1.)*bandMask;
 paint=mix(paint,vec3(1.,.998,.957),band);
 float gleam=archLight(dotTH1,.089)*smoothstep(.22,.84,fiber);
 paint=mix(paint,vec3(1.,.973,.99),gleam*.225);
 float upper=archLight(crest-.071,.0033+.009*lock)*smoothstep(.5,.77,lock)*bandMask;
 paint+=vec3(.051,.056,.068)*upper;
 float back=celBand(.53,N.x-.12*N.y,.035);
 float litEdge=smoothstep(.3,.74,abs(N.x))*celBand(.42,1.-facing0,.117);
 vec3 rimTint=mix(vec3(.741,.921,1.),vec3(1.,.887,.737),back);
 paint=mix(paint,rimTint,litEdge*(.15+.27*front));
 paint+=vec3(.084,.086,.108)*rim0*(.28+.59*front);
 paint+=vec3(.044,.021,.012)*bell((hp.y+.19)/.135);
 paint+=vec3(.017,.023,.033)*sweep;
 paint=mix(paint,printCol,.021);
 float cap=smoothstep(.39,.5,hp.y)*(1.-smoothstep(.53,.55,hp.y));
 vec3 moonShade=mix(vec3(.746,.744,.966),vec3(1.,.858,.836),airColor.r*.57);
 paint=mix(paint,moonShade,cap*.255);
 glint=.33*milk*breakUp*sweep*bandMask;

 #ifndef USE_TRANSMISSION
 if(IS_CORE)gl_FragColor.a=0.;
 #endif
`;
const prismEye=`
 vec2 ip=(vMapUv-.5)/.134;
 float r=length(ip);
 vec3 pale=vec3(.994,.967,1.)-vec3(.24,.242,.15)*celBand(.213,eN.y,.069);
 vec3 dark=vec3(.056,.034,.201),gem=vec3(.026,.455,1.),spark=vec3(.27,.986,1.);
 // Follow the live outfit fades, including an interrupted 3 ↔ 4.
 gem=mix(gem,vec3(1.,.008,.149),celFox);
 dark=mix(dark,vec3(.175,.012,.166),celFox);
 spark=mix(spark,vec3(1.,.651,.198),celFox);
 gem=mix(gem,vec3(.017,.661,.712),celSpring);
 dark=mix(dark,vec3(.048,.076,.273),celSpring);
 spark=mix(spark,vec3(1.,.918,.30),celSpring);
 float down=clamp(.51+.56*ip.y,0.,1.);
 float azimuth=atan(ip.y,ip.x);
 float edge=celBand(.89,r,.059);
 float caustic=bell((r-.681)/.182)*celBand(.093,ip.y,.243);
 float facetLine=.55+.3*sin(31.*azimuth+.7)+.15*sin(67.*azimuth);
 vec3 jewel=mix(dark,gem,celBand(.474,down,.19)*.83+.17*down);
 jewel=mix(jewel,spark,celBand(.719,down,.12)*.69);
 jewel+=vec3(.124,.137,.136)*(lum-.45)*1.36;
 jewel+=spark*caustic*(.41*facetLine+.08);
 jewel=mix(jewel,vec3(.8,.986,1.),.39*archLight(r-.482,.028)*down);
 jewel=mix(jewel,dark,edge);
 jewel=mix(jewel,dark*.546+vec3(.013,.009,.051)*down,1.-celBand(.336,r,.012));
 float glimmer=celGlint;
 vec2 kite=abs(mat2(.7071,.7071,-.7071,.7071)*(ip-vec2(-.18,-.104)));
 float facet=pow(kite.x,.61)+pow(kite.y*1.28,.61);
 jewel+=vec3(1.1,1.32,1.5)*glimmer*(1.-smoothstep(.43,.61,facet));
 vec2 a=ip-vec2(-.349,-.389);
 vec2 b=ip-vec2(.432,.421);
 jewel+=vec3(1.1)*archLight(length(a*vec2(.95,1.12)),.163);
 jewel+=vec3(.74,.87,1.)*archLight(length(b),.081);
 jewel+=vec3(.615,.743,1.)*archLight(length((a-vec2(.224,-.008))*vec2(.78,1.53)),.049);
 jewel+=vec3(.61,.84,.98)*(1.-celBand(.035,abs(b.x+b.y),.019))*bell(length(b)/.171);
 jewel+=vec3(.052,.093,.175)*bell((ip.y+.38)/.21)*bell(ip.x/.76);
 paint=mix(pale,jewel,1.-celBand(1.,r,.025));
 paint=mix(vec3(.225,.067,.14),paint,opening);

`;


// Shape-based bands in reflection space, with a separate diffuse map for the
// porcelain, embroidery, indigo silk and knitwear.
const costumes=`
 float point=.612*min(1.,lum)+.388*(light0*.5+.5);
 float ramps=.433+.257*celBand(.356,point,.026)+.206*celBand(.565,point,.021)+.149*celBand(.756,point,.029);
 vec3 base=vivid(printCol,1.34);
 vec3 refl=reflect(-V0,N0);
 float warmEdge=celBand(.52,N0.x-.17*N0.y,.07);
 float sideBox=dot(refl,normalize(vec3(.64,-.64,.439)));
 float line=abs(sideBox-.22-.12*sin(celTime*1.87));
 float skyspec=celBand(.36,refl.y+.22*refl.z,.07);
 float sparkBox=archLight(line,.043);
 float panel=archLight(line,.137);
 float warmInk=clamp((printCol.r-printCol.b)*3.3,0.,1.);
 vec3 hue=vivid(min(vec3(1.12),base),1.09);
 paint=mix(hue,hue*ramps/max(.441,lum)*.883,.668);
 paint=mix(paint,paint*vec3(.65,.66,.97)+vec3(.034,.018,.103),1.-celBand(.553,point,.018));
 paint+=vec3(.077,.071,.113)*rim0;
 if(IS_SNOW){
  float dyed=diffuseColor.g/max(.018,diffuseColor.r);
  float red=(1.-smoothstep(.22,.569,dyed))*celBand(.02,diffuseColor.r-diffuseColor.g,.015);
  float printed=celBand(.24,printCol.r-printCol.g,.1);
  red=mix(red,printed,.064);
  #ifdef CEL_IVORY
  red*=clamp(scarlet+.15*(1.-hatIvory),0.,1.);
 #endif
  vec3 scarlet=mix(vec3(.382,.016,.154),vec3(.769,.019,.155),celBand(.381,point,.03));
  scarlet=mix(scarlet,vec3(1.,.149,.174),celBand(.557,point,.019));
  scarlet+=vec3(.071,.042,.028)*celBand(.683,point,.018);
  vec3 fluff=mix(vec3(.682,.673,.905),vec3(1.,.967,.87),celBand(.619,point,.043));
  vec3 wool=mix(base,vec3(dot(base,vec3(.2126,.7152,.0722)))*vec3(1.,.993,1.034),.647*(1.-red));
  paint=mix(mix(fluff,scarlet,red),wool,.274);
  paint+=.08*rim0*vec3(1.,.856,.779);
 }
 if(IS_SILK){
   float blues=celBand(.043,printCol.b-printCol.r,.027);
   float wave=celBand(.41,point,.043);
   vec3 silk=mix(vec3(.068,.041,.224),vec3(.17,.187,.456),wave);
   silk=mix(silk,vec3(.365,.389,.737),celBand(.541,point,.018));
   paint=mix(paint,silk,.52*blues);
   paint+=vec3(.135,.214,.296)*blues*panel*(.23+.39*rim0);
 }
 if(IS_BROCADE){
   float fabric=1.-celBand(.351,printCol.r-printCol.g,.091);
   float fold=celBand(.59,point,.022);
   vec3 silk=mix(vec3(.771,.336,.344),vec3(.998,.738,.56),fold);
   silk=mix(silk,vec3(.984,.849,.737),celBand(.81,point,.047));
   float rose=mix(.164,.283,1.-fold);
   paint=mix(paint,silk,fabric*rose);

   vec3 woven=mix(vec3(.46,.202,.286),vec3(1.,.827,.722),celBand(.70,lum,.114));
   float sparkle=celBand(.724,point,.021)*panel;
   paint=mix(paint,woven,.218*fabric);
   paint*=vec3(.973,.943,.978)+vec3(.074,.085,.034)*celBand(.852,lum,.049);
   paint+=vec3(.094,.071,.042)*sparkle*fabric;
   glint=max(glint,.128*sweep*sparkle*fabric);
   paint+=vec3(.127,.10,.079)*panel*fabric*(.46+.52*sweep);
 }

 float metal=IS_METAL?1.:IS_GOLD?.59:IS_ARMOR?.71:0.;
 if(metal>.01 && !IS_MASK){
   float goldSig=celBand(.09,printCol.r-printCol.b,.064)*celBand(.094,printCol.g-printCol.b,.084);
   float gold=IS_GOLD?max(.82,goldSig):IS_ARMOR?goldSig:0.;
   vec3 deep=mix(vec3(.076,.039,.197),vec3(.222,.231,.492),celBand(.298,lum,.029));
   vec3 steel=mix(deep,vec3(.484,.542,.839),celBand(.486,lum,.026));
   steel=mix(steel,vec3(.825,.848,1.),celBand(.715,lum,.024));
   steel=mix(steel,vec3(.996,.953,.995),celBand(.943,lum,.049));
   vec3 brass=mix(vec3(.546,.129,.103),vec3(.991,.607,.102),celBand(.491,lum,.058));
   brass=mix(brass,vec3(1.,.888,.417),celBand(.77,lum,.039));
   brass+=vec3(.081,.149,.194)*celBand(.936,lum,.038);
   vec3 polish=mix(steel,brass,gold);
   float density=metal*(1.-.64*celBand(.214,abs(base.r-base.g),.047)*(1.-gold));
   float plate=IS_ARMOR?celBand(.43,tone(diffuseColor.rgb),.046):0.;
   if(IS_ARMOR){
     vec3 surface=mix(vec3(.474,.44,.798),vec3(.812,.815,.985),celBand(.71,point,.025));
     surface=mix(surface,vec3(.928,.906,.997),celBand(.917,point,.018));
     paint=mix(paint,surface,.84*plate);
     density*=1.-.68*plate;
   }
   paint=mix(paint,polish,density*.88);
   paint*=1.-vec3(.196,.161,.023)*(1.-skyspec)*(1.-gold)*density*(1.-.6*rim0);
   vec3 reflection=mix(vec3(.364,.526,.838),vec3(.697,.537,.273),gold);
   paint+=reflection*(.42*panel+.31*sparkBox)*density;
   paint+=mix(vec3(.081,.196,.312),vec3(.387,.248,.158),warmEdge)*rim0*density;
   float narrow=sparkBox*celBand(.47,lum,.17);
   glint=density*(.28+.87*sweep)*narrow+.46*sweep*celBand(.79,lum,.05)*density;
   paint+=vec3(.15,.152,.207)*sweep*metal;
 }
 if(IS_MASK){
   // Read the carved forms by light orientation, leaving white only for ridges.
   float rune=celBand(.273,printCol.r-printCol.g,.07);
   float shell=.44*clamp(lum,0.,1.)+.38*(.5+.5*light0)+.18*facing0;
   vec3 ivory=mix(vec3(.285,.161,.409),vec3(.617,.541,.802),celBand(.48,shell,.04));
   ivory=mix(ivory,vec3(.833,.78,.957),celBand(.664,shell,.026));
   ivory=mix(ivory,vec3(1.,.944,.846),celBand(.844,shell,.022));
   vec3 baseMask=vivid(pow(raw/(.923+.582*raw),vec3(.45454)),1.43);
   paint=mix(ivory,baseMask,.307+.23*warmInk);
   paint=mix(paint,vec3(1.,.083,.161),rune*.936);
   paint+=vec3(.16,.115,.151)*rim0;
   paint+=vec3(.103,.113,.145)*panel*(.72+.28*sweep)*(1.-rune);
   glint=(.117+.38*sweep)*sparkBox*celBand(.735,shell,.074);
   glint+=.083*rune*sweep;
 }
`;

const cheekLight=`
  // Warm, graphic edges under the cheek and soft bounced sky on the far side.
  float protect=clamp(max(lipArea*bell((fy+.077)/.047),eye*.96),0.,1.);
  float softMask=zone*(1.-protect);
  float sunset=celBand(.625,N0.x-.21*N0.y,.119);
  float underside0=celBand(.37,-N0.y,.104);
  float bounce0=celBand(.51,-N0.x,.06)*celBand(.18,1.-facing0,.046);
  paint=mix(paint,vec3(.996,.672,.705),cheek*.095*softMask);
  paint+=vec3(.033,.004,-.009)*softMask*sunset;
  paint+=vec3(-.025,.013,.073)*softMask*bounce0;
  paint+=vec3(.016,-.016,-.001)*underside0*softMask;
  float peachSheen=archLight(length(vec2((fx-.128)*.31,fy-.051)),.0026);
  paint+=vec3(.074,.084,.058)*peachSheen*softMask;
`;



export const pens=`
uniform vec3 airColor;
uniform float celTime, celFox, celSpring, celGlint;
uniform vec2 celSize;
float tone(vec3 c){return dot(c,vec3(.26,.59,.15));}
float celBand(float a,float x,float w){return smoothstep(a-w,a+w,x);}
float bell(float x){return exp(-x*x);}
vec3 lit(vec3 c){return pow(max(c,vec3(.0)),vec3(2.2));}
vec3 vivid(vec3 c,float s){return max(vec3(0.),mix(vec3(tone(c)),c,s));}
float archLight(float v,float size){return 1.-smoothstep(size*.55,size,abs(v));}
`;
const pencilStart=`
{
 vec3 raw=max(gl_FragColor.rgb,vec3(0.));
 vec3 printCol=pow(raw/(.74+.45*raw),vec3(.4545));
 float lum=tone(printCol);
 vec3 V0=normalize(vViewPosition);
 vec3 N0=normalize(normal);
 float facing0=clamp(dot(N0,V0),0.,1.);
 float light0=dot(N0,normalize(vec3(.47,.63,.72)));
 float rim0=1.-celBand(.33,facing0,.125);
 vec2 screen=gl_FragCoord.xy/celSize;
 float diag=(screen.x-.5)*(celSize.x/celSize.y)-(screen.y-.5);
 float sweep=bell((diag-.94*sin(celTime*1.13+.28))/.058);

 vec3 paint=printCol;
 float glint=0.;
`;
const parts={
 skin:`
 vec3 fp=vHeadLocalPos;
 float fx=abs(fp.x-.0022), fy=fp.y;
 float nose=bell(fx/.042)*bell((fy-.009)/.038);
 float mouth=bell(fx/.063)*bell((fy+.069)/.019);
 float cheek=bell((fx-.127)/.053)*bell((fy-.027)/.039);
 float eye=bell((fx-.108)/.060)*bell((fy-.104)/.036);
 float zone=smoothstep(.08,.18,fp.z);
 float sourceL=.64*lum+.36*(light0*.5+.5);
 float edgeLight=sourceL+.035*cheek+.095*eye+.072*nose+.095*bell(fx/.082)*bell((fy+.068)/.041);
 float lipArea=zone*(1.-smoothstep(.036,.068,fx));
 float relief=lipArea*smoothstep(.076,.084,-fy)*(1.-smoothstep(.108,.122,-fy));
 float lipsSoft=bell(fx/.053)*bell((fy+.082)/.022)*zone*(1.-relief);
 vec3 skinCol=mix(vec3(.77,.393,.52),vec3(1.,.715,.685),celBand(.49,edgeLight,.05+.119*lipsSoft));
 skinCol=mix(skinCol,vec3(1.,.888,.833),celBand(.621,edgeLight,.021+.119*lipsSoft));
 skinCol=mix(skinCol,vec3(1.,.941,.867),celBand(.84,edgeLight,.031)*.70);
 paint=mix(skinCol,vivid(printCol,1.4)+vec3(.084,.048,.039),.23);
 paint=mix(paint,vec3(1.,.422,.489),.28*cheek*zone);
 float hatch=celBand(.91,cos((fx-fy*.54)*1300.),.085)*bell((fy-.035)/.0065)*bell((fx-.128)/.024);
 paint+=hatch*vec3(.015,-.076,-.057);
 paint+=vec3(.15,.19,.21)*archLight(length(vec2((fx-.12)*.54,fy-.05)),.0027);

 paint+=vec3(.0,.046,.05)*rim0;
 float warm=clamp((printCol.r-printCol.g-.109)*4.,0.,1.);
 paint=mix(paint,vec3(.84,.227,.335),warm*max(eye*.6,mouth*.42)*zone);
 paint=mix(paint,vec3(.338,.105,.216),zone*(1.-celBand(.435,lum,.14))*min(1.,eye*1.6+nose*.93));

 float chroma=clamp((diffuseColor.r-diffuseColor.g-.166)*3.58,0.,1.);

 // Warm transparent pigment follows the lip albedo and curvature.
 float petal=bell((fy+.069)/.015)*bell(fx/.057)*zone;
 float stain=petal*clamp(.24+.96*warm+.61*chroma,.0,1.);
 float body=smoothstep(.339,.675,lum);
 vec3 rouge=mix(vec3(.86,.247,.325),vec3(1.,.462,.458),smoothstep(.31,.79,lum));
 paint=mix(paint,rouge,.61*stain);
 float crease=(1.-smoothstep(.003,.011,abs(fy+.069)))*(1.-smoothstep(.060,.081,fx))*zone;
 vec3 seam=mix(vec3(.64,.193,.241),vec3(.901,.453,.411),smoothstep(.021,.065,fx));
 paint=mix(paint,seam,crease*(1.-body)*.91);
 gl_FragColor.a=1.-.50*crease;
 float underLip=bell((fy+.089)/.011)*bell(fx/.039)*zone;

 float underside=(1.-celBand(.621,edgeLight,.021))*relief;
 float inFold=bell((fy+.090)/.0059)*bell(fx/.032)*underside;
 paint=mix(paint,vec3(1.,.836,.753),underLip*.47*(1.-.62*relief));
 paint-=vec3(.055,.059,.038)*inFold;
 paint=mix(paint,vec3(.946,.755,.712),.245*underside*smoothstep(.088,.098,-fy));

 float dew=bell((fy+.0775)/.0024)*zone;
 float glisten=dew*(.48*bell((fp.x-.012)/.007)+.88*bell((fp.x+.005)/.0033)+.28*bell((fp.x+.017)/.004));
 paint+=vec3(.314,.425,.365)*glisten;

 paint=mix(paint,vec3(1.,.55,.51),nose*.28);

 // Original base-color pigment only. No synthesized brow contour.
 float pigment=(1.-smoothstep(.23,.58,tone(diffuseColor.rgb)))*smoothstep(.14,.16,fy)*(1.-smoothstep(.205,.224,fy))*zone;
 paint*=1.-.075*pigment;
 paint=mix(paint,vec3(1.,.31,.438),zone*cheek*.032);

 float highlight=bell((fp.x-.007)/.0065)*bell((fp.y-.017)/.0045)*zone;
 paint+=vec3(.18,.24,.21)*celBand(.54,highlight,.17);
 ${cheekLight}

`,
 hair:locks,
 iris:prismEye,
 other:costumes
};
const pencilEnd=`
 vec3 tintInput=paint;
 vec3 dye=airColor-vec3(.84,.84,.84);
 float contourLight=smoothstep(.0,.68,1.-facing0);
 float cloth=1.-smoothstep(.6,.95,lum);
 paint*=vec3(1.)+dye*(.056+.13*cloth+.20*contourLight);
 paint+=airColor*(.058*contourLight*contourLight+.018*cloth);
 paint=mix(tintInput,paint,TINT_STRENGTH);
 gl_FragColor.rgb=lit(clamp(paint,0.,1.))+vec3(1.,.944,.814)*glint*1.41;
}
`;

const wash = {skin: '.19', iris: '.16', hair: '.54', other: '.72'};

export function pigment(kind, flags) {
  const body = parts[kind].replace(/IS_[A-Z]+/g, tag => String(flags[tag]));
  return pencilStart + body + pencilEnd.replace('TINT_STRENGTH', wash[kind]);
}
