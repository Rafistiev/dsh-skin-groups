import controls from "../model/expressions.json" with {type:"json"};
// Paired eyebrow controls in the 300px face frame. Each row contains
// outer/inner x and four Bézier heights, in portraitKeys order.
const {browPairs,socketHeight,lidCurves,irisKeys,lipCenters}=controls;
// The source poses have a little yaw even after cancelling their roll.
// Solve one frontal arch from each pair. The head mesh supplies perspective.
const arches=browPairs.map(([a,b])=>a.map((v,i)=>(v+(i<2?300-b[i]:b[i]))*.5));
// Each pair is calibrated against the levelled artwork. Per expression:
// nasal shift, outer and inner end heights, lower rim, pupil drop, width.
// Distances are in the same mesh units as the independent lid keys.
function browShape(weights,lid) {
  lid.fill(0);
  const arch=[0,0,0,0,0,0,0];
  let total=0;
  for(let i=0;i<arches.length;i++) {
    const w=weights["eye"+i];
    if(!w) continue;
    total+=w;
    arch[6]+=socketHeight[i]*w;
    for(let j=0;j<6;j++) {
      arch[j]+=arches[i][j]*w;
      lid[j]+=lidCurves[i][j]*w;
    }
    for(let j=0;j<3;j++) lid[6+j]+=irisKeys[i][j]*w;
  }
  return total ? arch : [...arches[0],socketHeight[0]];
}

