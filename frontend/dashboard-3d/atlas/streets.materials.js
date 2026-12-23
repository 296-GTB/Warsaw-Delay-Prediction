import * as T from 'three'
import { atm } from './shaders.js'

// The coordinates of each ribbon are in metres, so stripe frequency, kerbs,
// rail gauge and the size of the crossing stay fixed as the camera moves.
const roadV = `
attribute vec4 strip;
attribute vec4 data;
varying vec3 wp;
varying vec4 way,attr;
void main(){
 wp=position;
 way=strip;
 attr=data;
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`

const roadF =
  atm +
  `
varying vec3 wp;
varying vec4 way,attr;
float ink(float dist,float width,float px){
 return (1.-smoothstep(max(.0,width-px),width+px,abs(dist)))*min(1.,width/max(.01,.5*px));
}
float groove(float v){return abs(fract(v+.5)-.5);}
void main(){
 float lateral=way.x,t=way.y,halfW=max(way.z,.1),kind=way.w;
 float n=max(attr.x,1.);
 float width=2.*halfW/n;
 float x=(lateral+halfW)/width;
 float a=abs(lateral),edge=halfW-a;
 float pu=max(fwidth(lateral)*.62,.02),pv=max(fwidth(t)*.62,.02);
 float tiny=1.-smoothstep(.17,.95,pu+pv);
 float steps=1.-smoothstep(.36,1.9,pu+pv);
 float lines=1.-smoothstep(.58,2.4,pu+pv);
 bool oneway=mod(attr.w,2.)>.5;
 bool stone=mod(floor(attr.w/64.),2.)>.5;
 bool gravel=attr.w>127.5;
 float rough=(noise(wp.xy*.46)-.5)*.064+(hash(floor(wp.xy*12.))-.5)*.085*tiny;
 float paint=0.;
 float lamp=0.;
 vec3 colour=vec3(.309,.311,.318)+rough;
 if(kind<5.5) {
  // Adjacent lanes, worn tyre tracks and subtly patched asphalt.
  float rut=abs(abs(fract(x)-.5)*width-.76);
  colour+=steps*(.037-.054*exp(-rut*rut*6.));
  colour+=.035*(noise(wp.xy*.075)-.5);
  colour-=.033*lines*(1.-smoothstep(.0,.45,edge));
  float junction=smoothstep(2.,6.5,attr.y);
  float away=smoothstep(2.4,3.8,attr.z);
  float border=ink(edge-.15,.088,pu);
  float lane=ink(groove(x)*width,.088,pu);
  float dash=1.-smoothstep(.14,.20,groove(t/(kind>4.5?12.:8.)));
  float center=!oneway&&n>=2.&&kind>1.5?ink(lateral,.087,pu):0.;
  float hasLanes=(n>1.5&&kind>.5)?1.:0.;
  paint=max(hasLanes*lane*dash*smoothstep(.22,.56,edge),center);
  paint=max(paint,border*step(1.5,kind)*.82)*junction*away;
  float kerb=ink(edge-.05,.077,pu);
  colour+=junction*kerb*vec3(.22,.203,.18);
  float zebra=ink(groove(lateral*.93)/.93,.245,pu)*(1.-smoothstep(1.68,1.92,attr.z));
  float stopbar=ink(attr.z-3.45,.17,pv)*step(1.5,kind);
  paint=max(paint,max(zebra,stopbar)*smoothstep(.18,.48,edge));
  if(stone)colour=vec3(.444,.426,.399)+rough;
  if(gravel){colour=vec3(.46,.416,.344)+rough;paint=0.;}
  // Pools of light, never an emissive strip. Phase follows the entire linked path.
  float pool=groove(t/31.)*31.;
  float side=abs(a-.76*halfW);
  lamp=exp(-(.013*pool*pool+.018*side*side))*(kind>1.5?.48:.21);
  lamp+=zebra*.076;
 } else if(kind<7.5){
  float rail=ink(a-.7175,.065,pu);
  float tie=ink(groove(t/0.61)*.61,.12,pv)*(1.-smoothstep(1.05,1.19,a));
  colour=mix(vec3(.335,.332,.29),vec3(.255,.219,.191),tie*tiny)+rough;
  if(kind<6.5)colour=mix(colour,vec3(.32,.33,.298)+rough,.45);
  colour-=.14*ink(a-.71,.16,pu);
  colour+=vec3(.58,.58,.574)*rail;
  lamp=.025;
 } else if(kind>13.5){
  paint=1.;
 } else if(kind>11.5){
   colour=kind>12.5?vec3(.397,.407,.407):vec3(.564,.557,.53);
   colour+=rough*.6;
   if(kind<12.5&&min(attr.y,attr.z)<2.2)discard;
 } else {
  vec3 paver=gravel?vec3(.52,.46,.39):vec3(.549,.527,.502);
  float stoneJoints=ink(groove(t*1.65)*.605,.013,pv)+ink(groove(lateral*1.65)*.605,.012,pu);
  colour=paver+rough-.102*tiny*stoneJoints;
  if(abs(kind-9.)<.1)colour=vec3(.46,.267,.233)+rough;
  if(kind>10.5)colour-=.23*ink(groove(t/.32)*.32,.052,pv);
  colour-=.051*ink(edge,.07,pu);
 }
 colour=mix(colour,vec3(.884,.872,.82)+rough*1.3,paint*lines*.91);
 vec3 dir=normalize(cameraPosition-wp);
 float gloss=pow(max(0.,dot(dir,reflect(-sun,vec3(0.,0.,1.)))),26.)*.12;
 float shade=shadow(wp);
 vec3 bright=colour*mix(vec3(.69,.725,.777),vec3(1.,.992,.957),clamp(sun.z*1.6,0.,1.));
 vec3 dark=colour*vec3(.212,.233,.296)+lamp*vec3(.97,.672,.418);
 vec3 col=mix(dark,bright*shade+gloss*shade,day)+dusk*colour*vec3(.145,.16,.196);
 col+=lamp*vec3(.62,.425,.26)*dusk*.56;
 float dist=length(cameraPosition-wp);
 bool nearby=(kind>7.5&&kind<12.5)||kind>13.5;
 float opacity=(kind>13.5?.93:nearby?.68:kind<.5?.78:.97)*(1.-smoothstep(nearby?700.:2200.,nearby?1680.:4200.,dist));
 if(opacity<.02)discard;
 gl_FragColor=vec4(aerial(col,wp),opacity);
}`

