import {HDRLoader} from './light-assets/HDRLoader.js';
import {islandSky} from './island-sky.js';

export function buildIslandLight(THREE,scene,renderer) {
  function shadowLight(name,size) {
    const light=new THREE.DirectionalLight(0xffffff,0);
    light.name=name;
    light.castShadow=true;
    Object.assign(light.shadow.camera,{left:-36,right:36,top:31,bottom:-31,near:.5,far:122});
    light.shadow.camera.updateProjectionMatrix();
    const resolution=Math.min(size,renderer.capabilities.maxTextureSize);
    light.shadow.mapSize.set(resolution,resolution);
    light.shadow.bias=-.00012;
    light.shadow.normalBias=.018;
    scene.add(light);
    return light;
  }
  const sun=shadowLight('日光',2048);
  const moon=shadowLight('月光',1536);
  const fill=new THREE.HemisphereLight();
  scene.add(fill);

  const sunDirection=new THREE.Vector3(), solarTint=new THREE.Color();
  const moonDirection=new THREE.Vector3();
  const skyUniforms={
    sunDirection:{value:sunDirection},solarTint:{value:solarTint},directSun:{value:0},
    moonDirection:{value:moonDirection},moonTint:{value:moon.color},moonlight:{value:0},
    daylight:{value:0},twilight:{value:0},evening:{value:0},
    environmentMap:{value:null},logarithmicSky:{value:false}
  };
  const dome=new THREE.Mesh(new THREE.SphereGeometry(1,60,32),new THREE.ShaderMaterial({
    uniforms:skyUniforms,side:THREE.BackSide,depthWrite:false,
    vertexShader:`varying vec3 skyDirection;
      void main(){
        skyDirection=position;
        vec4 clip=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position=clip.xyww;
      }`,
    fragmentShader:`varying vec3 skyDirection;
      `+islandSky+`
      void main(){
        gl_FragColor=vec4(skyRadiance(normalize(skyDirection)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  dome.name='島嶼晝夜天空';
  dome.layers.set(1);dome.renderOrder=-1000;dome.frustumCulled=false;
  scene.add(dome);

  const color=hex=>new THREE.Color(hex);
  const noon=color(0xfff5e5),sunrise=color(0xffbc82),sunset=color(0xff955b);
  const moonrise=color(0xffddb6),highMoon=color(0xd2e3ff);
  const nightFill=color(0x799dd2),dayFill=color(0xd8ebff);
  const nightGround=color(0x414c69),dayGround=color(0xafab96);
  function setIslandHour(hour) {
    // In this world east is +X and south is +Z. The arc peaks south of the zenith.
    const phase=(hour-6)*Math.PI/12, altitude=Math.sin(phase)*.964;
    sunDirection.set(Math.cos(phase),altitude,Math.sin(phase)*.266).normalize();
    const smooth=THREE.MathUtils.smoothstep;
    const daylight=smooth(altitude,-.19,.34),direct=smooth(altitude,-.006,.22);
    const twilight=smooth(altitude,-.23,-.015)*(1-smooth(altitude,.015,.43));
    const evening=smooth(-Math.cos(phase),-.2,.2);
    solarTint.copy(sunrise).lerp(sunset,evening).lerp(noon,smooth(altitude,.07,.63));
    skyUniforms.daylight.value=daylight;
    skyUniforms.directSun.value=direct;
    skyUniforms.twilight.value=twilight;
    skyUniforms.evening.value=evening;
    sun.position.copy(sunDirection).multiplyScalar(63);
    sun.color.copy(solarTint);
    sun.intensity=direct*(2.1+1.35*Math.max(0,altitude));
    sun.shadow.autoUpdate=sun.intensity>0;

    // A low arc across the north bay keeps the full moon visible from shore.
    const lunarPhase=(hour-18)*Math.PI/12;
    const east=Math.cos(lunarPhase), north=Math.sin(lunarPhase);
    moonDirection.set(.866*east-.486*north,.237*north,-.500*east-.841*north).normalize();
    const strength=smooth(moonDirection.y,0,.14)*(1-daylight);
    moon.position.copy(moonDirection).multiplyScalar(63);
    moon.color.copy(moonrise).lerp(highMoon,smooth(moonDirection.y,.01,.18));
    moon.intensity=.86*strength;
    moon.shadow.autoUpdate=strength>0;
    skyUniforms.moonlight.value=strength;
    fill.color.copy(nightFill).lerp(highMoon,.32*strength).lerp(dayFill,daylight);
    fill.groundColor.copy(nightGround).lerp(dayGround,daylight);
    fill.intensity=.18+.40*daylight+.37*strength;
    scene.environmentIntensity=.035+.94*daylight+.047*strength;
    // Rotate the captured environment's bright side to follow the solar azimuth.
    scene.environmentRotation.y=Math.atan2(.349511,-.910229)-Math.atan2(sunDirection.z,sunDirection.x);
  }

  const folder=new URL('./light-assets/',import.meta.url);
  const wide=matchMedia('(min-width: 760px)');
  let detailedSky;
  async function useLargePanorama(){
    if(!wide.matches||renderer.capabilities.maxTextureSize<4096)return;
    try{
      detailedSky??=new THREE.TextureLoader().loadAsync(new URL('海岸雲層與水面倒影.webp',folder).href);
      const image=await detailedSky;
      image.wrapS=THREE.RepeatWrapping;image.needsUpdate=true;
      skyUniforms.environmentMap.value=image;skyUniforms.logarithmicSky.value=true;
      wide.removeEventListener('change',useLargePanorama);
    }catch(error){detailedSky=null;console.warn('沿用海岸天空光照全景',error);}
  }
  const ready=new HDRLoader().loadAsync(new URL('低角度海島天空.hdr',folder).href).then(async sky=>{
    sky.mapping=THREE.EquirectangularReflectionMapping;sky.wrapS=THREE.RepeatWrapping;
    scene.environment=sky;
    skyUniforms.environmentMap.value=sky;
    wide.addEventListener('change',useLargePanorama);
    await useLargePanorama();
  });
  return {skyUniforms,ready,setIslandHour};
}
