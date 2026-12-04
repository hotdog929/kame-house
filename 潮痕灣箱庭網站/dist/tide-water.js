import * as T from 'three';
import {illustratedIsland} from './illustrated-island.js';
import {waterImpactUniforms,waterStrikeShader} from './water-impact.js';
import {swellTerms} from './surface-waves.js';
import {createReefFish,reefFishRefraction} from './reef-fish.js';
import {islandSky} from './island-sky.js';

// Both the mesh and the reflection/refraction shader evaluate this wave field in metres.
const swell = `
uniform float seaTime, wind;
uniform sampler2D coastField;
float coastAt(vec2 p) {
  vec2 clamped=clamp(p,-vec2(27.,24.),vec2(27.,24.));
  return texture2D(coastField,clamped/vec2(54.,48.)+.5).r*32.-24.-length(p-clamped);
}
vec3 wave(vec2 p,vec2 direction,float k,float a,float phase) {
  float theta=dot(p,direction)*k-sqrt(9.81*k)*seaTime+phase;
  return vec3(a*sin(theta),a*k*direction*cos(theta));
}
vec3 waves(vec2 p,float distanceToLand) {
  vec3 w=${swellTerms};
  return w*(.42+.58*wind)*mix(.44,1.,smoothstep(0.,3.,-distanceToLand));
}
`;