// The shoulder socket and pointer coordinates use the original 1724 x 3105 drawing.
// Include room for the hanging curls below the original y=758 dress seam.
export const portraitHeight=962;
const vertex = `#version 300 es
layout(location=0) in vec2 point;
layout(location=1) in vec2 uv;
layout(location=2) in vec2 rest;
out vec2 local;
uniform int part;
uniform vec4 pose;
uniform vec4 touch;
uniform vec4 face; // cheek lift, eye opening, iris scale, nose lift
uniform float pupilDrop;
uniform float earLift;
uniform vec4 lidShape;
uniform vec4 eyeKey; // horizontal and vertical iris scale, gaze, lid length
uniform float halfLid;
uniform vec4 eyelids; // happy arch on each side, socket height, lash angle
uniform vec4 accent; // unfocused stare, glint, sideways glance, cheek color
uniform vec3 hairMotion; // fringe sway, head yaw, head pitch
uniform vec3 curls;
out vec2 tex;
out float opacity;
mat2 rotation(float a) {
  float c=cos(a),s=sin(a);
  return mat2(c,s,-s,c);
}
vec2 crown(vec2 v,int id) {
  vec2 r=.61*(v-vec2(840.,1056.));
  float edge=smoothstep(140.,270.,abs(v.x-840.));
  float w=id>=32?1.:1.-smoothstep(432.+edge*215.,741.+edge*130.,v.y);
  vec2 axis=vec2(2.,200.);
  return rotation(.143*w)*(r+axis)-axis+w*vec2(15.,id==33?-2.:5.);
}
void main() {
  tex=uv;
  local=.61*(rest-vec2(840.,893.));
  opacity=1.;
  vec2 p=point;
  if(part==31) {
    // One continuous surface. The authored turn keys move the entire
    // hairstyle. Gravity gradually takes over toward the hanging ends.
    float side=smoothstep(825.,990.,rest.x);
    float lag=mix(curls.x,curls.y,side);
    float drape=smoothstep(365.,716.,rest.y);
    vec2 pivot=vec2(910.,590.);
    vec2 temple=vec2(mix(727.,1082.,side),459.);
    mat2 head=rotation(pose.x);
    // Keep the wave painted into the lock. Propagate rotation from the
    // temple to the tips, letting gravity straighten the loose section.
    mat2 follow=rotation(mix(pose.x,curls.z,drape));
    mat2 fall=rotation(-.135*lag-.025*hairMotion.x);
    p=pivot+pose.yz+head*(point-pivot);
    vec2 loose=pivot+follow*(temple-pivot)+fall*(rest-temple)+(point-rest)*.56;
    p=mix(p,loose,drape);
    float outside=side*2.-1.;
    float contact=smoothstep(.04,.32,curls.z*outside);
    p.x-=drape*curls.z*88.;
    p.y-=drape*13.*contact;
    local=p;
  } else if(part>=0){
    vec2 d=p-vec2(840.,1056.);
    float roll=pose.x;
    if(part==0) {
      roll*=1.-smoothstep(620.,1190.,p.y);
      opacity=1.-smoothstep(1050.,1270.,p.y);
    }
    if(part==33) {
      float weight=smoothstep(0.,360.,length(p-vec2(784.,210.)));
      d+=touch.xy*weight;
    }
    if(part==6 || part==7 || part==8) {
      float side=sign(d.x);
      float pressure=side<0.?touch.z:touch.w;
      float t=length((abs(d)-vec2(190.,220.))/vec2(95.,76.));
      d.y-=4.5*face.x*(1.-smoothstep(.15,1.4,t));
      // The finger presses the cheek and its blush down. Keep the
      // silhouette, jaw and lip corners free of horizontal compression.
      float contact=length((abs(d)-vec2(152.,226.))/vec2(95.,83.));
      d.y+=pressure*7.*(1.-smoothstep(0.,1.,contact));
      d.x+=side*pose.w*18.*(1.-smoothstep(.02,1.3,t));
      if(part==7 || part==8) d.x-=side*accent.w*3.;
      if(part==6) {
        float nose=length((local+vec2(1.,50.))/vec2(32.,31.));
        d+=vec2(1.6,-face.w)*(1.-smoothstep(.19,1.,nose));
      }
    }
    if(part>=15 && part<=28) {
      float eyeY=part<22?757.:753.;
      float side=part<22?-1.:1.;
      if(part==17 || part==24) {
        vec2 center=part==17?vec2(712.,757.):vec2(965.,753.);
        local=(rest-center)/46.;
        d+=(rest-center)*(face.z*eyeKey.xy-1.);
        d.x+=eyeKey.z+accent.z*36.-side*(3.+(1.-face.z)*29.);
        d.y+=pupilDrop-2.-(1.-face.z)*7.;
      } else {
        // Apply one continuous correction field to aperture, sclera, lash
        // and crease. The iris stays independent behind the stencil.
        float lateral=side*(rest.x-(part<22?699.:984.));
        d.x+=side*(lateral*eyeKey.w-lidShape.x);
        float rim=smoothstep(eyeY-15.,eyeY+39.,p.y);
        float ends=mix(lidShape.z,lidShape.y,smoothstep(-59.,52.,lateral));
        d.y+=mix(ends,lidShape.w-6.*smoothstep(14.,51.,lateral),rim);
        if(part==20 || part==27) {
          d.y+=3.*smoothstep(eyeY-33.,eyeY-6.,rest.y);
        }
        if(part==21 || part==28) d.y-=halfLid*8.;
        d.y+=(p.y-eyeY)*face.y;
        d.y+=eyelids.w*(abs(d.x)-140.)*.068;
        // Keep the aperture tucked under the lash throughout a blink.
        if(part==15 || part==22) {
          d.y-=3.2*(1.-smoothstep(eyeY-27.,eyeY+6.,rest.y));
        }
        // Lift the middle of the closed lash more than either corner.
        float arch=1.-smoothstep(.08,1.,abs(rest.x-(part<22?692.:989.))/85.);
        d.y-=arch*(part<22?eyelids.x:eyelids.y)*15.;
      }
    }
    // Fit the asymmetric character design once in head space. All fixtures
    // then rotate with the same neck, including the tips of both ears.
    vec2 rigid=.61*d;
    if(part==2 || part==3) {
      // Follow the temple at the painted cut edge. Fade the correction
      // in bind space so the scallops don't slide as the ear swings.
      float root=1.-smoothstep(244.,386.,abs(local.x));
      float leaf=smoothstep(209.,389.,abs(rigid.x));
      float drift=16.*hairMotion.y+4.*hairMotion.z-15.*roll;
      rigid.x+=root*(drift+(part==2?44.:-14.));
      // Restore the arch over the shorter left fin around its white fringe.
      if(part==2) rigid.y+=root*(rest.y-844.)*.32;
      rigid+=part==2?mix(vec2(21.,-9.),vec2(25.,-22.),leaf)
                    :mix(vec2(-21.,25.),vec2(18.,87.),leaf);
      rigid.y+=(pose.x+.314)*leaf*(part==2?65.:-98.);
      rigid.y-=earLift*leaf*23.;
      rigid.x-=sign(rigid.x)*earLift*leaf*5.;
    } else if(part==0 || (part>=32 && part<=34)) {
      rigid=crown(part==33?d+vec2(840.,1056.):point,part);
    } else if(part>=15 && part<=28) {
      // The two eyes in the rig are centred at (712,757) and
      // (965,753). Use a common level relative to the nose at x=840.
      float socket=mix(eyelids.z,-12.,smoothstep(0.,.82,part<22?eyelids.x:eyelids.y));
      rigid+=.61*vec2(1.5,socket+(part<22?-2.:2.));
    }
    p=vec2(910.,590.)+rotation(roll)*rigid+pose.yz;
    if(part==0) p.x=mix(p.x,904.+d.x*.355,smoothstep(430.,960.,point.y));
  }
  gl_Position=vec4(p.x/862.-1.,1.-(p.y+100.)/${portraitHeight/2}.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform int part;
in vec2 local;
in vec2 tex;
in float opacity;
uniform sampler2D layer;
uniform float alpha;
uniform bool gate;
out vec4 color;
// The mouth lives in the face's undeformed coordinates. Its edges share
// both corners even when the mask narrows to a single closed lip.
uniform vec4 lips; // half width, aperture, corner lift, roundness
uniform sampler2D inkSheet;
uniform vec2 seal;
uniform float halfLid;
uniform float lipKeys[15];
uniform vec3 lipPlacement; // registered centre and material contribution
uniform vec3 expression; // tooth exposure, raised/lowered brow, hungry grin
uniform vec4 mood; // blush, shadow across the eyes, star pupils, pout
uniform vec4 accent;
uniform vec4 browCurve;
uniform vec2 browEnds;
uniform float browMotion;
// Painted brows deliberately cross the bangs in the source. Draw one
// tapered stroke per side, bound to the face rather than the moving hair.
vec4 brow(vec2 q) {
  float x=150.-abs(q.x-150.);
  float t=clamp((x-browEnds.x)/(browEnds.y-browEnds.x),0.,1.);
  float s=1.-t;
  float y=dot(browCurve,vec4(s*s*s,3.*s*s*t,3.*s*t*t,t*t*t));
  y-=browMotion*(3.+t*5.);
  float wink=q.x<150.?seal.x-seal.y:seal.y-seal.x;
  y+=wink*(1.5+1.8*sin(t*3.14159));
  float thickness=(2.1-.54*mood.y)*pow(max(0.,4.*s*t),.75)*(.5+.86*t);
  float aa=max(.48,.59*fwidth(q.y));
  float a=clamp((thickness-abs(q.y-y)+aa)/(2.*aa),0.,1.)*smoothstep(0.,.045,min(t,s));
  vec3 ink=mix(vec3(.225,.32,.63),vec3(.14,.13,.31),mood.y);
  return vec4(ink,1.)*a*.88;
}

vec3 articulation(vec3 skin,vec2 p) {
  float w=lips.x,h=lips.y,r=lips.w;
  float pout=max(-expression.y,0.), cat=max(expression.y,0.);
  p.y+=pout*1.8+smoothstep(12.,32.,h)*2.5;
  float x=clamp(p.x/w,-1.,1.), x2=x*x;
  float arch=max(0.,1.-x2);
  float profile=mix(sqrt(arch),sqrt(sqrt(arch)),.19*(1.-r));
  float peak=exp(-x2*9.);
  float top=-lips.z*x2-h*(.13+.16*r)*profile
           +cat*(.55*arch-.94*peak)+pout*(.6*arch-.87*peak+.81*x);
  float worry=smoothstep(1.,5.,-lips.z)*smoothstep(4.,13.,h);
  top+=worry*(2.9*peak-1.7*arch);
  float bottom=mix(top+h*profile,max(top,h*(.88*profile+.06*x2)),worry*.84);
  float side=abs(p.x)-w;
  float u=p.y-top, l=bottom-p.y;
  float edge=max(side,max(-u,-l));
  // Use a rounded section through the corners for pursed vowels.
  float radius=max(1.,h*.5);
  float oval=(length(vec2(p.x/w,(p.y-h*.23)/radius))-1.)*min(w,radius);
  edge=mix(edge,oval,r*smoothstep(3.,12.,h)*.94);
  float aa=clamp(.62*fwidth(edge),.74,2.8);
  float ink=1.-smoothstep(-aa,aa,edge);
  float t=clamp(u/max(h,1.),0.,1.);
  vec3 inside=mix(vec3(.66,.12,.16),vec3(.96,.37,.39),t);
  float tongue=h*(-.012+.17*r+.23*x2)+.6;
  vec3 pink=mix(vec3(1.,.63,.60),vec3(1.,.76,.73),smoothstep(.15,.94,t));
  inside=mix(inside,pink,smoothstep(-aa,aa,p.y-tongue));
  float teeth=expression.x*min(4.9,h*.89)*(1.-.7*x2);
  inside=mix(inside,vec3(1.,.973,.962),smoothstep(-aa,aa,teeth-u)*smoothstep(0.,1.4,teeth));
  float rim=1.-smoothstep(-aa,aa,abs(edge)-mix(1.04,.72,smoothstep(0.,7.,h))+.38*x2);
  vec3 result=mix(skin,inside,ink);
  vec3 line=mix(vec3(.72,.25,.24),vec3(.94,.48,.44),t);
  float soft=1.-smoothstep(0.,3.,abs(edge));
  result=mix(result,vec3(.90,.44,.43),soft*.13);
  result=mix(result,line,rim*(.94-.65*t));
  // The hungry portrait has a tiny drop at one corner of its grin.
  if(expression.z>.5) {
    vec2 q=(p-vec2(-.87*w,.53*h))/vec2(4.6,8.8);
    float drop=length(vec2(q.x+.22*q.y,q.y));
    vec3 gloss=mix(vec3(.92,.33,.38),vec3(1.,.76,.74),1.-smoothstep(.61,.91,drop));
    result=mix(result,gloss,smoothstep(.5,.95,expression.z)*smoothstep(24.,39.,h)*(1.-smoothstep(.85,1.1,drop)));
  }
  if(mood.w>0.) {
    vec2 q=vec2(abs(p.x)-w-.7+.32*abs(p.y),p.y);
    float crease=length(vec2(q.x,.23*q.y));
    result=mix(result,line,mood.w*(1.-smoothstep(.2,1.4,crease))*.73);
  }
  return result;
}

// All keys use one pair of animated corners. The same skin vertices
// carry the expression paint and the continuous speech surface.
vec3 mouth(vec3 skin,vec2 p) {
  float amount=lipPlacement.z;
  if(amount<=0.) return articulation(skin,p);
  vec2 uv=(p-lipPlacement.xy)*vec2(40.,32.)/vec2(lips.x,lips.y+10.);
  vec4 ink=vec4(0.);
  if(abs(uv.x)<54. && abs(uv.y)<46.) {
    for(int i=0;i<15;i++) {
      if(lipKeys[i]<=0.) continue;
      vec2 center=vec2(i%5,i/5)+.5;
      ink+=lipKeys[i]*textureLod(inkSheet,(center*vec2(112.,96.)+uv)/vec2(560.,400.),0.);
    }
  }
  vec3 painted=skin*(1.-ink.a)+ink.rgb;
  return amount>=1. ? painted : mix(articulation(skin,p),painted,amount);
}

void main() {
  vec2 q=local*(5./6.)+vec2(150.,210.48);
  if(part==36) {
    // Project one isolated lash onto the moving face below the fringe.
    // The crease and outer tips follow the same surface through a wink.
    float closed=q.x<150.?seal.x:seal.y;
    float x=150.-abs(q.x-150.);
    float bend=12.*(1.-smoothstep(41.,80.,x))-2.;
    vec2 uv=vec2(x-28.,q.y-108.+bend*(1.-closed));
    if(closed<=0. || uv.y<1. || uv.y>55. || uv.x<1. || uv.x>95.) discard;
    color=closed*textureLod(inkSheet,(2.*uv+vec2(0.,288.))/vec2(560.,400.),0.);
    return;
  }
  if(part==35) {
    if(q.y<42. || q.y>121.) discard;
    color=brow(q);
    return;
  }
  vec4 pixel=texture(layer,tex);
  if(gate) {
    if (pixel.a<.22) discard;
    color=vec4(vec3(.74,.70,.82)*alpha,alpha);
    return;
  }
  if(part==31) {
    // The cast shadow travels with the silhouette, leaving the dress
    // unmarked when a curl lifts off it.
    float shadow=textureLod(layer,tex-vec2(.0018,.0027),2.).a;
    float contact=.22*shadow*smoothstep(535.,619.,local.y)*(1.-pixel.a);
    pixel+=vec4(.20,.105,.35,1.)*contact;
  }
  if(part==6) {
    pixel.rgb-=pixel.a*vec3(.012,.019,.029)*(1.-smoothstep(166.,221.,q.y));
    // The mark rides the existing nose vertices, including the lift
    // from smiling, cheek pressure and speech. Feather in skin space.
    vec2 nose=q-vec2(149.,167.4);
    if(dot(nose,nose)<132.25) {
      vec3 mark=textureLod(inkSheet,(vec2(412.,344.)+2.*nose)/vec2(560.,400.),0.).rgb;
      pixel.rgb=mix(pixel.rgb,mark,1.-smoothstep(8.5,11.5,length(nose)));
    }
    float blush=clamp(mood.x/1.8,0.,1.), flush=mood.y*blush;
    float boundary=-63.+.116*abs(local.x)-37.*flush;
    float shade=mood.y*(1.-smoothstep(boundary-3.,boundary+2.+14.*flush,local.y));
    pixel.rgb*=1.-shade*vec3(.25-.09*flush,.32,.16);
    pixel.rgb*=1.-mood.y*vec3(.005,.028,.006);
    vec2 cheek=(abs(local+vec2(0.,42.))-vec2(83.,0.))/vec2(76.,34.);
    float pool=1.-smoothstep(.15,1.,length(cheek));
    float stripe=abs(fract((local.x+.69*local.y)*.132)-.5);
    float hatch=(1.-smoothstep(.04,.19,stripe))*(1.-smoothstep(.12,.75,length(cheek)));
    float red=blush*(.19*pool+.24*hatch)+.37*flush*(1.-smoothstep(7.,45.,abs(local.y+51.)));
    pixel.rgb=mix(pixel.rgb,vec3(1.,.39,.45)*pixel.a,red);
    if(abs(local.x)<48. && abs(local.y-8.)<45.) pixel.rgb=mouth(pixel.rgb,local);
  }
  if(part==7 || part==8) pixel*=.60+mood.x*.17*(1.-pixel.a);
  if(part==16 || part==23) pixel.rgb*=1.-mood.y*vec3(.16,.205,.09);
  if(part==18 || part==25) pixel.rgb=mix(pixel.rgb,vec3(.8,.21,.19)*pixel.a,.37);
  if(part==20 || part==27) pixel.rgb+=vec3(.075,.019,.013)*pixel.a;
  if(part==17 || part==24) {
    // The iris remains a separate, tracked mesh behind the lid stencil.
    // Sample in iris space so the painted glint travels with the pupil.
    vec2 uv=local*vec2(part==17?-43.:43.,47.);
    // Remove the baked glint where it would double the original highlight.
    pixel.rgb=mix(pixel.rgb,vec3(.22,.25,.53)*pixel.a,
      (1.-smoothstep(-.46,-.21,local.y))*smoothstep(.45,.75,pixel.r));
    if(max(abs(uv.x),abs(uv.y))<47.) {
      vec4 iris=textureLod(inkSheet,(vec2(240.,344.)+uv)/vec2(560.,400.),0.);
      pixel.rgb=pixel.rgb*(1.-iris.a)+iris.rgb*pixel.a;
    }
    // In the half-lidded drawings the reflection sits just above the
    // pupil. Move it with the iris, still clipped by the animated lid.
    if(halfLid>0.) {
      float glint=length((uv-vec2(-2.,-6.))/vec2(3.6,5.4));
      pixel.rgb=mix(pixel.rgb,vec3(.94,.96,1.)*pixel.a,
        halfLid*(1.-smoothstep(.55,1.25,glint)));
    }
    // Flatten the iris gradient and extinguish the catchlights for the
    // blank stare. Preserve the iris mask while blinking or looking away.
    if(accent.x>0.) {
      vec3 blank=mix(vec3(.16,.20,.48),vec3(.57,.83,1.),smoothstep(-.84,1.,local.y));
      float pupil=length(local/vec2(.17,.3));
      blank=mix(vec3(.08,.11,.26),blank,smoothstep(.8,1.,pupil));
      pixel.rgb=mix(pixel.rgb,blank*pixel.a,accent.x);
    }
    if(mood.z>0.) {
      vec2 star=uv*(.94-.09*accent.y);
      if(max(abs(star.x),abs(star.y))<47.) {
        vec4 shine=textureLod(inkSheet,(vec2(336.,344.)+star)/vec2(560.,400.),0.);
        pixel.rgb=mix(pixel.rgb,pixel.rgb*(1.-shine.a)+shine.rgb*pixel.a,mood.z);
      }
    }
  }
  color=pixel*alpha*opacity;
}`;

