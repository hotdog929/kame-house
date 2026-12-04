// Colours are specified as paint swatches, then converted to scene-linear RGB by Three.
const reefFish = [
  ['#ff741a','#fff4cc',1.00],
  ['#205bea','#ffd331',1.10],
  ['#ff4c99','#6d269e',.88],
  ['#ffcf21','#263c63',.98],
  ['#11bcb2','#fbd34b',1.06],
  ['#a443e8','#ff9738',.93],
  ['#e73c28','#a9f0ff',.96]
];
// The west side of the dock opens onto a continuous stretch of submerged lagoon.
const swimmingArea={west:-12,east:8.4,north:13.1,south:22.8};
const startingPlaces=[[3.6,16.2],[1.2,15.2],[4.7,19.1],[-3.2,16.9],
  [-2.35,18.6],[-6.4,19.6],[6.2,16.4]];
const between=(low,high)=>low+(high-low)*Math.random();
const clamp=(value,low,high)=>Math.max(low,Math.min(high,value));

export function createReefFish(THREE,swimmingFloor) {
  const poses=reefFish.map(()=>new THREE.Vector4());
  const motion=reefFish.map(()=>new THREE.Vector4());
  const bounds=new THREE.Vector4();
  const uniforms={
    fishPose:{value:poses}, fishMotion:{value:motion},
    fishBodyPaint:{value:reefFish.map(([body])=>new THREE.Color(body))},
    fishFinPaint:{value:reefFish.map(([,fin])=>new THREE.Color(fin))},
    fishBounds:{value:bounds}
  };
  function openWater(x,z,y){
    return x>=swimmingArea.west && x<=swimmingArea.east &&
      z>=swimmingArea.north && z<=swimmingArea.south && y>swimmingFloor(x,z)+.24;
  }
  function chooseDestination(fish){
    // Pick a different heading, depth and cruising speed for each leg. Check
    // the whole crossing so a target on the far side of a reef cannot trap it.
    for(let attempt=0;attempt<48;attempt++){
      const heading=fish.heading+between(-Math.PI,Math.PI);
      const distance=between(2.1,8.5);
      const dx=Math.cos(heading)*distance, dz=Math.sin(heading)*distance;
      const depth=between(-.91,-.47);
      const samples=Math.ceil(distance/.23);
      let clear=true;
      for(let j=1;j<=samples;j++){
        const progress=j/samples;
        if(!openWater(fish.x+dx*progress,fish.z+dz*progress,Math.min(fish.y,depth))){
          clear=false;break;
        }
      }
      if(!clear)continue;
      fish.goalX=fish.x+dx;fish.goalZ=fish.z+dz;fish.goalY=depth;
      fish.cruise=between(.27,.84);
      fish.patience=distance/fish.cruise*1.9+3;
      return;
    }
    fish.goalX=fish.x;fish.goalZ=fish.z;fish.goalY=fish.y;
    fish.cruise=.12;fish.patience=.45;
  }

  const swimmers=startingPlaces.map(([x,z],i)=>{
    const fish={x,z,y:-.52,heading:between(-Math.PI,Math.PI),speed:.32,
      phase:between(0,Math.PI*2),bend:0,pitch:0,drift:between(0,6),rhythm:.57+i*.06};
    chooseDestination(fish);
    return fish;
  });
  function advance(fish,dt){
    fish.patience-=dt;
    const remaining=Math.hypot(fish.goalX-fish.x,fish.goalZ-fish.z);
    if(remaining<.45||fish.patience<=0)chooseDestination(fish);
    const bearing=Math.atan2(fish.goalZ-fish.z,fish.goalX-fish.x);
    let dx=Math.cos(bearing), dz=Math.sin(bearing);
    for(const other of swimmers){
      if(other===fish)continue;
      const x=fish.x-other.x,z=fish.z-other.z;
      const gap=Math.hypot(x,z,fish.y-other.y);
      if(gap<1.12 && gap>.001){
        const steer=2.7*(1-gap/1.12)/gap;
        dx+=x*steer;dz+=z*steer;
      }
    }
    fish.drift+=dt*fish.rhythm;
    const desired=Math.atan2(dz,dx)+.14*Math.sin(fish.drift);
    const error=Math.atan2(Math.sin(desired-fish.heading),Math.cos(desired-fish.heading));
    const turn=clamp(error*2.4,-1.65,1.65);
    fish.heading+=turn*dt;
    const cruise=fish.cruise*(.87+.13*Math.cos(fish.drift))*(1-.76*Math.min(1,Math.abs(error)));
    fish.speed+=(cruise-fish.speed)*dt*2;
    const step=fish.speed*dt;
    const x=fish.x+step*Math.cos(fish.heading), z=fish.z+step*Math.sin(fish.heading);
    const y=fish.y+clamp(fish.goalY-fish.y,-.13,.13)*dt;
    if(openWater(x,z,y)){
      fish.x=x;fish.z=z;
    }else if(Math.abs(error)<.45){
      fish.patience=0;
    }
    const lastY=fish.y;
    if(openWater(fish.x,fish.z,y))fish.y=y;
    fish.pitch+=(Math.atan2(fish.y-lastY,Math.max(.001,step))-fish.pitch)*dt*3;
    fish.bend+=(turn*.18-fish.bend)*dt*3;
    fish.phase+=dt*(3.5+fish.speed*6.5);
  }

  let previousTime=0;
  function swim(seconds){
    // Only advance on playing time. Substeps keep turns clear of rocks on slow frames.
    const elapsed=clamp(seconds-previousTime,0,2);
    previousTime=seconds;
    const steps=Math.ceil(elapsed*24);
    for(let step=0;step<steps;step++)for(const fish of swimmers)advance(fish,elapsed/steps);
    bounds.set(Infinity,Infinity,-Infinity,-Infinity);
    swimmers.forEach((fish,i)=>{
      poses[i].set(fish.x,fish.y,fish.z,fish.heading);
      motion[i].set(reefFish[i][2],(.19+.26*fish.speed)*Math.sin(fish.phase),fish.pitch,fish.bend);
      bounds.x=Math.min(bounds.x,fish.x-.43);bounds.y=Math.min(bounds.y,fish.z-.43);
      bounds.z=Math.max(bounds.z,fish.x+.43);bounds.w=Math.max(bounds.w,fish.z+.43);
    });
  }
  swim(0);
  return {uniforms,swim};
}