const objectV = `
attribute vec4 paint;
attribute vec2 axle;
varying vec3 wp,n;
varying vec4 tint;
varying vec3 animation;
void main(){
 vec3 p=position;
 vec3 N=normal;
 if(axle.y>0.){
   float a=instanceMatrix[2][3]/axle.y;
   float c=cos(a),s=sin(a);
   mat2 rot=mat2(c,-s,s,c);
   p.xz=axle+rot*(p.xz-axle);
   N.xz=rot*N.xz;
 }
 wp=(instanceMatrix*vec4(p,1.)).xyz;
 n=mat3(instanceMatrix)*N;
 tint=paint;
 animation=vec3(instanceMatrix[0][3],abs(instanceMatrix[0][1])>abs(instanceMatrix[0][0])?18.:0.,instanceMatrix[1][3]);
 #ifdef USE_INSTANCING_COLOR
 if(paint.w>.5&&paint.w<1.5)tint.rgb=instanceColor;
 #endif
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
const objectF =
  atm +
  `
varying vec3 wp,n;
varying vec4 tint;
varying vec3 animation;
void main(){
 if(animation.x>0.&&animation.x<1.&&hash(gl_FragCoord.xy)>animation.x)discard;
 vec3 N=normalize(n),eye=normalize(cameraPosition-wp);
 float kind=tint.w;
 float lambert=max(0.,dot(N,sun));
 float diffuse=.57+.18*N.z+.46*lambert;
 vec3 colour=tint.rgb*mix(vec3(.164,.193,.279),vec3(.93,.947,.976),day)*diffuse;
 colour+=tint.rgb*vec3(.215,.173,.162)*dusk;
 if(kind>1.5&&kind<2.5) {
   vec3 refl=reflect(-eye,N);
   float rim=1.-abs(dot(N,eye));
   colour+=mix(vec3(.022,.048,.077),skyColor(refl)*.71,.12+.7*rim);
   colour+=vec3(.09,.072,.054)*night;
 }
 if(kind>.5&&kind<2.5){
   vec3 refl=reflect(-eye,N);
   float rim=pow(1.-abs(dot(N,eye)),2.);
   float ridge=.24+.31*hash(floor(refl.xy*6.));
   vec3 env=mix(vec3(.146,.166,.193)*(.2+.8*day),skyColor(refl),smoothstep(ridge-.12,ridge+.12,refl.z));
   colour+=env*(kind>1.5?.24+.275*rim:.073+.24*rim);
 }
 float shine=pow(max(.0,dot(reflect(-eye,N),sun)),62.);
 colour+=shine*(kind>.5?.59:.1)*day;
 colour*=shadow(wp);
 if(kind>2.5&&kind<3.5)colour+=tint.rgb*(.43+.46*dusk+1.36*night);
 if(kind>3.5&&kind<4.5)colour+=tint.rgb*(.04+1.33*animation.z+.42*night);
 if(kind>4.5&&kind<5.5)colour+=tint.rgb*(.12+1.7*night);
 if(kind>5.5&&kind<6.5)colour+=tint.rgb*(.42+.53*night);
 if(kind>6.5&&kind<9.5){
   float phase=mod(moveT+animation.y,36.);
   bool activeLamp=kind<7.5?phase<18.:kind<8.5?phase>=20.:phase>=18.&&phase<20.;
   colour=tint.rgb*(activeLamp?1.32:.17);
 }
 gl_FragColor=vec4(aerial(colour,wp),1.);
}`
const shadowV = `
uniform float night;
varying vec2 coords;
varying vec4 lamp;
void main(){
 float mode=instanceMatrix[1][3];
 lamp=vec4(instanceMatrix[0][3],mod(mode,2.)*night,step(1.5,mode)*night,instanceMatrix[2][3]);
 vec3 localPos=position;
 localPos.x+=uv.x*lamp.y*1.12-(1.-uv.x)*lamp.z*.284;
 localPos.y*=1.+.62*max(lamp.y,lamp.z);
 coords=localPos.xy*2.;
 vec3 p=(instanceMatrix*vec4(localPos,1.)).xyz;
 gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`
const shadowF = `
varying vec2 coords;
varying vec4 lamp;
void main(){
 float d=length(pow(abs(coords),vec2(2.5)));
 float shade=.57*(1.-smoothstep(.16,1.12,d));
 float head=max(0.,coords.x-.72);
 float off=abs(coords.y)-.39;
 float beam=off/(.17+.19*head);
 float white=lamp.y*smoothstep(.72,1.,coords.x)*exp(-head*1.21-beam*beam)*.49;
 float red=lamp.z*(1.-smoothstep(-.86,-.65,coords.x))*exp(-abs(coords.x+.91)*6.8-off*off*21.)*(.23+.32*lamp.w);
 vec3 colour=vec3(.009,.013,.024)*shade+vec3(.961,.903,.772)*white+vec3(.92,.08,.024)*red;
 float alpha=shade+white+red;
 gl_FragColor=vec4(colour/max(.001,alpha),lamp.x*alpha);
}`
const wireV = `
varying vec3 wp;
void main(){
 wp=position;
 gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
}`
const wireF =
  atm +
  `
varying vec3 wp;
void main(){
 float alpha=(1.-smoothstep(76.,255.,length(cameraPosition-wp)))*.58;
 gl_FragColor=vec4(vec3(.035,.044,.065),alpha);
}`
export function createMaterials(uniforms) {
  const mat = (vertexShader, fragmentShader, rest = {}) =>
    new T.ShaderMaterial({ uniforms, vertexShader, fragmentShader, ...rest })
  return {
    // Draw before other transparent objects. Depth testing remains enabled.
    road: mat(roadV, roadF, {
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      depthWrite: true,
      polygonOffset: true,
      polygonOffsetFactor: -0.8,
      polygonOffsetUnits: -1
    }),
    object: mat(objectV, objectF, { side: T.DoubleSide }),
    contact: mat(shadowV, shadowF, {
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -2
    }),
    wire: mat(wireV, wireF, { transparent: true, depthWrite: false })
  }
}
