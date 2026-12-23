// Display-referred colour grading shared by the aerial mosaic, the city and the atmosphere.
export const atm = `
uniform float day,dusk,clockT,extent,foggy,night,moveT;
uniform vec3 sun,focus;
uniform sampler2D shadowTex;
uniform mat4 shadowMat;
float hash(vec2 p){
 vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.103,.0973));
 p3+=dot(p3,p3.yzx+33.33);
 return fract((p3.x+p3.y)*p3.z);
}
float noise(vec2 p){
 vec2 a=floor(p),f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2(1,0)),f.x),mix(hash(a+vec2(0,1)),hash(a+1.),f.x),f.y);
}
uniform float resolutionShadow;
float cirrus(vec2 p){
 mat2 wind=mat2(1.70,-1.23,1.23,1.70);
 float v=.52*noise(p);
 p=wind*p;v+=.26*noise(p);
 p=wind*p;v+=.125*noise(p);
 p=wind*p;v+=.064*noise(p);
 p=wind*p;v+=.031*noise(p);
 return v;
}
vec3 skyColor(vec3 ray){
 float z=max(.0,ray.z);
 float warmth=pow(clamp(dot(ray,normalize(vec3(sun.xy,max(sun.z,.005)))),0.,1.),4.);
 float clear=1.-exp(-4.2*z);
 vec3 horizon=mix(vec3(.092,.119,.172),vec3(.736,.798,.863)+vec3(.12,.078,.025)*warmth,day);
 vec3 top=mix(vec3(.008,.015,.037),vec3(.19,.406,.657),day);
 horizon=mix(horizon,mix(vec3(.496,.55,.654),vec3(.998,.644,.382),warmth),dusk);
 top=mix(top,vec3(.129,.257,.435),dusk);
 return mix(horizon,top,pow(clear,.79));
}
vec3 aerial(vec3 col,vec3 world){
 float dist=length(world-cameraPosition);
 vec3 ray=normalize(world-cameraPosition);
 float depth=1.-exp(-pow(dist/(1880.+extent*2.13),1.53)*foggy);
 float grazing=smoothstep(-.155,.012,ray.z);
 depth=max(depth,(1.-smoothstep(80.,390.,extent))*smoothstep(450.,1150.,dist)*.97);
 depth=max(depth,grazing*smoothstep(1250.,4600.,dist)*.99);
 vec3 air=skyColor(ray)*mix(mix(.69,.86,day),1.,smoothstep(-.2,.0,ray.z));
 air=mix(air,vec3(.305,.362,.466),dusk*.59*smoothstep(.04,.13,-ray.z));
 return mix(col,air,depth);
}
float shadow(vec3 p){
 if(day<.04||sun.z<.025||extent>6700.)return 1.;
 vec3 q=(shadowMat*vec4(p,1.)).xyz*.5+.5;
 if(any(greaterThan(abs(q-.5),vec3(.499))))return 1.;
 float lit=0.;
 vec2 f=fract(q.xy*resolutionShadow-.5);
 vec2 corner=(floor(q.xy*resolutionShadow-.5)+.5)/resolutionShadow;
 float bias=.00016+min(.0006,.000038/max(.07,sun.z));
 for(int i=0;i<2;i++)for(int j=0;j<2;j++){
   vec2 offset=vec2(float(i),float(j));
   vec2 w=mix(1.-f,f,offset);
   lit+=w.x*w.y*step(q.z-bias,texture2D(shadowTex,corner+offset/resolutionShadow).r);
 }
 return mix(.58+.42*lit,1.,smoothstep(.415,.49,max(abs(q.x-.5),abs(q.y-.5))));
}
`
export const skyVertex = `
varying vec3 dir;
void main(){
 dir=position;
 vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
 gl_Position=p.xyww;
}`
export const skyFragment =
  atm +
  `
varying vec3 dir;
void main(){
 vec3 r=normalize(dir);
 vec3 c=skyColor(r);
 float t=clamp(dot(r,sun),0.,1.);
 vec2 uv=r.xy/max(.025,r.z+.07)+moveT*vec2(.003,.0003);
 vec2 p=uv*vec2(.79,2.7);
 float banks=cirrus(p);
 float filaments=cirrus(uv*vec2(.48,8.5)+banks*.8);
 float amount=clamp(smoothstep(.52,.76,banks)*.79+smoothstep(.50,.77,filaments)*.29,0.,.9);
 vec3 cloud=mix(vec3(.08,.106,.166),mix(vec3(.675,.727,.803),vec3(1.,.992,.951),smoothstep(.53,.73,banks)),day);
 cloud+=vec3(.686,.35,.15)*pow(t,5.)*dusk;
 c=mix(c,cloud,amount*smoothstep(.006,.085,r.z));
 c+=vec3(1.,.831,.559)*(pow(t,624.)*.33+smoothstep(.99995,.999992,t)*1.6+pow(t,24.)*.21)*smoothstep(-.08,.04,sun.z);
 c+=.38*step(.9996,hash(floor(r.xy*673.)))*night*smoothstep(.05,.42,r.z);
 gl_FragColor=vec4(c+.011*(hash(gl_FragCoord.xy)-.5),1.);
}`
export const pv = `
varying vec3 wp;varying vec2 vUv;
void main(){wp=(modelMatrix*vec4(position,1.)).xyz;vUv=uv;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}`
export const ground =
  atm +
  `
varying vec2 vUv;varying vec3 wp;
uniform sampler2D photo,network;
uniform vec4 box;
uniform float style,has;
void main(){
 vec2 uv=(wp.xy-box.xy)/(box.zw-box.xy);
 vec3 v=texture2D(network,uv).rgb;
 vec3 p=texture2D(photo,vUv).rgb;
 vec3 base=mix(vec3(.227,.292,.235),vec3(.375,.393,.408),v.g);
 base=mix(base,vec3(.076,.235,.293),v.b);
 base+=v.r*.35;
 p=mix(base,p,has*(1.-style));
 float luma=dot(p,vec3(.24,.57,.19));
 p=mix(p,vec3(luma),.15);
 vec3 dark=p*vec3(.169,.234,.318)+vec3(.002,.009,.021);
 float df=length(wp-cameraPosition)/max(extent,300.);
 float roads=clamp(v.r*mix(.33,.94,smoothstep(1.4,3.8,df)+.6*smoothstep(2500.,16500.,extent)),0.,1.);
 dark+=roads*vec3(.88,.464,.185)*(.69+.32*noise(wp.xy*.028));
 dark+=v.g*vec3(.052,.031,.011)*noise(wp.xy*.15)*smoothstep(1.2,2.4,df);
 vec3 warm=p*vec3(1.04,1.,.935)*mix(.5,1.,day);
 warm=mix(warm,p*vec3(.62,.605,.69),dusk);
 vec3 col=mix(dark,warm,day);
 float sh=shadow(wp);
 col*=mix(vec3(.61,.73,.85),vec3(1.045,1.02,1.),smoothstep(.55,1.,sh));
 col+=day*day*(noise(wp.xy*3.1)-.5)*.032;
 col+=dusk*p*vec3(.14,.125,.18);
if(v.b>.56&&v.r<.15&&extent<12000.){
  vec3 ray=normalize(wp-cameraPosition);
  vec2 flow=wp.xy*vec2(.13,.83)+vec2(.08,-.075)*moveT;
  vec3 normal=normalize(vec3(noise(flow)-.5,noise(flow+11.)-.5,8.));
  vec3 refl=reflect(ray,normal);
  float fr=pow(1.-clamp(-ray.z,.0,1.),3.);
  vec3 water=skyColor(refl)*(.17+.5*fr);
  water+=vec3(1.,.75,.41)*pow(max(dot(refl,sun),0.),160.)*(day+.28*dusk);
  float wake=noise(vec2(wp.x*.1+noise(flow)*3.,wp.y*.014));
  water+=vec3(.51,.32,.16)*pow(wake,7.)*night*fr;
  col=mix(col,water,smoothstep(.56,.91,v.b)*.7);
 }
 gl_FragColor=vec4(aerial(col,wp),1.);
}
`
export const cityVertex = `
attribute float alt;
attribute vec4 info;
attribute vec3 tint,detail;
attribute vec2 axis;
varying vec4 vInfo;
varying vec3 wp,vc,vDetail;
varying vec2 norm;
varying float localHeight;
void main(){
 wp=position;
 localHeight=wp.z-alt;vc=tint;norm=axis;vInfo=info;vDetail=detail;
 gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
}`
export const cityFragment =
  atm +
  `
varying float localHeight;
varying vec4 vInfo;
varying vec3 wp,vc,vDetail;
varying vec2 norm;
uniform sampler2D photo;
uniform float has;
float strip(float x,float edge,float aa){return 1.-smoothstep(edge-aa,edge+aa,abs(x));}
vec3 mirror(vec3 r,float seed,vec3 pos){
 float a=atan(r.y,r.x)*9.+seed+dot(pos.xy,vec2(.00076,.00104));
 float h=noise(vec2(floor(a*1.6),seed))*.16-.045;
 vec3 sky=skyColor(r);
 vec2 block=vec2(floor(a*1.65),seed);
 vec3 ground=mix(vec3(.047,.075,.126),vec3(.28,.306,.341),day)*(.68+.68*noise(vec2(a*5.,r.z*32.)));
 ground+=step(.88,hash(floor(vec2(a*7.,r.z*55.))))*night*vec3(.44,.278,.154);
 sky=mix(sky,vec3(.947,.952,.961),.56*day*smoothstep(.4,.8,noise(r.xy*6./max(.08,r.z+.19))));
 return mix(ground,sky,smoothstep(h-.018,h+.01,r.z));
}
void main(){
 float kind=vInfo.z, seed=vInfo.w;
 vec3 eye=normalize(cameraPosition-wp);
 float dist=length(cameraPosition-wp),direct=shadow(wp);
 float sunlit=smoothstep(.55,1.,direct);
 float z=localHeight;
 vec3 col;
 if(kind<.5){
  vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));if(n.z<-.01)n=-n;
  vec3 tex=texture2D(photo,vInfo.xy).rgb;
  float edge=smoothstep(0.,.003,min(min(vInfo.x,vInfo.y),min(1.-vInfo.x,1.-vInfo.y)));
  vec3 paint=mix(vc,tex,has*edge*(kind< -1.5?.0:kind<-.5?.675:.88));
  float ndl=max(0.,dot(n,sun));
  if(kind< -1.5)ndl=abs(dot(n.xy,sun.xy))*.48;
  float textureDetail=noise(wp.xy*5.2)*.036;
  if(kind<-.5)textureDetail+=.028*sin((wp.x+wp.y)*10.)*(1.-smoothstep(80.,315.,dist));
  float occ=.78+.125*n.z+.17*n.x+.095*n.y+textureDetail;
  if(kind< -1.5){
    n.z=0.;
    textureDetail=noise(wp.xy*.12)*.027;
    occ=.77+.12*n.x+.097*n.y+textureDetail;
  }
  vec3 lit=paint*(vec3(.643,.729,.82)+sunlit*vec3(.635,.51,.363)*(.36+ndl));
  col=mix(paint*vec3(.122,.173,.255),lit,day)*occ;
  col+=dusk*paint*vec3(.115,.115,.138);
 }else{
  vec3 n=vec3(norm,0.);
  float lambert=max(0.,dot(n,sun))*sunlit;
  float top=vInfo.y;
  bool glass=abs(kind-2.)<.1;
  bool stone=abs(kind-3.)<.1;
  bool shed=abs(kind-4.)<.1;
  bool housing=abs(kind-5.)<.1;
  bool villa=abs(kind-6.)<.1;
  bool remodel=kind>6.5;
  float storey=max(2.4,vDetail.x);
  float pitch=glass?1.32+seed*.66:stone?3.29:housing?3.11:villa?3.01:2.41+seed*.77;
  float u=vInfo.x+vDetail.y;
  vec2 pane=vec2(u/pitch,z/storey);
  vec2 id=floor(pane);vec2 f=fract(pane);
  vec2 d=max(fwidth(pane)*.54,vec2(.002));
  float rs=hash(id+seed*657.);
  float fl=hash(vec2(id.y,seed*33.));
  float viewAngle=abs(dot(eye,n));
  float level=smoothstep(.0,10.,z);
  vec3 illum=mix(vec3(.092,.136,.196),vec3(.473,.549,.652),day);
  illum+=dusk*vec3(.18,.155,.132)+vec3(.69,.555,.429)*lambert*(day+dusk*.32);
  vec3 wall=vc*illum*(.89+.065*norm.x+.057*norm.y+.065*seed);
  float brick=step(.5,vDetail.z)*(1.-step(1.5,vDetail.z));
  vec2 block=vec2(u*3.71,z*12.7);
  block.x+=.5*mod(floor(block.y),2.);
  wall*=1.+brick*(hash(floor(block))-.41)*.32*(1.-smoothstep(16.,105.,dist));
  wall*=.97+.052*noise(vec2(u*.53,z*.074)+seed);
  bool shop=z<3.6&&top>11.&&!stone&&!shed;
  vec2 width=glass?vec2(.473,.434):stone?vec2(.216,.331):villa?vec2(.244,.232):vec2(.288,.253);
  if(shop)width=vec2(.399,.384);
  float balcony=float(housing&&mod(id.x+floor(seed*8.),3.)==0.&&z>3.2);
  width+=balcony*vec2(.138,.089);
  vec2 edge=1.-smoothstep(width-d,width+d,abs(f-.5));
  float win=edge.x*edge.y;
  if(shed||remodel)win*=.045;
  float lintel=strip(f.y-.53,.016,d.y);
  float mullion=strip(f.x-.5,.015,d.x);
  float rim=strip(min(f.y,1.-f.y),.034,d.y);
  float topEdge=smoothstep(top-.49,top-.10,z);
  float frieze=strip(top-z-.45,.21,d.y*3.);
  vec2 frame=1.-smoothstep(width+.024-d,width+.024+d,abs(f-.5));
  float reveal=clamp(frame.x*frame.y-win,.0,1.);
  wall*=1.-.41*reveal-.17*rim;
  wall+=frieze*illum*.125;
  if(stone){
   float colonnade=strip(f.x-.91,.064,d.x);
   wall*=.94+.28*colonnade-.19*rim;
   wall+=(.17+.42*pow(1.-f.x,3.))*night*vec3(1.01,.703,.464)*(.49+.51*smoothstep(.0,29.,z));
   wall+=topEdge*night*vec3(.72,.58,.34);
  }
  vec3 ray=reflect(-eye,n);
  vec3 reflected=mirror(ray,seed,wp);
  float glare=pow(max(0.,dot(ray,sun)),262.)*day*sunlit;
  vec3 paneCol=mix(vec3(.064,.091,.115),reflected,glass?.68:.37)*(.83+.18*rs+.125*fl);
  paneCol+=vec3(1.,.793,.493)*glare;
  float blind=(1.-smoothstep(.0,.018+d.y,abs(f.y-.87)))*.5;
  blind+=step(.81,rs)*smoothstep(.36+fl*.34,.39+fl*.34+d.y,f.y);
  paneCol=mix(paneCol,vec3(.716,.699,.641)*illum,blind*.64);
  float office=hash(vec2(floor(id.x*.31)+seed*31.,id.y));
  float occupied=glass?step(.695,rs*.23+fl*.331+office*.446+seed*.104):step(.75,rs*.9+fl*.189);
  float glazing=occupied*night*(.66+.31*fl);
  vec3 light=mix(vec3(1.02,.566,.282),vec3(1.19,.973,.681),hash(id+23.4));
  if(glass)light=mix(light,vec3(.715,.878,.973),step(.46,seed*.67+fl*.33));
  light*=.65+.481*rs;
  light*=.53+.63*f.y;
  paneCol=mix(paneCol,light,glazing);
  paneCol*=1.-.46*mullion-.163*lintel;
  if(glass){
   wall=mix(wall,paneCol,.48);
   float band=step(.54,seed)*(.5+.5*cos(pane.x*1.57));
   wall+=vec3(.106,.133,.16)*rim;
   paneCol+=vec3(.038,.062,.086)*band;
   wall+=topEdge*night*vec3(.233,.304,.378);
  }
  float cap=1.-smoothstep(.34,1.26,d.x+d.y);
  float visible=win*cap+(1.-cap)*(glass?.76:.23)*float(!shed);
  col=mix(wall,paneCol,visible);
  if(balcony>.5){
   float rail=strip(f.y-.21,.018,d.y)+.69*strip(fract(f.x*9.)-.5,.067,d.x*9.)*step(f.y,.22);
   col=mix(col,vc*illum*.52,clamp(rail,0.,1.));
   col*=1.-.45*strip(f.y-.97,.026,d.y);
  }
  if(remodel){
    float scaffold=max(strip(f.x-.5,.025,d.x),strip(f.y-.5,.026,d.y));
    col=mix(vec3(.42,.476,.49),vec3(.78,.801,.82),scaffold)*illum;
    col*=.83+.18*noise(vec2(u,z)*.152);
  }
  col*=mix(.67,1.,level);
  col+=night*vec3(.119,.067,.028)*(1.-level)*(.47+noise(wp.xy*.13));
 }
 gl_FragColor=vec4(aerial(col,wp),1.);
}`
export const starV =
  atm +
  `
attribute vec2 props;
#ifdef TRAFFIC
attribute vec3 speed;
#endif
uniform float px;
varying vec4 glow;
void main(){
 vec3 p=position;
 float size=props.x;float k=props.y;
 float alpha=night;
 #ifdef TRAFFIC
 float frac=fract(speed.y+moveT*10./max(speed.z,1.));
 p.xy+=props.xy*mix(frac,1.-frac,step(0.,-speed.x));
 size=1.89;k=speed.x>0.?3.:4.;
 alpha=(.19+.81*night)*smoothstep(.0,.09,min(frac,1.-frac));
 #endif
 vec4 mv=viewMatrix*vec4(p,1.);
 if(k>1.5&&k<2.5)alpha*=.55+.45*sin(moveT*3.);
 gl_PointSize=clamp(px*size*4.4/max(-mv.z,1.),2.,48.);
 vec3 c=k<.5?vec3(1.,.553,.191):k<1.5?vec3(.756,.887,1.):k<2.5?vec3(1.,.083,.017):k<3.5?vec3(.836,.935,1.):vec3(1.,.14,.056);
 glow=vec4(c,alpha*(1.-smoothstep(1.7,3.7,-mv.z/extent)));
 gl_Position=projectionMatrix*mv;
}`
export const starF = `varying vec4 glow;
void main(){
 float r=length(gl_PointCoord-.5)*2.;
 gl_FragColor=vec4(glow.rgb,glow.w*(exp(-r*r*5.)*.27+exp(-r*r*79.)*1.75));
}`
