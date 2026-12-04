import * as T from 'three';
import {openWaterHeight} from './surface-waves.js';

const capacity=8, lifetime=2.15;
const scenes=new WeakMap();

export function waterImpactUniforms(scene){
  if(!scenes.has(scene)){
    scenes.set(scene,{
      waterStrikeCount:{value:0},
      waterStrikes:{value:Array.from({length:capacity},()=>new T.Vector4())}
    });
  }
  return scenes.get(scene);
}

// Each packet travels outwards. The gradient perturbs both reflection and refraction.
export const waterStrikeShader=`
uniform int waterStrikeCount;
uniform vec4 waterStrikes[${capacity}];
vec4 impactWave(vec2 p){
  vec4 result=vec4(0.);
  for(int i=0;i<${capacity};i++){
    if(i>=waterStrikeCount) break;
    vec4 hit=waterStrikes[i];
    vec2 delta=p-hit.xy;
    float r=length(delta),age=hit.z, power=hit.w;
    float s=r-age*(2.65+power*.9);
    if(abs(s)>1.7)continue;
    float envelope=exp(-3.6*s*s)*(1.-smoothstep(1.25,${lifetime},age))/(1.+r*.55);
    float phase=6.8*s;
    float amplitude=(.12+.10*power)*envelope;
    result.x+=amplitude*cos(phase);
    float slope=amplitude*(-6.8*sin(phase)-7.2*s*cos(phase)-.55*cos(phase)/(1.+r*.55));
    result.yz+=slope*delta/max(r,.12);
    result.w+=envelope*(.55+.38*power)*smoothstep(-.2,.8,cos(phase));
  }
  return result;
}
`;

function waveDisplacement(strike,x,z){
  const r=Math.hypot(x-strike.x,z-strike.y);
  const s=r-strike.z*(2.65+strike.w*.9);
  if(Math.abs(s)>1.7)return 0;
  const envelope=Math.exp(-3.6*s*s)*(1-T.MathUtils.smoothstep(strike.z,1.25,lifetime))/(1+r*.55);
  return (.12+.10*strike.w)*envelope*Math.cos(6.8*s);
}