// Intersect the bent viewing ray with the seven fish before it reaches the reef.
// This also resolves the slender fins from oblique views between seabed captures.
export const reefFishRefraction = `
uniform vec4 fishPose[7], fishMotion[7];
uniform vec3 fishBodyPaint[7], fishFinPaint[7];
uniform vec4 fishBounds;

// Test the actual ray segment against the current extent of all seven fish.
bool outsideFishBounds(vec2 start,vec2 end){
  return any(lessThan(max(start,end),fishBounds.xy)) || any(greaterThan(min(start,end),fishBounds.zw));
}

float fishBodyHit(vec3 origin,vec3 ray,vec3 radius){
  vec3 o=origin/radius, d=ray/radius;
  float a=dot(d,d), b=dot(o,d), c=dot(o,o)-1.;
  float disc=b*b-a*c;
  return disc>0.?(-b-sqrt(disc))/a:-1.;
}

void fishFin(vec3 o,vec3 d,vec3 a,vec3 b,vec3 c,vec3 colour,
             inout float nearest,inout vec3 paint,inout vec3 normal){
  vec3 ab=b-a,ac=c-a,n=cross(ab,ac);
  float denom=dot(d,n);
  if(abs(denom)<.00001)return;
  float t=dot(a-o,n)/denom;
  if(t<=0.||t>=nearest)return;
  vec3 crossed=cross(o-a,d);
  float u=dot(ac,crossed)/(-denom),v=-dot(ab,crossed)/(-denom);
  if(u<0.||v<0.||u+v>1.)return;
  nearest=t;normal=normalize(denom>0.?-n:n);
  paint=colour*(.83+.17*smoothstep(.02,.12,min(u,v)));
}


// Project a soft silhouette onto submerged surfaces along the same sunlight
// direction used for the waves. The penumbra grows with the fish-to-reef gap.
float reefFishShadow(vec3 bottom){
  if(directSun<.05||sunDirection.y<.16)return 1.;
  if(outsideFishBounds(bottom.xz,bottom.xz+3.*sunDirection.xz))return 1.;
  float shade=1.;
  for(int i=0;i<7;i++){
    vec4 pose=fishPose[i];
    float distanceToFish=(pose.y-bottom.y)/sunDirection.y;
    if(distanceToFish<=0.||distanceToFish>3.)continue;
    vec2 delta=bottom.xz+sunDirection.xz*distanceToFish-pose.xz;
    vec2 axis=vec2(cos(pose.w),sin(pose.w));
    vec2 local=vec2(dot(delta,axis),dot(delta,vec2(-axis.y,axis.x)));
    vec2 spread=vec2(.22,.09)*fishMotion[i].x+.05*distanceToFish;
    float shadow=1.-smoothstep(.46,1.35,length(local/spread));
    shade=min(shade,1.-.38*directSun*exp(-.46*distanceToFish)*shadow);
  }
  return shade;
}

bool findReefFish(vec3 waterPoint,vec3 ray,inout float path,out vec3 radiance){
  if(outsideFishBounds(waterPoint.xz,waterPoint.xz+path*ray.xz))return false;
  bool found=false;
  for(int i=0;i<7;i++){
    vec4 pose=fishPose[i],motion=fishMotion[i];
    vec3 offset=waterPoint-pose.xyz;
    float approach=clamp(-dot(offset,ray),0.,path);
    vec3 miss=offset+ray*approach;
    if(dot(miss,miss)>.18)continue;

    float yaw=pose.w, pitch=motion.z, bank=motion.w;
    vec3 forward=vec3(cos(yaw)*cos(pitch),sin(pitch),sin(yaw)*cos(pitch));
    vec3 side=vec3(-sin(yaw),0.,cos(yaw));
    vec3 up=cross(side,forward);
    mat3 axes=mat3(forward,up*cos(bank)+side*sin(bank),side*cos(bank)-up*sin(bank));
    vec3 o=(offset*axes)/motion.x, d=ray*axes;
    vec3 paint=vec3(0.), n=vec3(0.);
    float limit=path/motion.x, nearest=limit;
    vec3 radius=vec3(.202,.102+.011*mod(float(i),3.),.072);
    float t=fishBodyHit(o,d,radius);
    vec3 mainColour=fishBodyPaint[i],finColour=fishFinPaint[i];
    if(t>0.&&t<nearest){
      nearest=t;
      vec3 pos=(o+d*t)/radius;
      n=normalize(pos/radius);
      float x=pos.x+.10*pos.y*pos.y;
      float style=mod(float(i),3.);
      if(style<.5){
        float bars=min(abs(x+.46),abs(x-.38));
        paint=mix(vec3(.02,.027,.034),mainColour,smoothstep(.16,.21,bars));
        paint=mix(finColour,paint,smoothstep(.096,.13,bars));
      }else if(style<1.5){
        float ribbon=abs(pos.y-.30*sin(2.9*x)-.24);
        paint=mix(finColour,mainColour,smoothstep(.10,.17,ribbon));
      }else{
        paint=mix(finColour,mainColour,smoothstep(-.61,-.27,x+.24*pos.y));
        float fleck=length(vec2((x+.06)*1.4,pos.y-.28));
        paint=mix(vec3(.9,.68,.26),paint,smoothstep(.13,.17,fleck));
      }
      paint=mix(paint,vec3(.85,.81,.62),.40*smoothstep(.1,.98,-pos.y));
      float eye=length((pos.xy-vec2(.65,.24))*vec2(1.36,.92));
      paint=mix(vec3(.9,.79,.48),paint,smoothstep(.17,.21,eye));
      paint=mix(vec3(.008,.015,.023),paint,smoothstep(.10,.145,eye));
    }
    // A forked tail rotates about the narrow root, independently of the body.
    float sway=motion.y;
    vec3 root=vec3(-.157,0.,0.);
    vec3 tip=vec3(-.343,.096,.18*sway), low=vec3(tip.x,-.093,tip.z);
    vec3 notch=vec3(-.282,0.,.126*sway);
    fishFin(o,d,root,tip,notch,finColour,nearest,paint,n);
    fishFin(o,d,root,notch,low,finColour*.86,nearest,paint,n);
    fishFin(o,d,vec3(.093,.075,0.),vec3(-.067,.155,.006),vec3(-.151,.05,0.),
      mix(mainColour,finColour,.49),nearest,paint,n);
    fishFin(o,d,vec3(.011,-.081,0.),vec3(-.115,-.14,0.),vec3(-.149,-.046,0.),
      finColour*.73,nearest,paint,n);
    float flank=sign(o.z);
    fishFin(o,d,vec3(.061,.005,flank*.067),vec3(-.06,-.056,flank*.127),
      vec3(-.049,.001,flank*.077),mix(mainColour,finColour,.63),nearest,paint,n);
    if(nearest>=limit)continue;
    path=nearest*motion.x;found=true;
    vec3 worldNormal=axes*n;
    float sun=max(0.,dot(worldNormal,sunDirection));
    float moon=max(0.,dot(worldNormal,moonDirection));
    radiance=paint*(mix(vec3(.031,.054,.088),vec3(.46,.55,.60),daylight)
      +solarTint*directSun*(.24+.94*sun)+moonTint*moonlight*(.055+.14*moon));
  }
  return found;
}
`;
