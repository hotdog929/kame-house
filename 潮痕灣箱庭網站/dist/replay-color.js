import * as T from 'three';
import {createPhotographicOptics} from './photographic-optics.js';

// Work in scene-linear RGB until display encoding. Compress luminance first,
// then fit chroma to the display while retaining its direction around neutral.
const colorResponse = `
vec3 replayColor(vec3 light, float daylight, vec2 screenUV) {
  float radius2=dot(screenUV-.5,screenUV-.5);
  vec3 exposed=max(vec3(0.),light)*mix(1.13,1.32,daylight)*(1.-.22*radius2);
  const vec3 weights=vec3(.2126,.7152,.0722);
  float y=dot(exposed,weights);
  if(y<.000001) return vec3(0.);
  float low=y*mix(.42,1.,smoothstep(0.,.19,y));
  const float shoulder=.31;
  float excess=max(y-shoulder,0.);
  float mapped=min(low,shoulder)+excess/pow(1.+pow(excess/(1.-shoulder),1.22),1./1.22);
  vec3 chroma=(exposed/y-1.)*mapped;
  float saturation=mix(.84,.92,smoothstep(.05,.55,y));
  chroma*=saturation;
  float top=max(max(chroma.r,chroma.g),chroma.b);
  float bottom=-min(min(chroma.r,chroma.g),chroma.b);
  float gamut=max(top/max(1.-mapped,.0001),bottom/max(mapped,.0001));
  float compression=max(0.,gamut-.80);
  chroma/=1.+compression*compression/(compression+.20);
  vec3 graded=clamp(vec3(mapped)+chroma,0.,1.);
  #ifdef TONE_MAPPING
    // Preserve the established midtone grade and use the renderer's ACES shoulder for HDR highlights.
    graded=mix(graded,toneMapping(exposed),smoothstep(.65,2.4,y));
  #endif
  return graded;
}
`;

// Devices without a floating-point render target apply the same color curve
// directly on the two visible layers, before either is encoded for the canvas.
export function directReplayOutput(fragment) {
  return 'uniform bool replayEnabled;\n'+colorResponse+fragment.replace(
    '#include <tonemapping_fragment>',
    `if(replayEnabled){
       gl_FragColor.rgb=replayColor(gl_FragColor.rgb/max(.0001,gl_FragColor.a),daylight,gl_FragCoord.xy/viewport);
     }else{
       #include <tonemapping_fragment>
     }`).replace('#include <colorspace_fragment>',
       '#include <colorspace_fragment>\n if(replayEnabled) gl_FragColor.rgb*=gl_FragColor.a;');
}

export function createReplayCamera(scene,sky,depthTexture,captureScale) {
  const targetOptions={type:T.HalfFloatType,depthBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter};
  const frame=new T.WebGLRenderTarget(1,1,targetOptions);
  const highlights=new T.WebGLRenderTarget(1,1,targetOptions);
  const optics=createPhotographicOptics(scene,sky,frame.texture,depthTexture,captureScale);
  highlights.texture.minFilter=T.LinearMipmapLinearFilter;
  highlights.texture.generateMipmaps=true;
  const camera=new T.Camera();
  const uniforms={frame:{value:frame.texture},highlights:{value:highlights.texture},
    opticalLight:{value:optics.texture},pixel:{value:new T.Vector2()},daylight:sky.daylight};
  const vertexShader='varying vec2 screenUV;void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}';
  const geometry=new T.PlaneGeometry(2,2);
  function pass(fragmentShader,toneMapped=false) {
    const material=new T.ShaderMaterial({uniforms,vertexShader,fragmentShader,depthTest:false,depthWrite:false,toneMapped});
    const scene=new T.Scene();
    const quad=new T.Mesh(geometry,material);
    quad.frustumCulled=false;
    scene.add(quad);
    return scene;
  }
  const gather=pass(`
    varying vec2 screenUV;
    uniform sampler2D frame;
    uniform vec2 pixel;
    uniform float daylight;
    vec3 bright(vec2 uv){
      vec3 c=texture2D(frame,uv).rgb;
      float y=dot(c,vec3(.2126,.7152,.0722));
      return c*(1.-exp(-max(0.,y-mix(.60,1.22,daylight))))/max(1.,y/6.);
    }
    void main(){
      vec2 d=1.1*pixel;
      vec3 glow=bright(screenUV+d)+bright(screenUV-d)
               +bright(screenUV+vec2(-d.x,d.y))+bright(screenUV+vec2(d.x,-d.y));
      gl_FragColor=vec4(glow*.25,1.);
    }`);
  const finish=pass(colorResponse+`
    varying vec2 screenUV;
    uniform sampler2D frame,highlights,opticalLight;
    uniform vec2 pixel;
    uniform float daylight;
    void main(){
      vec4 sampleColor=texture2D(frame,screenUV);
      if(sampleColor.a<=.0001){gl_FragColor=vec4(0.);return;}
      vec2 d=pixel*max(4.,.007/pixel.y);
      vec3 glow=texture2D(highlights,screenUV).rgb*.25;
      glow+=(texture2D(highlights,screenUV+vec2(d.x,0.)).rgb+texture2D(highlights,screenUV-vec2(d.x,0.)).rgb
           +texture2D(highlights,screenUV+vec2(0.,d.y)).rgb+texture2D(highlights,screenUV-vec2(0.,d.y)).rgb)*.125;
      glow+=(texture2D(highlights,screenUV+d).rgb+texture2D(highlights,screenUV-d).rgb
           +texture2D(highlights,screenUV+vec2(-d.x,d.y)).rgb+texture2D(highlights,screenUV+vec2(d.x,-d.y)).rgb)*.0625;
      vec3 radiance=sampleColor.rgb/sampleColor.a;
      vec3 wideGlow=textureLod(highlights,screenUV,2.).rgb*.056+textureLod(highlights,screenUV,3.5).rgb*.028;
      vec3 optical=texture2D(opticalLight,screenUV).rgb;
      gl_FragColor=vec4(replayColor(radiance+.085*glow+wideGlow+optical,daylight,screenUV),sampleColor.a);
      #include <colorspace_fragment>
      gl_FragColor.rgb*=sampleColor.a;
    }`,true);
  return {
    begin(renderer,size){
      frame.setSize(size.x,size.y);
      highlights.setSize(Math.max(1,Math.ceil(size.x/4)),Math.max(1,Math.ceil(size.y/4)));
      uniforms.pixel.value.set(1/size.x,1/size.y);
      renderer.setRenderTarget(frame);
    },
    present(renderer,viewCamera,size){
      optics.render(renderer,viewCamera,size);
      renderer.setRenderTarget(highlights);renderer.render(gather,camera);
      renderer.setRenderTarget(null);renderer.render(finish,camera);
    }
  };
}