// A quadratic patch through the nine authored keys. Rows go from closed
// to open, columns from rounded to spread. All distances are portrait px.
function through(a,b,c,t) {
  return b+.5*t*((c-a)+t*(a+c-2*b));
}

export function mouthShape(weights) {
  let {A=0,I=0,U=0,E=0,O=0,open=0,smile=0,frown=0,emotion=0,
    brow1=0,"brow-1":low=0}=weights;
  // Blend the authored lip key with a fully articulated vowel. The
  // open weight already drives the chin mesh and must not be added twice.
  if (emotion>0) {
    open=0;
    const n=Math.max(.00001,1-emotion);
    A/=n; I/=n; U/=n; E/=n; O/=n;
  }
  const rest=Math.max(0,1-A-I-U-E-O-open);
  const pout=Math.min(1,low*1.35), cat=Math.min(1,Math.max(0,(brow1-.18)*1.85));
  const form=Math.min(1,Math.max(-1,.21*A+I-U+.76*E-.83*O+.55*open+
    rest*.32+.42*smile-.72*frown-.36*pout));
  const opening=Math.min(1,A+.245*I+.365*U+.61*E+.82*O+.88*open);
  const v=2*opening-1;
  const width=through(through(14,21,29,form),through(12,26,34,form),through(17,30,36,form),v);
  const height=through(0,through(18,20,14,form),through(41,43,35,form),v);
  const lift=through(through(-1,3.8,7,form),through(-3,1,6,form),through(-8,1,6,form),v);
  // A low brow must still turn the corners down while a syllable is active.
  const protest=pout*Math.min(1,2*opening);
  const result={width:width-4*protest,height:height*(1-.24*protest),
    lift:lift-3.4*pout-3.3*protest,round:Math.max(0,-form),
    teeth:Math.min(1,.71*A+I+.92*E+.36*O+.73*open),curl:cat-pout};
  if (emotion>0) for (const key of ["width","height","lift","round","teeth"]) {
    result[key]+=(weights[key]-result[key])*emotion;
  }
  return result;
}

