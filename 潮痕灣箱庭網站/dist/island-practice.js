import * as T from 'three';
import {createFurniturePhysics} from './furniture-physics.js';
import {createWaterImpacts} from './water-impact.js';
import {shoreDistance} from './island-coast.js';
import {createEnergyEffects} from './energy-impact-effects.js';

const stations=[
  {name:'橋頭望屋',eye:[9.2,2.6,11.2],target:[5.15,5.1,-.97]},
  {name:'花崗岩岬',eye:[-8.95,2.55,12.7],target:[-16.9,1.1,7.5]},
  {name:'沙灣石徑',eye:[3.3,2.95,6.6],target:[5.5,.85,5.1]},
  {name:'海岸餐桌',eye:[-4.6,1.98,6.15],target:[-.75,1.08,4.65]},
  {name:'南廊書桌',eye:[5.28,2.94,.24],target:[4.94,2.10,-2.53]},
  {name:'棧橋望海',eye:[9.9,2.4,17.5],target:[6.1,0,24.5]}
];
const debrisColors={metal:0x5c6867,wood:0xb88151,stone:0x95879b,glass:0x9bd7df,plaster:0xe89aac,sand:0xdcb879};
const get=id=>document.getElementById(id);
const clamp=T.MathUtils.clamp;

// A shot keeps its world-space destination even while the player turns to take the next one.
export function createIslandPractice(scene,world,groundHeight,getSeaConditions,onModeChange){
  const camera=new T.PerspectiveCamera(61,1,.06,650);
  camera.layers.enable(1);
  camera.rotation.order='YXZ';
  const effects=createEnergyEffects(scene,groundHeight);
  const water=createWaterImpacts(scene,groundHeight,shoreDistance);
  const furniture=createFurniturePhysics(scene,groundHeight);
  const furnitureOwners=new Map(), blockingMeshes=[],floorShadows=[];
  scene.traverse(group=>{
    if(group.userData.intactFloorShadow)floorShadows.push(group);
    if(!group.userData.rigidFurniture&&!group.userData.blocksEnergyShots)return;
    group.traverse(mesh=>{
      if(!mesh.isMesh)return;
      blockingMeshes.push(mesh);
      if(group.userData.rigidFurniture)furnitureOwners.set(mesh,group);
    });
  });
  const ray=new T.Raycaster();
  ray.far=65;
  const hud=get('practice-hud'),fireButton=get('practice-fire');
  const motionAllowed=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
  const observationLabel=world.getAttribute('aria-label');
  let active=false,station=0,pitch=0,yaw=0,destruction=0;
  let gesture=null,chargeStart=null,chargeSource=null,nextShot=0,impactTime=0,trauma=0;
  let audio,queuedPower=null;
  function sound(kind,power){
    if(get('audio').getAttribute('aria-pressed')!=='true')return;
    try{
      audio??=new AudioContext();
      if(audio.state==='suspended')audio.resume().catch(()=>{});
      const at=audio.currentTime,gain=audio.createGain();
      if(kind==='water'){
        const duration=.22+power*.18;
        const noise=audio.createBuffer(1,Math.ceil(duration*audio.sampleRate),audio.sampleRate);
        const data=noise.getChannelData(0);
        for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
        const spray=audio.createBufferSource(),filter=audio.createBiquadFilter();
        spray.buffer=noise;filter.type='lowpass';
        filter.frequency.setValueAtTime(3100,at);filter.frequency.exponentialRampToValueAtTime(420,at+duration);
        gain.gain.setValueAtTime(.001,at);gain.gain.linearRampToValueAtTime(.19+.08*power,at+.024);
        gain.gain.exponentialRampToValueAtTime(.001,at+duration);
        spray.connect(filter).connect(gain).connect(audio.destination);spray.start();
        spray.onended=()=>{spray.disconnect();filter.disconnect();gain.disconnect();};
        return;
      }
      const osc=audio.createOscillator();
      const impact=kind==='impact',duration=impact?.19:.13;
      osc.type=impact?'triangle':'sine';
      osc.frequency.setValueAtTime(impact?145:840,at);
      osc.frequency.exponentialRampToValueAtTime(impact?39:185,at+duration);
      gain.gain.setValueAtTime(.001,at);
      gain.gain.exponentialRampToValueAtTime((impact?.14:.075)*(1+power*.35),at+.012);
      gain.gain.exponentialRampToValueAtTime(.001,at+duration);
      osc.connect(gain).connect(audio.destination);osc.start(at);osc.stop(at+duration);
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }catch{}
  }
  function cancelCharge(){
    chargeStart=null;chargeSource=null;hud.classList.remove('charging');
  }
  function beginCharge(source){
    if(!active||chargeStart!==null)return;
    chargeStart=performance.now();chargeSource=source;hud.classList.add('charging');
  }
  function colliders(){
    const list=[];
    scene.traverseVisible(mesh=>{if(mesh.isMesh&&mesh.userData.energyImpact)list.push(mesh);});
    return list;
  }
  function aim(){
    camera.rotation.set(pitch,yaw,0,'YXZ');
    camera.updateMatrixWorld();
  }
  function fire(power){
    if(!active)return;
    if(performance.now()<nextShot){queuedPower=power;return;}
    queuedPower=null;
    nextShot=performance.now()+240;
    camera.updateMatrixWorld();
    ray.setFromCamera(new T.Vector2(),camera);
    const direction=ray.ray.direction.clone();
    const solids=colliders().concat(blockingMeshes);
    const hit=ray.intersectObjects(solids,false)[0];
    const {seaTime,wind}=getSeaConditions();
    const waterPoint=water.intersect(ray.ray,hit?.distance??ray.far,seaTime,wind);
    const end=waterPoint??hit?.point??ray.ray.at(ray.far,new T.Vector3());
    const start=camera.localToWorld(new T.Vector3(.22,-.18,-.52));
    const radius=1.25+power*1.05;
    sound('fire',power);
    effects.launch(start,end,()=>{
      if(!active)return;
      if(waterPoint){
        water.splash(waterPoint,power);
        sound('water',power);
        return;
      }
      if(!hit)return;
      const directFurniture=furnitureOwners.get(hit.object);
      let changed=false;
      const affected=new Set();
      for(const mesh of [hit.object,...colliders()]){
        const damage=mesh.userData.energyImpact;
        if(!damage||affected.has(damage))continue;
        affected.add(damage);
        if(damage(end,radius,mesh===hit.object?hit:undefined))changed=true;
      }
      if(changed||directFurniture)furniture.afterBlast(end,radius,direction,directFurniture);
      const finish=hit.object.userData.debrisMaterial||(directFurniture?'wood':'metal');
      effects.impact(end,direction,debrisColors[finish]??debrisColors.stone,radius);
      if(changed)get('practice-hits').textContent='破壞 '+(++destruction)+' 次';
      impactTime=.18;trauma=.09+power*.09;hud.classList.add('practice-hit');
      sound('impact',power);
    });
  }
  function release(source){
    if(chargeStart===null||source!==chargeSource)return;
    const power=clamp((performance.now()-chargeStart)/780,0,1);
    cancelCharge();fire(power);
  }
  function moveView(dx,dy){
    yaw-=dx;pitch=clamp(pitch-dy,-1.48,1.48);aim();
  }
  function stand(index){
    station=index;
    const point=stations[index];
    camera.position.fromArray(point.eye);
    camera.lookAt(...point.target);
    pitch=camera.rotation.x;yaw=camera.rotation.y;aim();
    get('practice-station').textContent=point.name;
    cancelCharge();gesture=null;
  }
  function restore(){
    effects.clear();cancelCharge();queuedPower=null;
    const repairs=new Set();
    scene.traverse(mesh=>{if(mesh.userData.restoreEnergyDamage)repairs.add(mesh.userData.restoreEnergyDamage);});
    for(const repair of repairs)repair();
    furniture.reset();water.clear();
    destruction=0;impactTime=0;trauma=0;nextShot=0;
    get('practice-hits').textContent='破壞 0 次';
    hud.classList.remove('practice-hit');aim();
  }
  function exit(){
    if(!active)return;
    active=false;gesture=null;restore();
    for(const shadow of floorShadows)shadow.visible=true;
    world.setAttribute('aria-label',observationLabel);onModeChange(false);
  }
  function enter(){
    if(active)return;
    active=true;stand(0);
    for(const shadow of floorShadows)shadow.visible=false;
    world.setAttribute('aria-label','第一人稱瞄準，可用方向鍵調整、按住空白鍵蓄力並放開發射');
    onModeChange(true);
  }
  world.addEventListener('pointerdown',e=>{
    if(!active||gesture||e.button!==0)return;
    world.setPointerCapture(e.pointerId);
    gesture={id:e.pointerId,x:e.clientX,y:e.clientY,originX:e.clientX,originY:e.clientY,moved:false};
    beginCharge('aim');
  });
  world.addEventListener('pointermove',e=>{
    if(!gesture||gesture.id!==e.pointerId)return;
    if(!gesture.moved&&Math.hypot(e.clientX-gesture.originX,e.clientY-gesture.originY)>5){
      gesture.moved=true;
      if(chargeSource==='aim')cancelCharge();
    }
    if(gesture.moved)moveView((e.clientX-gesture.x)*.005,(e.clientY-gesture.y)*.005);
    gesture.x=e.clientX;gesture.y=e.clientY;
  });
  world.addEventListener('pointerup',e=>{
    if(e.pointerId!==gesture?.id)return;
    if(!gesture.moved)release('aim');
    gesture=null;
  });
  function cancelGesture(){gesture=null;cancelCharge();}
  world.addEventListener('pointercancel',cancelGesture);
  window.addEventListener('blur',cancelGesture);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelGesture();});
  world.addEventListener('contextmenu',e=>{if(active)e.preventDefault();});
  fireButton.onpointerdown=e=>{
    if(e.button!==0)return;
    fireButton.setPointerCapture(e.pointerId);beginCharge('button');
  };
  fireButton.onpointerup=()=>release('button');
  fireButton.onpointercancel=cancelGesture;
  fireButton.onclick=e=>{if(e.detail===0)fire(0);};
  document.addEventListener('keydown',e=>{
    if(!active)return;
    if(e.key==='Escape'){e.preventDefault();exit();return;}
    if(e.code==='Space'&&(e.target===world||e.target===fireButton)){
      e.preventDefault();if(!e.repeat)beginCharge('space');return;
    }
    const arrows={ArrowLeft:[-.055,0],ArrowRight:[.055,0],ArrowUp:[0,-.05],ArrowDown:[0,.05]};
    if(arrows[e.key]){e.preventDefault();moveView(...arrows[e.key]);}
  });
  document.addEventListener('keyup',e=>{
    if(active&&e.code==='Space'&&chargeSource==='space'){e.preventDefault();release('space');}
  });
  get('practice-exit').onclick=exit;
  get('practice-reset').onclick=()=>{restore();world.focus();};
  get('practice-station-switch').onclick=()=>{stand((station+1)%stations.length);world.focus();};
  return {
    camera,enter,exit,get active(){return active;},
    resize(aspect){camera.aspect=aspect;camera.updateProjectionMatrix();},
    update(dt){
      if(queuedPower!==null&&performance.now()>=nextShot)fire(queuedPower);
      water.update(dt);effects.update(dt);furniture.update(dt);
      if(impactTime>0){
        impactTime=Math.max(0,impactTime-dt);
        if(!impactTime)hud.classList.remove('practice-hit');
      }
      if(trauma>0){
        trauma=Math.max(0,trauma-dt);
        aim();
        if(motionAllowed())camera.rotateX(Math.sin(trauma*85)*trauma*.09);
      }
    }
  };
}
