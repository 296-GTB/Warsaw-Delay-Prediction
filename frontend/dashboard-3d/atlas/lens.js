import * as T from 'three'
const vs = 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'
const blur = `uniform sampler2D frame;uniform vec2 axis;uniform float extract;
varying vec2 v;
vec3 sampleLight(vec2 u){
 vec3 s=texture2D(frame,u).rgb;
 float l=max(max(s.r,s.g),s.b);
 return s*mix(1.,smoothstep(.59,.98,l),extract);
}
void main(){
 vec3 c=sampleLight(v)*.22703;
 c+=(sampleLight(v+axis*1.3846)+sampleLight(v-axis*1.3846))*.31621;
 c+=(sampleLight(v+axis*3.23077)+sampleLight(v-axis*3.23077))*.07027;
 gl_FragColor=vec4(c,1.);
}`
const final = `uniform sampler2D frame;uniform sampler2D glow;uniform vec2 pixel;
uniform float night;uniform float dusk;
uniform sampler2D distanceBuffer;
uniform vec2 clipping;
varying vec2 v;
float depthAt(vec2 xy){
 float d=texture2D(distanceBuffer,xy).x;
 return clipping.x/(1.-d*(1.-clipping.x/clipping.y));
}
// Opposite samples cancel the first-order slope on flat ground and walls.
float contact(float z){
 if(z>3100.)return 1.;
 float sum=0.;
 float worldPixel=z*.76773*pixel.y;
 float radius=clamp(4.5/worldPixel,2.8,29.);
 float angle=6.28*fract(dot(floor(gl_FragCoord.xy),vec2(.442,.734)));
 vec2 dir=vec2(cos(angle),sin(angle));
 for(int i=0;i<6;i++){
   float rad=radius*(.21+.158*float(i));
   vec2 stepv=dir*pixel*rad;
   vec2 dz=z-vec2(depthAt(v+stepv),depthAt(v-stepv));
   vec2 h=dz*inversesqrt(dz*dz+vec2(rad*rad*worldPixel*worldPixel));
   h*=1.-smoothstep(1.3,11.+rad*worldPixel,abs(dz));
   sum+=max(0.,h.x+h.y-.105);
   dir=mat2(-.737,.675,-.675,-.737)*dir;
 }
 return 1.-min(.31,sum*.056)*(1.-smoothstep(1680.,3100.,z));
}
void main(){
 vec3 c=texture2D(frame,v).rgb;
 vec3 av=(texture2D(frame,v+pixel*vec2(.65,0.)).rgb+texture2D(frame,v-pixel*vec2(.65,0.)).rgb
 +texture2D(frame,v+pixel*vec2(0.,.65)).rgb+texture2D(frame,v-pixel*vec2(0.,.65)).rgb)*.25;
 float edge=length(av-c);
 c=mix(c,av,.27*smoothstep(.04,.55,edge));
 c*=contact(depthAt(v));
 vec3 bright=texture2D(glow,v).rgb;
 c+=bright*(.07+.46*night);
 c=clamp(c,0.,1.);
 vec3 shadows=vec3(.002,.012,.030);
 float luma=dot(c,vec3(.2126,.7152,.0722));
 vec3 split=mix(vec3(.83,.99,1.123),vec3(1.09,1.02,.92),smoothstep(.075,.72,luma));
 c=mix(c,c*split,.28+.45*night);
 c=c*(1.105-.11*c)+shadows*(1.-luma);
 c=mix(vec3(dot(c,vec3(.213,.715,.072))),c,1.07);
 float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 c+=(grain-.5)*.016;
 gl_FragColor=vec4(c,1.);
}`
export class Lens {
  constructor(renderer, u) {
    this.r = renderer
    this.c = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    this.film = new T.WebGLRenderTarget(1, 1, {
      samples: Math.min(renderer.capabilities.maxSamples, 4),
      depthTexture: new T.DepthTexture(1, 1, T.UnsignedIntType)
    })
    this.fx = [0, 1].map(() => new T.WebGLRenderTarget(1, 1, { depthBuffer: false }))
    const mat = (fragmentShader, uniforms) =>
      new T.ShaderMaterial({
        vertexShader: vs,
        fragmentShader,
        uniforms,
        depthWrite: false,
        depthTest: false
      })
    this.blur = mat(blur, { frame: { value: null }, axis: { value: new T.Vector2() }, extract: { value: 0 } })
    this.final = mat(final, {
      frame: { value: this.film.texture },
      distanceBuffer: { value: this.film.depthTexture },
      clipping: { value: new T.Vector2() },
      glow: { value: this.fx[1].texture },
      night: u.night,
      dusk: u.dusk,
      pixel: { value: new T.Vector2() }
    })
    this.plane = new T.Mesh(new T.PlaneGeometry(2, 2), this.blur)
    this.plane.frustumCulled = false
  }
  render(scene, camera) {
    const r = this.r,
      w = r.domElement.width,
      h = r.domElement.height
    if (this.film.width !== w || this.film.height !== h) {
      this.film.setSize(w, h)
      for (let target of this.fx) target.setSize(Math.ceil(w / 3), Math.ceil(h / 3))
      this.final.uniforms.pixel.value.set(1 / w, 1 / h)
    }
    this.final.uniforms.clipping.value.set(camera.near, camera.far)
    r.setRenderTarget(this.film)
    r.render(scene, camera)
    this.plane.material = this.blur
    let u = this.blur.uniforms
    for (let i = 0; i < 2; i++) {
      u.extract.value = i === 0 ? 1 : 0
      u.axis.value.set(i === 0 ? 2 / w : 0, i === 0 ? 0 : 3 / h)
      u.frame.value = i === 0 ? this.film.texture : this.fx[0].texture
      r.setRenderTarget(this.fx[i])
      r.render(this.plane, this.c)
    }
    this.plane.material = this.final
    r.setRenderTarget(null)
    r.render(this.plane, this.c)
  }
}