// Keep the original dress below the new neckline. Exclude both of the
// old painted curls, including their highlights under the moving tips.
function shoulders(base, sheet) {
  const body = document.createElement("canvas");
  body.width = 1724;
  body.height = 432;
  const c = body.getContext("2d");
  c.translate(0,-330);
  c.save();
  c.clip(new Path2D("M0 580 H655 L686 606 L734 620 L748 727 H1120 L1126 625 V491 H1724 V770 H0Z"));
  c.drawImage(base,0,base instanceof ImageBitmap ? 330 : 0);
  c.restore();
  c.drawImage(sheet,0,4,600,420,600,330,600,420);
  c.drawImage(sheet,0,432,600,420,600,330,600,420);
  return body;
}

// Drawing the full PNG into a second canvas may force a synchronous decode.
// Use only the same-origin cached bytes. A cache miss must not redownload it.
export async function shoulderCrop(base,signal) {
  const src=base.currentSrc || base.src;
  if (!src || (!src.startsWith("data:image/png;") && !base.dataset.baseUrl)) return;
  try {
    const options=src.startsWith("data:") ? {signal} : {signal,cache:"only-if-cached",mode:"same-origin"};
    const res=await fetch(src,options);
    if (!res.ok) return;
    return await createImageBitmap(await res.blob(),0,330,1724,432,{premultiplyAlpha:"premultiply"});
  } catch (error) {
    // Missing HTTP cache entries reject with TypeError in Chromium.
    if (!signal.aborted && !(error instanceof TypeError)) console.warn("肩部预解码失败，沿用原图",error);
  }
}

