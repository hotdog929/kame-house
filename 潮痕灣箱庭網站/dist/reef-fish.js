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
const startingAngles=[0,.68,1.32,2.63,3.42,4.55,5.27];
const centreX=2.9, centreZ=16.7;

export function createReefFish(THREE) {
  const poses=reefFish.map(()=>new THREE.Vector4());
  const motion=reefFish.map(()=>new THREE.Vector4());
  const uniforms={
    fishPose:{value:poses}, fishMotion:{value:motion},
    fishBodyPaint:{value:reefFish.map(([body])=>new THREE.Color(body))},
    fishFinPaint:{value:reefFish.map(([,fin])=>new THREE.Color(fin))},
    shoalCentre:{value:new THREE.Vector2(centreX,centreZ)}
  };
  function swim(seconds) {
    reefFish.forEach((fish,i)=>{
      const phase=startingAngles[i];
      const lane=.13*Math.cos(phase*2.);
      const angle=seconds*.27+phase+.095*Math.sin(seconds*.61+i);
      const bend=2*angle+phase*.17;
      const x=centreX+(1.63+lane)*Math.cos(angle)+.12*Math.sin(bend);
      const z=centreZ+(1.08+lane)*Math.sin(angle)+.09*Math.cos(bend);
      const heading=Math.atan2((1.08+lane)*Math.cos(angle)-.18*Math.sin(bend),
        -(1.63+lane)*Math.sin(angle)+.24*Math.cos(bend));
      const depth=.43+.06*(i%3)+.048*Math.sin(2*angle+i);
      poses[i].set(x,-depth,z,heading);
      motion[i].set(fish[2],.38*Math.sin(seconds*(7.4+i*.18)+phase),
        .11*Math.cos(2*angle+i),.08*Math.sin(angle+phase));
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
uniform vec2 shoalCentre;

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
  vec2 atFishDepth=bottom.xz+sunDirection.xz*((-.49-bottom.y)/sunDirection.y);
  if(any(greaterThan(abs(atFishDepth-shoalCentre),vec2(3.5,3.))))return 1.;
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
  // All swimming paths lie within two metres of this channel.
  vec2 atFishDepth=waterPoint.xz+ray.xz*((-.49-waterPoint.y)/ray.y);
  if(any(greaterThan(abs(atFishDepth-shoalCentre),vec2(2.55,2.05))))return false;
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
