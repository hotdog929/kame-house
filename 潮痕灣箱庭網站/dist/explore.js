import * as T from 'three';
import {buildIslandLight} from './island-light.js';
import {paintingDaylight} from './painted-surface.js';
import {createIslandPractice} from './island-practice.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {groundHeight,damagedGroundHeight,buildCoast} from './island-coast.js';
import {buildIslandNature} from './island-nature.js';
import {buildGroundcover} from './coastal-groundcover.js';
import {buildFamilyTable} from './family-table.js';
import {buildFamilyWatercraft} from './family-watercraft.js';
import {buildCoastalLamps} from './coastal-lamps.js';
import {buildIslandVilla} from './island-villa.js';

const get=id=>document.getElementById(id);
const viewer=get('viewer'), world=get('world'), status=get('status'), dialog=get('journal');
const presets={
  lagoon:{name:"龜仙人小島",eye:[18.0,4.1,24.0],look:[4.1,2.65,-1.3],fov:45},
  dining:{name:'海岸餐桌',eye:[.55,4.2,8.0],look:[-.8,1.78,4.65],fov:43},
  mooring:{name:'棧橋泊位',eye:[16.1,2.22,19.1],look:[11.6,.48,16.55],fov:44},
  island:{name:'龜仙人小島',eye:[20,34,48],look:[0,1,0]},
  shallows:{name:'棧橋海床',eye:[7.4,3.15,18.5],look:[2.7,-1.10,16.7],fov:48},
  rocks:{name:'花崗岩岬',eye:[-8.95,3.12,13.25],look:[-12.85,.04,9.67],fov:46},
  villa:{name:'南廊書桌',eye:[5.20,3.72,.84],look:[5.05,3.03,-2.63],fov:48}
};
let active='lagoon', renderer, controls, camera, updateVillaLights, updateGroundcover, updateNature, updateWatercraft, coastalLamps, renderCoast, lights;
let practice;
let windStrength=1;
let paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
// Elapsed playing time comes from a monotonic clock, including skipped animation frames.
let elapsed=0, playedSeconds=0, startedAt=0, lastPaint=0, displayedMinute=-1;
const clock=get('island-clock'), period=get('time-of-day');
function playingTime(now){
  return playedSeconds+(paused?0:(now-startedAt)/1000);
}
function updateIslandTime(seconds){
  const minutes=(16*60+seconds*30)%1440, hour=minutes/60;
  lights.setIslandHour(hour);
  const minute=Math.floor(minutes);
  if(minute!==displayedMinute){
    displayedMinute=minute;
    get('time-light-icon').setAttribute('href',hour>=18||hour<6?'#moon':'#sun');
    const hh=String(Math.floor(hour)).padStart(2,'0'), mm=String(minute%60).padStart(2,'0');
    clock.dateTime=clock.textContent=hh+':'+mm;
    period.textContent=hour<5?'深夜':hour<6.5?'黎明':hour<10?'清晨':hour<11.5?'上午':
      hour<13.5?'正午':hour<17?'午後':hour<18.5?'黃昏':hour<20?'入夜':'夜晚';
  }
}
const scene=new T.Scene();
const iso=new T.OrthographicCamera(-40,40,25,-25,.1,300);
const eye=new T.PerspectiveCamera(48,1,.08,650);
eye.layers.enable(1);
function icon(button,name){button.querySelector('use').setAttribute('href','#'+name);}
function resize(){
  if(!renderer)return;
  const width=world.clientWidth,height=world.clientHeight,ratio=width/height;
  const density=Math.min(devicePixelRatio,2,Math.max(1,Math.sqrt(2200000/(width*height))));
  if(renderer.getPixelRatio()!==density) renderer.setPixelRatio(density);
  renderer.setSize(width,height,false);
  // Frame the entire 54 × 48 m plinth at every aspect ratio.
  const span=Math.max(46,73/ratio), shift=span*(width<750?.016:-.008);
  iso.left=-span*ratio/2;iso.right=-iso.left;iso.top=span/2+shift;iso.bottom=-span/2+shift;iso.updateProjectionMatrix();
  practice?.resize(ratio);
  eye.aspect=ratio;
  if(presets[active].fov)eye.fov=presets[active].fov+(active==='lagoon'&&ratio<.85?11:0);
  if((active==='dining'||active==='mooring') && ratio<1.08){
    const halfAngle=T.MathUtils.degToRad(presets[active].fov*.5);
    eye.fov=Math.min(83,2*T.MathUtils.radToDeg(Math.atan(Math.tan(halfAngle)*1.08/ratio)));
  }
  eye.filmOffset=active==='lagoon'&&ratio<.85?3.0:0;eye.updateProjectionMatrix();
}
function selectView(key){
  active=key;
  const p=presets[key],overview=key==='island';
  viewer.classList.toggle('detail',!overview);viewer.dataset.scene=key;
  document.querySelector('h1').textContent=p.name;
  document.querySelectorAll('.preset').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===key)));
  if(!renderer||!renderCoast){world.style.backgroundImage='url("./views/'+key+'.jpg")';return;}

  camera=overview?iso:eye;camera.zoom=1;if(!overview)eye.fov=p.fov;
  camera.position.fromArray(p.eye);camera.updateProjectionMatrix();
  controls?.dispose();
  controls=new OrbitControls(camera,renderer.domElement);
  controls.target.fromArray(p.look);controls.enableDamping=true;controls.dampingFactor=.13;
  controls.enablePan=false;controls.rotateSpeed=overview?.65:.38;controls.zoomSpeed=.8;
  controls.minZoom=.7;controls.maxZoom=3.4;
  const distance=camera.position.distanceTo(controls.target);
  controls.minDistance=overview?15:distance*(key==='lagoon'?.50:.64);controls.maxDistance=overview?110:distance*(key==='lagoon'?1.52:1.17);
  controls.minPolarAngle=overview?.23:Math.PI*(key==='shallows'?.06:key==='rocks'?.13:key==='lagoon'?.18:.32);
  controls.maxPolarAngle=overview?Math.PI*.46:Math.PI*(key==='shallows'?.37:key==='lagoon'?.493:.51);
  if(!overview){
    const heading=Math.atan2(p.eye[0]-p.look[0],p.eye[2]-p.look[2]);
    const sweep=key==='lagoon'?.95:key==='shallows'?1.1:key==='rocks'?.82:.34;controls.minAzimuthAngle=heading-sweep;controls.maxAzimuthAngle=heading+sweep;
  }
  controls.update();resize();render();
}
function zoom(factor){
  if(!renderer)return;
  if(camera===iso){camera.zoom=T.MathUtils.clamp(camera.zoom*factor,controls.minZoom,controls.maxZoom);camera.updateProjectionMatrix();}
  else{const delta=camera.position.clone().sub(controls.target);camera.position.copy(controls.target).add(delta.setLength(T.MathUtils.clamp(delta.length()/factor,controls.minDistance,controls.maxDistance)));}
  controls.update();render();
}
function render(){
  if(!renderer||!camera||!renderCoast)return;
  get('needle').setAttribute('transform','rotate('+T.MathUtils.radToDeg(controls.getAzimuthalAngle())+' 25 25)');
  elapsed=playingTime(performance.now());
  updateIslandTime(elapsed);
  const daylight=lights.skyUniforms.daylight.value;
  paintingDaylight.value=daylight;
  updateVillaLights(daylight);
  updateWatercraft(elapsed,windStrength);
  coastalLamps.update(elapsed,windStrength,daylight);
  updateNature(elapsed,windStrength,daylight);
  updateGroundcover(elapsed,windStrength);
  const background=scene.background;
  const boxed=active==='island'&&!practice?.active;
  if(boxed)scene.background=null;
  renderCoast(practice?.active?practice.camera:camera,elapsed,windStrength,boxed);
  scene.background=background;
}
function motionLabel(){
  const button=get('motion');icon(button,paused?'play':'pause');button.setAttribute('aria-pressed',String(paused));
  button.title=button.ariaLabel=paused?'播放島上時間與場景動態':'暫停島上時間與場景動態';
}
function frame(now){
  if(!document.hidden && !dialog.open && now-lastPaint>=1000/45){
    if(practice?.active)practice.update(Math.min((now-lastPaint)/1000,.1));
    else controls.update();
    lastPaint=now;render();
  }
}
async function start(){
  const gl=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});
  gl.domElement.addEventListener('webglcontextlost',()=>stillMode(new Error('瀏覽器已中斷圖形繪製')),{once:true});
  renderer=gl;gl.setClearColor(0,0);
  gl.shadowMap.enabled=true;gl.shadowMap.type=T.PCFShadowMap;
  gl.toneMapping=T.ACESFilmicToneMapping;gl.toneMappingExposure=1.03;world.append(gl.domElement);
  lights=buildIslandLight(T,scene,gl);
  updateGroundcover=buildGroundcover(T,scene,groundHeight);
  updateNature=buildIslandNature(T,scene,groundHeight);updateVillaLights=buildIslandVilla(T,scene,groundHeight);
  buildFamilyTable(T,scene,groundHeight);
  updateWatercraft=buildFamilyWatercraft(T,scene,groundHeight);
  coastalLamps=buildCoastalLamps(T,scene,groundHeight);
  const drawCoast=buildCoast(scene,gl,lights,coastalLamps.waterUniforms);
  await lights.ready;
  renderCoast=drawCoast;
  practice=createIslandPractice(scene,world,damagedGroundHeight,()=>({seaTime:elapsed,wind:windStrength}),enabled=>{
    controls.enabled=!enabled;
    document.body.classList.toggle('practicing',enabled);
    get('practice-hud').hidden=!enabled;
    resize();
    if(enabled)world.focus({preventScroll:true});
    else get('practice-start').focus({preventScroll:true});
  });
  get('practice-start').disabled=false;
  get('practice-start').onclick=()=>practice.enter();
  get('motion').disabled=false;
  startedAt=performance.now();
  selectView(active);new ResizeObserver(resize).observe(world);motionLabel();status.textContent='';gl.setAnimationLoop(frame);
}
function stillMode(error){
  practice?.exit();get('practice-start').disabled=true;
  console.error(error);renderer?.setAnimationLoop(null);renderer?.domElement.remove();renderer=null;
  clock.hidden=true;period.textContent='傍晚';
  world.style.backgroundSize='cover';world.style.backgroundPosition='center';
  ['zoom-in','zoom-out','reset-view','motion','wind'].forEach(id=>get(id).disabled=true);
  document.querySelector('.gesture').hidden=true;
  status.textContent='目前顯示固定鏡位，可在下方切換。';status.style.top='auto';status.style.bottom='2.6rem';selectView(active);
}
document.querySelectorAll('.preset').forEach(b=>b.onclick=()=>selectView(b.dataset.view));
get('zoom-in').onclick=()=>zoom(1.2);get('zoom-out').onclick=()=>zoom(1/1.2);
get('reset-view').onclick=()=>selectView(active);
get('motion').onclick=()=>{
  const now=performance.now();
  playedSeconds=playingTime(now);
  startedAt=now;paused=!paused;motionLabel();render();
};
world.addEventListener('keydown',e=>{
  if(!controls||practice?.active)return;
  if(['+','=','-'].includes(e.key)){zoom(e.key==='-'?1/1.2:1.2);e.preventDefault();return;}
  if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;
  e.preventDefault();
  const orbit=new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target));
  orbit.theta+=({ArrowLeft:-.10,ArrowRight:.10}[e.key]||0);orbit.phi+=({ArrowUp:-.07,ArrowDown:.07}[e.key]||0);
  camera.position.copy(controls.target).add(new T.Vector3().setFromSpherical(orbit));controls.update();render();
});
get('fullscreen').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch{document.body.classList.toggle('expanded');resize();}
};
if(!document.fullscreenEnabled)get('fullscreen').hidden=true;
document.addEventListener('fullscreenchange',()=>{get('fullscreen').title=get('fullscreen').ariaLabel=document.fullscreenElement?'結束全螢幕':'全螢幕觀察';});
get('guide').onclick=()=>dialog.showModal();dialog.querySelector('button').onclick=()=>dialog.close();
dialog.onclick=e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}};
const references=[
  ['拉迪格島海岸空拍','林帶、沙灣與斑駁的淺海','dronepicr','https://commons.wikimedia.org/wiki/File:Aerial_of_the_most_beautiful_beach_in_the_world_Anse_Source_d%27Argent_Seychelles_%2839587410162%29.jpg','by/2.0','姓名標示 2.0'],
  ['拉迪格島花崗岩與浪緣','岩槽的明暗與入水的岩腳','Martin120','https://commons.wikimedia.org/wiki/File:La_Digue%2CSeychelles%2C_Anse_Source_d%C2%B4Argent.JPG','by-sa/3.0','姓名標示－相同方式分享 3.0'],
  ['莉莉海灘別墅室內外光線','從暗廊看進有燈的起居間','Simone Lovati','https://commons.wikimedia.org/wiki/File:Beach_Villa_-_Lily_Beach_Resort_Maldives_from_outside.jpg','by-sa/2.0','姓名標示－相同方式分享 2.0']
];
get('references').innerHTML=references.map(([name,caption,author,source,license,terms])=>`<div class="reference"><img src="./references/${name}.jpg" alt="${name}"><div><strong>${caption}</strong><p>${author} 攝 · <a href="${source}" target="_blank" rel="noreferrer">原作</a><br><a href="https://creativecommons.org/licenses/${license}/" target="_blank" rel="noreferrer">${terms}</a></p></div></div>`).join('');
// Independent swell wash and leaf rustle share the viewer's wind setting.
let surfAudio, windGain, surfGain;
function setAmbienceLevel(){
  if(!surfAudio)return;
  windGain.gain.setTargetAtTime(.045*windStrength,surfAudio.currentTime,.65);
  surfGain.gain.setTargetAtTime(.62+.14*windStrength,surfAudio.currentTime,.65);
}
function createAmbience(){
  const ctx=new AudioContext();
  function noiseLayer(seconds,frequency,type,envelope){
    const length=Math.floor(ctx.sampleRate*seconds),buffer=ctx.createBuffer(1,length,ctx.sampleRate);
    const audio=buffer.getChannelData(0);let low=0;
    for(let i=0;i<length;i++){
      const t=i/length;
      low=(low+.24*(Math.random()*2-1))/1.1;
      audio[i]=low*envelope(t)*Math.min(1,t*400,(1-t)*400);
    }
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    source.buffer=buffer;source.loop=true;filter.type=type;filter.frequency.value=frequency;
    source.connect(filter).connect(gain).connect(ctx.destination);source.start();return gain;
  }
  surfGain=noiseLayer(18,1750,'lowpass',t=>.09+.62*Math.pow(.5+.5*Math.sin(6*Math.PI*t+.43*Math.sin(2*Math.PI*t)),2.7));
  windGain=noiseLayer(13,1280,'bandpass',t=>.3+.7*Math.pow(.5+.5*Math.sin(4*Math.PI*t+.6*Math.sin(2*Math.PI*t)),2));
  return ctx;
}
get('audio').onclick=async()=>{
  const button=get('audio');
  try{
    if(!surfAudio){surfAudio=createAmbience();setAmbienceLevel();await surfAudio.resume();}
    else if(surfAudio.state==='running')await surfAudio.suspend();else await surfAudio.resume();
    const audible=surfAudio.state==='running';icon(button,audible?'sound':'muted');button.setAttribute('aria-pressed',String(audible));button.title=button.ariaLabel=audible?'關閉風浪聲':'開啟風浪聲';
  }catch{button.disabled=true;button.title=button.ariaLabel='此瀏覽器無法播放風浪聲';}
};
const windControl=get('wind');
windControl.addEventListener('change',()=>{
  windStrength=Number(windControl.value);setAmbienceLevel();
  render();
});
start().catch(stillMode);