async function resource(file, signal) {
  const res = await fetch(new URL("../model/"+file,import.meta.url), {signal});
  if (!res.ok) throw Error(file + " HTTP " + res.status);
  return res;
}

export function unpackHead(buffer) {
  const length=new DataView(buffer).getUint32(0,true);
  const meshes=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,4,length)));
  let offset=4+length+length%2;
  function unpack(Type,count) {
    const words=new Type(buffer,offset,count);
    offset+=count*2;
    for(let j=2;j<count;j++) words[j]+=words[j-2];
    return words;
  }
  for(const m of meshes) {
    m.vertices=Float32Array.from(unpack(Uint16Array,m.vertices),v=>v/16);
    m.coords=Float32Array.from(unpack(Uint16Array,m.coords),v=>v/32768);
    m.triangles=unpack(Uint16Array,m.triangles);
    for(const delta of Object.values(m.deltas)) if(delta[1]) delta[1]=unpack(Int16Array,delta[1]);
  }
  if (offset!==buffer.byteLength) throw Error("Invalid Xi mesh length");
  return meshes;
}

export async function loadHead(signal) {
  const [meshes, atlas, sheet, mouth] = await Promise.all([
    resource("poses.gz",signal).then(res => new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer().then(unpackHead)),
    resource("atlas.webp",signal).then(res => res.blob()),
    resource("shoulders.webp",signal).then(res => res.blob()),
    resource("lips.webp",signal).then(res => res.blob()),
  ]);
  const options={premultiplyAlpha:"premultiply"};
  const face=await createImageBitmap(atlas,options);
  let layers;
  try {
    layers=await createImageBitmap(sheet,options);
    if (layers.width!==600 || layers.height!==856) {
      throw Error("Invalid Xi shoulder atlas dimensions");
    }
    const ink=await createImageBitmap(mouth,options);
    if(ink.width!==560 || ink.height!==400) {
      ink.close();
      throw Error("Invalid Xi facial ink dimensions");
    }
    return {meshes,atlas:face,layers,ink,close(){ face.close(); layers.close(); ink.close(); }};
  } catch(error) {
    layers?.close();
    face.close();
    throw error;
  }
}