// A band-limited, periodic slope field supplies the shorter capillary waves.
function loadSurfaceWaves() {
  const texture=new T.TextureLoader().load(new URL('./water-assets/風紋與浪沫.png',import.meta.url).href);
  texture.wrapS=texture.wrapT=T.RepeatWrapping;
  texture.colorSpace=T.NoColorSpace;
  texture.anisotropy=8;
  return texture;
}
const waterVertex=`
varying vec3 worldPoint;
varying float coastDistance;
`+swell+waterStrikeShader+`
void main(){
  vec3 p=position;coastDistance=coastAt(p.xz);
  p.y=waves(p.xz,coastDistance).x+.014+impactWave(p.xz).x;
  worldPoint=p;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
}`;
const waterFragment=`
#include <common>
varying vec3 worldPoint;
varying float coastDistance;
uniform sampler2D colorScene,depthScene,rippleMap,bedDepth,bedRadiance,focusedLight;
uniform float captureScale;
uniform mat4 cameraProjection;
uniform vec3 viewDirection;
uniform vec3 buoyPosition[2],buoyRadiance[2];
uniform bool boxed,parallelView;
uniform vec2 viewport;
`+swell+waterStrikeShader+`
vec2 screenUV(vec3 viewPoint){
  vec4 clip=cameraProjection*vec4(viewPoint,1.);
  return clip.xy/clip.w*.5+.5;
}
float viewZ(float depth){
  float z=depth*2.-1.;
  return (cameraProjection[3][2]-z*cameraProjection[3][3])/(z*cameraProjection[2][3]-cameraProjection[2][2]);
}
// March the ray against the opaque scene's depth, then bisect the first crossing.
bool traceReflection(vec3 origin,vec3 direction,float lengthLimit,out vec2 uv,out float travel) {
  vec3 start=(viewMatrix*vec4(origin,1.)).xyz;
  vec3 ray=mat3(viewMatrix)*direction;
  float previous=0.;
  for(int i=0;i<20;i++){
    float f=(float(i)+1.)/20.;
    float t=.025+lengthLimit*(.14*f+.86*f*f);
    vec3 p=start+ray*t;
    if(p.z>-.035)break;
    vec2 st=screenUV(p);
    if(any(lessThan(st,vec2(.001)))||any(greaterThan(st,vec2(.999))))break;
    float z=viewZ(texture2D(depthScene,st).x);
    if(p.z<z){
      float lo=previous,hi=t;
      for(int j=0;j<5;j++){
        float mid=(lo+hi)*.5;vec3 q=start+ray*mid;
        if(q.z<viewZ(texture2D(depthScene,screenUV(q)).x))hi=mid;else lo=mid;
      }
      travel=(lo+hi)*.5;vec3 hit=start+ray*travel;uv=clamp(screenUV(hit),.001,.999);
      float error=abs(viewZ(texture2D(depthScene,uv).x)-hit.z);
      float hitY=origin.y+travel*direction.y;
      return error<(.20+travel*.018)&&hitY>-.14;
    }
    previous=t;
  }
  travel=lengthLimit;uv=vec2(0.);
  return false;
}
// The submerged scene is also captured in a fixed metric, top-down coordinate
// system. Marching here intersects sand, reef tops and grass even off screen.
vec2 bedUV(vec2 p){return vec2(p.x/54.+.5,.5-p.y/48.);}
float bottomHeight(vec2 p){
  float d=texture2D(bedDepth,bedUV(p)).x;
  if(d>.99998)return min(-.012,coastAt(p)*.20);
  return -.012-d*6.;
}
bool traceSeabed(vec3 origin,vec3 direction,out float t,out vec2 uvBed){
  float previous=0.;
  for(int i=0;i<16;i++){
    float f=(float(i)+1.)/16.;
    float t1=.018+8.*f*f;
    vec3 p=origin+direction*t1;
    uvBed=bedUV(p.xz);
    if(any(lessThan(uvBed,vec2(0)))||any(greaterThan(uvBed,vec2(1))))break;
    if(p.y<=bottomHeight(p.xz)){
      float lo=previous,hi=t1;
      for(int j=0;j<6;j++){
        float m=(lo+hi)*.5;vec3 q=origin+direction*m;
        if(q.y<bottomHeight(q.xz))hi=m;else lo=m;
      }
      t=(lo+hi)*.5;uvBed=bedUV(origin.xz+direction.xz*t);return true;
    }
    previous=t1;
  }
  t=8.;return false;
}
vec2 ripples(vec2 p){
  vec2 r1=texture2D(rippleMap,p*.29+vec2(.013,.037)*seaTime).rg-.5;
  vec2 r2=texture2D(rippleMap,mat2(.82,.57,-.57,.82)*p*.62+vec2(-.019,.051)*seaTime).rg-.5;
  return (r1*.27+r2*.086)*(.4+.6*wind);
}
vec3 surfaceNormal(vec2 p,float c,vec2 impactSlope){
  vec2 slope=waves(p,c).yz+ripples(p)+impactSlope;
  return normalize(vec3(-slope.x,1.,-slope.y));
}
`+islandSky+reefFishRefraction+`
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
void main(){
  if(boxed){
    vec2 q=abs(worldPoint.xz)-vec2(25.,22.);
    if(length(max(q,0.))+min(max(q.x,q.y),0.)>2.) discard;
  }
  vec2 uv=(gl_FragCoord.xy/viewport-.5)/captureScale+.5;
  if(gl_FragCoord.z>texture2D(depthScene,uv).x+.0000002)discard;
  vec3 incoming=parallelView?viewDirection:normalize(worldPoint-cameraPosition);
  float eyeDistance=parallelView?36.:length(cameraPosition-worldPoint);
  vec4 strike=impactWave(worldPoint.xz);
  vec3 n=surfaceNormal(worldPoint.xz,coastDistance,strike.yz);
  n=normalize(mix(n,vec3(0,1,0),smoothstep(32.,155.,eyeDistance)*.94));
  float facing=max(.001,dot(-incoming,n));
  vec3 transmitted=refract(incoming,n,1./1.333), reflected=reflect(incoming,n);
  vec2 sampleUV;float path,reflectedPath;
  bool nearShore=coastDistance>-22.;
  vec2 seabedUV=vec2(0.);
  vec3 scatter=mix(vec3(.003,.012,.024),vec3(.014,.27,.29),daylight);
  vec3 through=scatter;
  if(nearShore && traceSeabed(worldPoint,transmitted,path,seabedUV)){
    vec3 bottom=worldPoint+transmitted*path;
    vec3 bottomView=(viewMatrix*vec4(bottom,1.)).xyz;
    sampleUV=screenUV(bottomView);
    float onScreen=step(0.,min(min(sampleUV.x,sampleUV.y),min(1.-sampleUV.x,1.-sampleUV.y)));
    float separation=abs(viewZ(texture2D(depthScene,sampleUV).x)-bottomView.z);
    float matchDepth=1.-smoothstep(.045,.22,separation);
    vec3 bedColor=mix(texture2D(bedRadiance,seabedUV).rgb,texture2D(colorScene,sampleUV).rgb,onScreen*matchDepth);
    vec3 fishRadiance;
    if(findReefFish(worldPoint,transmitted,path,fishRadiance)){
      bedColor=fishRadiance;
      seabedUV=bedUV(worldPoint.xz+transmitted.xz*path);
    }else{
      bedColor*=reefFishShadow(bottom);
    }
    float lighting=texture2D(focusedLight,seabedUV).r*6.;
    bedColor*=mix(1.,clamp(lighting,.48,3.4),.51*directSun*exp(-.16*path));
    vec3 transmission=exp(-vec3(.67,.168,.099)*path);
    through=mix(scatter,bedColor,transmission);
  }
  vec3 reflection=skyRadiance(reflected);
  float openSky=1.;
  if(nearShore && reflected.y>-.03 && traceReflection(worldPoint,reflected,32.,sampleUV,reflectedPath)){
    float border=min(min(sampleUV.x,sampleUV.y),min(1.-sampleUV.x,1.-sampleUV.y));
    float hitCoverage=smoothstep(.005,.075,border);
    openSky=1.-hitCoverage;
    reflection=mix(reflection,texture2D(colorScene,sampleUV).rgb,hitCoverage);
  }
  float fresnel=.0204+.9796*pow(1.-facing,5.);
  vec3 result=mix(through,reflection,fresnel);
  float shine=max(0.,dot(reflected,sunDirection));
  result+=solarTint*directSun*(3.8*pow(shine,780.)+.21*pow(shine,100.));
  if(!boxed)result=mix(result,skyRadiance(normalize(vec3(incoming.x,.015,incoming.z))),.83*smoothstep(38.,220.,eyeDistance));
  // Ripple normals break the moon's reflection into glints towards the viewer.
  float lunarAlignment=max(0.,dot(reflected,moonDirection));
  float moonGlint=1.7*pow(lunarAlignment,680.)+.13*pow(lunarAlignment,115.);
  result+=moonTint*moonlight*openSky*moonGlint*(.25+.75*fresnel);
  // Use the floating lantern positions and point-light falloff on the wave normals.
  if(daylight<.72){
    for(int i=0;i<2;i++){
      vec3 toBeacon=buoyPosition[i]-worldPoint;
      float range2=max(dot(toBeacon,toBeacon),.02);
      if(range2<81.){
        float alignment=max(0.,dot(reflected,toBeacon*inversesqrt(range2)));
        float gloss=pow(alignment,136.)+.065*pow(alignment,22.);
        result+=buoyRadiance[i]*gloss*(.09+.91*fresnel)/(1.+range2);
      }
    }
  }
  // Broken foam appears on the advancing wash and fragments as the water retreats.
  float wash=coastDistance+worldPoint.y*3.5+.10*sin(seaTime*1.13+worldPoint.x*.43);
  float foamPattern=noise(worldPoint.xz*10.+seaTime*.17)*.42+noise(worldPoint.xz*2.7)*.58;
  float edge=1.-smoothstep(.035,.30,abs(wash+.17+(foamPattern-.5)*.43));
  float bubbles=texture2D(rippleMap,worldPoint.xz*.78+vec2(.007,.024)*seaTime).b;
  float brokenFilm=smoothstep(.27,.73,foamPattern+.22*(bubbles-.5));
  result=mix(result,mix(vec3(.051,.077,.11),vec3(.91,.95,.88),daylight),edge*brokenFilm*(.56+.43*bubbles));
  float strikeFoam=clamp(strike.w*(.48+.52*foamPattern),0.,.94);
  result=mix(result,mix(vec3(.11,.23,.30),vec3(.88,1.,.98),daylight),strikeFoam);
  gl_FragColor=vec4(result,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Deposit parallel rays of incoming sunlight into a world-space irradiance map.
// Folds can overlap, so radiance from each sheet is added to the same texel.
function makeCaustics(uniforms){
  const target=new T.WebGLRenderTarget(768,768,{depthBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  const material=new T.ShaderMaterial({uniforms,side:T.DoubleSide,depthTest:false,depthWrite:false,
    transparent:true,blending:T.AdditiveBlending,
    vertexShader:`
      varying vec2 original,landing;
      uniform sampler2D bedDepth,rippleMap;
      uniform vec3 sunDirection;
    `+swell+`
      void main(){
        vec2 p=position.xy;float shore=coastAt(p);vec3 swellData=waves(p,shore);
        // Capillary detail below the photon spacing is filtered before tracing.
        vec2 ripple=(textureLod(rippleMap,p*.29+vec2(.013,.037)*seaTime,4.3).rg-.5)*.26;
        vec2 slopes=swellData.yz+ripple*(.4+.6*wind);
        vec3 lightRay=refract(-sunDirection,normalize(vec3(-slopes.x,1.,-slopes.y)),1./1.333);
        vec2 hit=p;
        for(int i=0;i<3;i++){
          float d=texture2D(bedDepth,vec2(hit.x/54.+.5,.5-hit.y/48.)).r;
          float floorY=d>.9999?min(-.012,coastAt(hit)*.2):-.012-6.*d;
          hit=p+lightRay.xz*((floorY-swellData.x)/lightRay.y);
        }
        original=p;landing=hit;
        gl_Position=vec4(hit.x/27.,-hit.y/24.,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 original,landing;
      float area(vec2 a,vec2 b){return abs(a.x*b.y-a.y*b.x);}
      void main(){
        float initial=area(dFdx(original),dFdy(original));
        float finalArea=area(dFdx(landing),dFdy(landing));
        float intensity=clamp(initial/max(.000001,finalArea),.12,5.4);
        gl_FragColor=vec4(vec3(intensity/6.),1.);
      }`
  });
  const mesh=new T.Mesh(new T.PlaneGeometry(56,50,288,256),material);mesh.frustumCulled=false;
  const scene=new T.Scene();scene.add(mesh);return {target,scene};
}

function seaGrid(){
  const g=new T.PlaneGeometry(2,2,224,224);g.rotateX(-Math.PI/2);
  const p=g.attributes.position;
  function expand(n){return Math.sign(n)*(Math.abs(n)*28+Math.pow(Math.abs(n),10)*480);}
  for(let i=0;i<p.count;i++)p.setXYZ(i,expand(p.getX(i)),0,expand(p.getZ(i)));
  g.computeBoundingSphere();return g;
}

export function createWater(renderer,scene,coastField,light,buoyUniforms,swimmingFloor){
  let captureCamera;
  const captureScale=1.375;
  const bedTarget=new T.WebGLRenderTarget(1024,1024,{type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,minFilter:T.LinearFilter,magFilter:T.LinearFilter});
  bedTarget.depthTexture=new T.DepthTexture(1024,1024,T.UnsignedIntType);
  const bedCamera=new T.OrthographicCamera(-27,27,24,-24,12.012,18.012);
  bedCamera.position.set(0,12,0);bedCamera.up.set(0,0,-1);bedCamera.lookAt(0,0,0);bedCamera.updateMatrixWorld();
  let bedCapturedAt=-Infinity,lastShadow=-Infinity;
  renderer.shadowMap.autoUpdate=false;
  const waterScene=new T.Scene(),copyScene=new T.Scene(),screenCamera=new T.Camera();
  const colorTarget=new T.WebGLRenderTarget(1,1,{
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
    minFilter:T.LinearFilter,magFilter:T.LinearFilter,depthBuffer:true
  });
  colorTarget.depthTexture=new T.DepthTexture(1,1,T.UnsignedIntType);
  const reefFish=createReefFish(T,swimmingFloor);
  const uniforms={
    ...waterImpactUniforms(scene),...reefFish.uniforms,seaTime:{value:0},wind:{value:1},boxed:{value:false},parallelView:{value:false},
    coastField:{value:coastField},rippleMap:{value:loadSurfaceWaves()},...light.skyUniforms,...buoyUniforms,
    focusedLight:{value:null},bedDepth:{value:bedTarget.depthTexture},bedRadiance:{value:bedTarget.texture},colorScene:{value:colorTarget.texture},depthScene:{value:colorTarget.depthTexture},
    viewDirection:{value:new T.Vector3()},viewport:{value:new T.Vector2(1,1)},
    captureScale:{value:captureScale},cameraProjection:{value:new T.Matrix4()}
  };
  const caustics=makeCaustics(uniforms);uniforms.focusedLight.value=caustics.target.texture;
  let lastCaustic=-Infinity,lastWind=-1;
  const ocean=new T.Mesh(seaGrid(),new T.ShaderMaterial({uniforms,vertexShader:waterVertex,fragmentShader:waterFragment,depthTest:false,depthWrite:false}));
  ocean.frustumCulled=false;waterScene.add(ocean);
  const copy=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms:{cloudPainting:{value:new T.TextureLoader().load(new URL('./light-assets/海島手繪積雲.webp',import.meta.url).href)},
      source:{value:colorTarget.texture},sceneDepth:uniforms.depthScene,captureScale:uniforms.captureScale,
      viewport:uniforms.viewport,cameraProjection:uniforms.cameraProjection,boxed:uniforms.boxed,
      screenToView:{value:new T.Matrix4()},cameraWorld:{value:new T.Matrix4()},...light.skyUniforms},
    depthTest:false,depthWrite:false,
    vertexShader:'varying vec2 st;void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:illustratedIsland
  }));
  copy.frustumCulled=false;copyScene.add(copy);
  const size=new T.Vector2();
  return function renderWater(camera,time,strength,boxed){
    renderer.getDrawingBufferSize(size);colorTarget.setSize(Math.ceil(size.x*captureScale),Math.ceil(size.y*captureScale));
    if(captureCamera?.type!==camera.type)captureCamera=camera.clone();
    camera.updateMatrixWorld();captureCamera.copy(camera);
    // Capture off-screen scenery so bent rays at the viewport edge still see the seabed.
    const projection=captureCamera.projectionMatrix;
    for(const i of [0,4,8,12,1,5,9,13])projection.elements[i]/=captureScale;
    captureCamera.projectionMatrixInverse.copy(projection).invert();
    uniforms.viewport.value.copy(size);uniforms.cameraProjection.value.copy(projection);
    copy.material.uniforms.screenToView.value.copy(camera.projectionMatrixInverse);
    copy.material.uniforms.cameraWorld.value.copy(camera.matrixWorld);
    camera.getWorldDirection(uniforms.viewDirection.value);
    uniforms.parallelView.value=camera.isOrthographicCamera===true;uniforms.boxed.value=boxed;
    reefFish.swim(time);
    uniforms.seaTime.value=time;uniforms.wind.value=strength;
    const sinceBedCapture=performance.now()-bedCapturedAt;
    const refreshBed=sinceBedCapture>(uniforms.twilight.value>.05?130:360);
    if(Math.abs(time-lastShadow)>.095 || refreshBed){
      renderer.shadowMap.needsUpdate=true;lastShadow=time;
    }
    if(refreshBed){
      renderer.setRenderTarget(bedTarget);renderer.render(scene,bedCamera);bedCapturedAt=performance.now();
    }
    if(uniforms.directSun.value>0 && (lastWind!==strength || Math.abs(time-lastCaustic)>.04)){
      renderer.setRenderTarget(caustics.target);renderer.render(caustics.scene,screenCamera);
      lastWind=strength;lastCaustic=time;
    }
    renderer.setRenderTarget(colorTarget);renderer.render(scene,captureCamera);
    renderer.setRenderTarget(null);
    renderer.render(copyScene,screenCamera);
    renderer.autoClear=false;renderer.render(waterScene,camera);renderer.autoClear=true;
  };
}