function crownGeometry(){
  const positions=[],colors=[],faces=[];
  const count=48;
  for(let i=0;i<count;i++){
    const a=2*Math.PI*i/count;
    const ridge=.5+.5*Math.sin(a*11+.7*Math.cos(a*3));
    const height=.12+.83*ridge**2.2+.09*Math.sin(a*5+.6);
    for(const [r,y,c] of [[.38,0,.53],[.84,.075+.17*ridge,.74],[.94+.08*ridge,height,1]]){
      positions.push(Math.cos(a)*r,y,Math.sin(a)*r);
      colors.push(.28+.65*c,.70+.27*c,.74+.26*c);
    }
    const j=(i+1)%count;
    for(let band=0;band<2;band++){
      const a=i*3+band,b=j*3+band;
      faces.push(a,b,b+1,a,b+1,a+1);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geometry.setIndex(faces);geometry.computeVertexNormals();
  return geometry;
}

export function createWaterImpacts(scene,groundHeight,shoreDistance=()=>-3){
  const uniforms=waterImpactUniforms(scene);
  const events=[];
  const group=new T.Group();group.name='氣功彈擊水飛沫';scene.add(group);
  const surface=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.23,emissive:0x143c46,emissiveIntensity:.32});
  const shape=crownGeometry(),crownPool=[];
  const dropsPerShot=32;
  const droplets=new T.InstancedMesh(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({
    color:0xc1f6fc,roughness:.2,emissive:0x123a47,emissiveIntensity:.35
  }),capacity*dropsPerShot);
  droplets.name='拋起又落回水面的水滴';
  droplets.count=0;droplets.frustumCulled=false;
  droplets.instanceMatrix.setUsage(T.DynamicDrawUsage);
  group.add(droplets);
  const transform=new T.Object3D(),sample=new T.Vector3(),up=new T.Vector3(0,1,0),velocity=new T.Vector3();
  function height(x,z,time,wind){
    const shore=shoreDistance(x,z);
    let value=.014+(openWaterHeight(x,z,time,wind)-.014)*(.44+.56*T.MathUtils.smoothstep(-shore,0,3));
    for(let i=0;i<events.length;i++)value+=waveDisplacement(uniforms.waterStrikes.value[i],x,z);
    return value;
  }
  function intersect(ray,maxDistance,seaTime,wind){
    const origin=ray.origin,direction=ray.direction;
    // Bracket only the vertical range the visible waves can occupy, then refine
    // the closest crossing. This also catches grazing shots against approaching crests.
    const limit=.035+.174*(.42+.58*wind)+events.length*.22;
    let near=0,far=maxDistance;
    if(Math.abs(direction.y)>1e-8){
      const a=(-limit-origin.y)/direction.y,b=(limit-origin.y)/direction.y;
      near=Math.max(0,Math.min(a,b));far=Math.min(far,Math.max(a,b));
    }else if(Math.abs(origin.y)>limit)return null;
    if(far<=near)return null;
    function above(distance){
      ray.at(distance,sample);
      return sample.y-height(sample.x,sample.z,seaTime,wind);
    }
    let previous=near,abovePrevious=above(near);
    for(let distance=Math.min(far,near+.11);;distance=Math.min(far,distance+.11)){
      const aboveNow=above(distance);
      if(abovePrevious>=0&&aboveNow<=0){
        let lo=previous,hi=distance;
        for(let step=0;step<11;step++){
          const mid=(lo+hi)*.5;
          if(above(mid)>0)lo=mid;else hi=mid;
        }
        ray.at((lo+hi)*.5,sample);
        if(groundHeight(sample.x,sample.z)<sample.y-.001)return sample.clone();
      }
      if(distance===far)break;
      previous=distance;abovePrevious=aboveNow;
    }
    return null;
  }

  function release(event){
    event.crown.visible=false;crownPool.push(event.crown);
  }
  function splash(point,power){
    if(events.length===capacity)release(events.shift());
    let crown=crownPool.pop();
    if(!crown){
      crown=new T.Mesh(shape,surface);crown.name='擊水揚起的冠狀浪花';group.add(crown);
    }
    crown.position.copy(point);crown.rotation.y=Math.random()*2*Math.PI;
    crown.visible=true;
    const strength=T.MathUtils.clamp(power,0,1);
    const count=Math.round(17+strength*(dropsPerShot-17));
    const drops=Array.from({length:count},(_,i)=>{
      const angle=(i+Math.random()*.8)*2*Math.PI/count;
      const speed=(.9+Math.random()*2.6)*(.8+.42*strength);
      return {x:Math.cos(angle),z:Math.sin(angle),speed,lift:(2.5+Math.random()*3.1)*(.9+.32*strength),size:(.021+.043*Math.random())*(1+strength*.3)};
    });
    events.push({point:point.clone(),age:0,power:strength,crown,drops});
    update(0);
  }
  function update(dt){
    if(!events.length)return;
    let count=0;
    for(let i=events.length-1;i>=0;i--){
      const event=events[i];event.age+=dt;
      if(event.age>=lifetime){release(event);events.splice(i,1);}
    }
    events.forEach(({point,age,power,crown,drops},index)=>{
      uniforms.waterStrikes.value[index].set(point.x,point.z,age,power);
      const crownAge=age/(.44+.12*power);
      crown.visible=crownAge<1;
      if(crown.visible){
        const radius=(.24+.77*(1-(1-crownAge)**2))*(.76+.65*power);
        const lift=(.12+.88*Math.sin(Math.PI*crownAge))*(.86+.81*power);
        crown.position.y=point.y-.09-.16*crownAge;
        crown.scale.set(radius,lift,radius);
      }
      for(const drop of drops){
        const y=drop.lift*age-4.905*age*age;
        if(y<0)continue;
        const r=.18+drop.speed*age;
        transform.position.set(point.x+drop.x*r,point.y+y,point.z+drop.z*r);
        velocity.set(drop.x*drop.speed,drop.lift-9.81*age,drop.z*drop.speed).normalize();
        transform.quaternion.setFromUnitVectors(up,velocity);
        transform.scale.set(drop.size,drop.size*(1.5+.35*drop.speed),drop.size);
        transform.updateMatrix();droplets.setMatrixAt(count++,transform.matrix);
      }
    });
    uniforms.waterStrikeCount.value=events.length;
    droplets.count=count;droplets.instanceMatrix.needsUpdate=true;
  }
  function clear(){
    for(const event of events)release(event);
    events.length=0;uniforms.waterStrikeCount.value=0;droplets.count=0;
  }
  return {intersect,splash,update,clear};
}