function compileHead(canvas) {
  const gl = canvas.getContext("webgl2",{alpha:true,stencil:true,premultipliedAlpha:true,antialias:true});
  if (!gl || !gl.getContextAttributes().stencil) throw Error("WebGL2 stencil unavailable");
  const program = gl.createProgram();
  for (const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader,source); gl.compileShader(shader);
    gl.attachShader(program,shader); gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  return {gl,program};
}

// Start the driver and decoding in parallel. Only one owner (opening or
// live portrait) holds the work, including on skip, abort and load failure.
export function prepareHead() {
  const canvas=document.createElement("canvas");
  const compiled=compileHead(canvas);
  const {gl,program}=compiled;
  const ac=new AbortController();
  const parallel=gl.getExtension("KHR_parallel_shader_compile");
  const pending=loadHead(ac.signal).then(async head=>{
    while(parallel && !ac.signal.aborted && !gl.isContextLost() &&
          !gl.getProgramParameter(program,parallel.COMPLETION_STATUS_KHR)) {
      await new Promise(resolve=>setTimeout(resolve,12));
    }
    return head;
  });
  // Keep a failed warm-up observable until the portrait takes ownership.
  const result=pending.then(head=>({head}),error=>({error}));
  return {canvas,compiled,pending:result,dispose(){
    ac.abort();
    result.then(({head})=>head?.close());
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  }};
}

export function createRenderer(canvas, base, {meshes,atlas,layers:sheetAtlas,ink}, compiled=compileHead(canvas)) {
  const {gl,program}=compiled;
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) {
    const logs=(gl.getAttachedShaders(program)||[]).map(shader=>gl.getShaderInfoLog(shader));
    throw Error([gl.getProgramInfoLog(program),...logs].filter(Boolean).join("\n")||"WebGL link failed");
  }
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  const loc = name => gl.getUniformLocation(program,name);
  const face=loc("face"), mood=loc("mood"), eyelids=loc("eyelids"), accent=loc("accent");
  const eyeKey=loc("eyeKey"),earLift=loc("earLift");
  const seal=loc("seal"),halfLid=loc("halfLid");
  const hairMotion=loc("hairMotion"), curls=loc("curls");
  const browEnds=loc("browEnds"),browCurve=loc("browCurve"),browMotion=loc("browMotion");
  const lips=loc("lips"), expression=loc("expression");
  const lipKeys=loc("lipKeys[0]"),lipPlacement=loc("lipPlacement");
  const pupilDrop=loc("pupilDrop"),lidShape=loc("lidShape"),lid=new Float32Array(9);
  const lipMix=new Float32Array(lipCenters.length);
  const part=loc("part"), pose=loc("pose"), touch=loc("touch"), gate=loc("gate"), alpha=loc("alpha");
  function texture(source) {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D,tex);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.generateMipmap(gl.TEXTURE_2D);
    return tex;
  }
  const head = texture(atlas);
  gl.activeTexture(gl.TEXTURE1);
  texture(ink);
  gl.uniform1i(loc("inkSheet"),1);
  gl.activeTexture(gl.TEXTURE0);
  const gates = new Set(meshes.map(m=>m.mask).filter(x=>x!=null));
  const layers = [];
  function add(m, tex) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    const buffer = (target, data, usage=gl.STATIC_DRAW) => {
      const b = gl.createBuffer();
      gl.bindBuffer(target,b); gl.bufferData(target,data,usage); return b;
    };
    const position = buffer(gl.ARRAY_BUFFER,m.vertices,gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
    buffer(gl.ARRAY_BUFFER,m.coords);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1,2,gl.FLOAT,false,0,0);
    if (m.id===2 || m.id===3 || m.id===6 || (m.id>=15 && m.id<=28) || m.id===31) {
      buffer(gl.ARRAY_BUFFER,m.vertices);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2,2,gl.FLOAT,false,0,0);
    }
    buffer(gl.ELEMENT_ARRAY_BUFFER,m.triangles);
    const keys=Object.entries(m.deltas);
    layers.push({...m, vao, tex, position, values:m.vertices.slice(), keys, previous:new Float32Array(keys.length), alpha:m.opacity});
  }
  for (const m of meshes) {
    if (m.id===2) {
      const body=shoulders(base,sheetAtlas);
      add({id:-1,vertices:new Float32Array([0,330,1724,330,0,762,1724,762]),
        coords:new Float32Array([0,0,1,0,0,1,1,1]),triangles:new Uint16Array([0,1,2,2,1,3]),
        deltas:{},opacity:255},texture(body));
    }
    // Reuse the live face geometry on either side of the fringe: lashes
    // below it, eyebrows on top as in the drawing. No extra vertex uploads.
    const skin=m.id===31 && layers.find(layer=>layer.id===6);
    if(skin) layers.push({...skin,id:36,keys:[]});
    // The single continuous mouth surface replaces six overlapping sprites.
    if (m.id<9 || (m.id>=15 && m.id<=28) || m.id>=31) add(m,head);
    if(skin) layers.push({...skin,id:35,keys:[]});
  }
  return function draw(state) {
    const {weights,roll,x,y,puff,tuftX,tuftY,pokeR,pokeL}=state;
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT|gl.STENCIL_BUFFER_BIT);
    const lip=mouthShape(weights);
    gl.uniform3f(hairMotion,(weights.hair1||0)-(weights["hair-1"]||0),state.yaw||0,state.pitch||0);
    gl.uniform3f(curls,state.curlLeft||0,state.curlRight||0,state.drapeRoll??roll);
    const lift=(weights.eyeSmile??weights.smile??0)+.72*(weights.I||0)+.46*(weights.E||0);
    const close=shut=>{
      const t=Math.min(1,Math.max(0,((shut||0)-.38)/.60));
      return t*t*(3-2*t)*Math.min(1,(weights.eyeSmile||0)*1.4);
    };
    const right=close(weights.shutR),left=close(weights.shutL);
    gl.uniform2f(seal,right,left);
    gl.uniform1f(halfLid,(weights.eye11||0)+(weights.eye12||0)+(weights.eye14||0));
    const [outer,inner,a,b,c,d,height]=browShape(weights,lid);
    gl.uniform4f(lidShape,lid[0],lid[1],lid[2],lid[3]);
    gl.uniform2f(browEnds,outer,inner);
    gl.uniform4f(browCurve,a,b,c,d);
    gl.uniform1f(browMotion,weights.browMotion||0);
    gl.uniform4f(face,lift,weights.wide||0,weights.iris??1,2.8+1.5*lift-.035*lip.height+1.5*puff);
    // Half-lidded expressions follow the lid with the pupil. Blinks
    // alone must not shift either pupil when they open again.
    gl.uniform1f(pupilDrop,lid[4]);
    gl.uniform1f(earLift,weights.earLift||0);
    gl.uniform4f(eyeKey,lid[6]||.866,lid[7]||1.04,
      (weights.artLook||0)*lid[8]/16,lid[5]+.055*(weights.eye1||0));
    gl.uniform4f(eyelids,lift*(weights.shutR||0),lift*(weights.shutL||0),height,weights.slant||0);
    gl.uniform4f(accent,weights.daze||0,weights.sparkle||0,weights.glance||0,weights.blush||0);
    gl.uniform4f(mood,weights.blush||0,weights.shade||0,weights.star||0,
      Math.max(puff,weights.lip7||0)*(weights.emotion||0));
    gl.uniform4f(lips,lip.width,lip.height,lip.lift,lip.round);
    let total=0,cx=0,cy=0;
    for(let i=0;i<lipMix.length;i++) {
      const w=lipMix[i]=weights["lip"+i]||0;
      cx+=w*lipCenters[i][0];
      cy+=w*lipCenters[i][1];
      total+=w;
    }
    if(total>0) {
      for(let i=0;i<lipMix.length;i++) lipMix[i]/=total;
      gl.uniform1fv(lipKeys,lipMix);
    }
    const paint=Math.max(0,Math.min(1,(weights.emotion||0)*2-1));
    gl.uniform3f(lipPlacement,total?cx/total*1.2:0,total?(cy/total-210.48)*1.2:0,total*paint*paint*(3-2*paint));
    gl.uniform3f(expression,lip.teeth,lip.curl,weights.lip4||0);
    gl.uniform4f(pose,roll,x,y,puff);
    gl.uniform4f(touch,tuftX,tuftY,pokeR,pokeL);
    for (const m of layers) {
      let changed=false;
      for(let i=0;i<m.keys.length;i++) {
        const v=weights[m.keys[i][0]]||0;
        if(Math.abs(m.previous[i]-v)>.0005) { changed=true; break; }
      }
      if (changed) {
        let opacity=m.opacity;
        const points=m.values;
        points.set(m.vertices);
        for (let i=0;i<m.keys.length;i++) {
          const [key,[a,delta]]=m.keys[i];
          const w=m.previous[i]=weights[key]||0;
          if (!w) continue;
          opacity+=a*w;
          if (!delta) continue;
          const k=w/16;
          for(let j=0;j<points.length;j++) points[j]+=delta[j]*k;
        }
        m.alpha=opacity;
        gl.bindBuffer(gl.ARRAY_BUFFER,m.position);
        gl.bufferSubData(gl.ARRAY_BUFFER,0,points);
      }
      const writing = gates.has(m.id);
      if ((!writing && m.alpha<=0) || (m.id===36 && !(right+left))) continue;
      gl.bindVertexArray(m.vao);
      gl.uniform1i(part,m.id);
      const covered=weights[m.id===15?"shutR":"shutL"]||0;
      // The aperture already clips the iris and sclera. Keep their ink
      // solid through a squint, fading only as the last slit closes.
      let opacity=writing?1-covered:Math.min(1,m.alpha/255);
      if(writing || m.mask===15 || m.mask===22) opacity=Math.min(1,opacity*2);
      if(!writing && m.id>=15 && m.id<=28) {
        const closed=m.id<22?right:left;
        // Retain a dark continuous edge until the smile ink covers it.
        // Fade the whites and pupils first, avoiding a translucent iris.
        if(m.mask!=null) opacity*=Math.max(0,1-closed*2.5);
        else opacity*=1-(m.id===20 || m.id===27 ? closed**3 : closed);
      }
      gl.uniform1f(alpha,opacity);
      gl.uniform1i(gate,writing);
      if (writing || m.mask!=null) {
        gl.enable(gl.STENCIL_TEST);
        gl.stencilFunc(writing?gl.ALWAYS:gl.EQUAL,writing?m.id:m.mask,255);
        gl.stencilOp(gl.KEEP,gl.KEEP,writing?gl.REPLACE:gl.KEEP);
      }
      gl.bindTexture(gl.TEXTURE_2D,m.tex);
      gl.drawElements(gl.TRIANGLES,m.triangles.length,gl.UNSIGNED_SHORT,0);
      if(writing || m.mask!=null) gl.disable(gl.STENCIL_TEST);
    }
  };
}
