import {breakableInstances} from './breakable-structure.js';
import {openWaterHeight} from './surface-waves.js';

// Local fixtures illuminate the ground and objects with distance-limited point lights.
export function buildCoastalLamps(T,scene,groundHeight) {
  const land=new T.Group();
  land.name='石徑、林緣與餐桌照明';
  scene.add(land);
  const painted=(color,roughness,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
  const bronze=painted(0x463e32,.56,.58), graphite=painted(0x34403c,.48,.55);
  const stainless=painted(0xb6b9ae,.31,.8), ivory=painted(0xe5dfc5,.46,.13);
  const amber=painted(0xd89b46,.49,.16),seaGreen=painted(0x39786a,.51,.18);
  const solar=painted(0x263643,.26,.5);
  function lens(color){
    const glass=new T.MeshStandardMaterial({color:0xdedbc9,emissive:color,emissiveIntensity:0,roughness:.3});
    // The curved diffuser is brightest facing the camera; its rim retains the lamp's tint.
    glass.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\n totalEmissiveRadiance*=mix(.16,1.,pow(abs(dot(normal,(isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition)))),2.));');
    };
    return glass;
  }
  const gardenGlass=lens(0xffc47b),tableGlass=lens(0xffc786);
  const cylinder=new T.CylinderGeometry(1,1,1,20);
  const cap=new T.CylinderGeometry(.62,1,1,24), disc=new T.CylinderGeometry(1,1,1,32);
  const box=new T.BoxGeometry(1,1,1);
  const batches=new Map();
  const transform=new T.Object3D();
  function part(parent,geometry,material,x,y,z,sx,sy,sz,rx=0,ry=0,rz=0){
    transform.position.set(x,y,z);transform.rotation.set(rx,ry,rz);transform.scale.set(sx,sy,sz);transform.updateMatrix();
    if(!batches.has(parent)) batches.set(parent,new Map());
    const surfaces=batches.get(parent);
    if(!surfaces.has(material)) surfaces.set(material,new Map());
    const shapes=surfaces.get(material);
    if(!shapes.has(geometry)) shapes.set(geometry,[]);
    shapes.get(geometry).push(transform.matrix.clone());
  }
  const landLights=[];
  function lamp(parent,name,x,y,z,color,power,range){
    const source=new T.PointLight(color,0,range,2);
    source.name=name;source.position.set(x,y,z);parent.add(source);
    return {source,power};
  }
  function lowLamp(x,z,height,radius,name,power){
    const y=groundHeight(x,z);
    part(land,disc,bronze,x,y+.036,z,radius*.74,.11,radius*.74);
    part(land,cylinder,graphite,x,y+height*.43,z,radius*.30,height*.84,radius*.30);
    part(land,cap,bronze,x,y+height*.78,z,radius,.07,radius);
    part(land,cylinder,gardenGlass,x,y+height-.12,z,radius*.71,.18,radius*.71);
    for(let i=0;i<3;i++){
      const angle=i*Math.PI*2/3;
      part(land,cylinder,bronze,x+Math.cos(angle)*radius*.74,y+height-.12,z+Math.sin(angle)*radius*.74,.008,.18,.008);
    }
    part(land,cap,bronze,x,y+height-.006,z,radius*1.12,.064,radius*1.12);
    landLights.push(lamp(land,name,x,y+height-.12,z,0xffc489,power,height*7.3));
  }
  lowLamp(4.35,5.48,.69,.132,'石階下的步道燈',5);
  lowLamp(8.72,7.02,.63,.127,'石徑轉彎燈',4.5);
  lowLamp(-9.2,2.55,.9,.18,'西側林緣矮燈',8.2);
  lowLamp(11.9,3.25,.86,.18,'東側林緣矮燈',7.5);
  lowLamp(-13.8,-.85,.82,.18,'西側棕櫚林矮燈',7.5);
  lowLamp(-9.35,-7.15,.86,.18,'西北闊葉林矮燈',8.2);
  lowLamp(7.9,-9.55,.84,.18,'東北闊葉林矮燈',8.2);
  lowLamp(14.25,-4.05,.82,.18,'東側海岸林矮燈',7.5);

  function groundLamp(x,z){
    const y=groundHeight(x,z);
    // Align the trim and lens with the local sand slope.
    const normal=new T.Vector3(groundHeight(x-.05,z)-groundHeight(x+.05,z),.1,
      groundHeight(x,z-.05)-groundHeight(x,z+.05)).normalize();
    const rot=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),normal));
    part(land,disc,stainless,x,y+.022,z,.128,.041,.128,rot.x,rot.y,rot.z);
    part(land,disc,gardenGlass,x+normal.x*.018,y+.022+normal.y*.018,z+normal.z*.018,.090,.026,.090,rot.x,rot.y,rot.z);
    landLights.push(lamp(land,'嵌地石徑燈',x,y+.13,z,0xffd69d,1.20,2.35));
  }
  groundLamp(3.,3.5);groundLamp(6.27,6.56);groundLamp(10.48,9.76);

  // A hanging lantern lights the plates below its hook.
  const poleX=-2.50,poleZ=4.45,baseY=groundHeight(poleX,poleZ),hangY=baseY+1.96;
  part(land,cylinder,bronze,poleX,baseY+1.05,poleZ,.03,2.16,.03);
  part(land,box,bronze,poleX+.23,hangY+.15,poleZ,.49,.034,.038);
  const lampX=poleX+.45;
  part(land,cylinder,bronze,lampX,hangY+.07,poleZ,.011,.15,.011);
  part(land,cap,bronze,lampX,hangY-.02,poleZ,.16,.08,.16);
  part(land,cylinder,tableGlass,lampX,hangY-.17,poleZ,.10,.24,.10);
  part(land,disc,bronze,lampX,hangY-.31,poleZ,.125,.05,.125);
  landLights.push(lamp(land,'餐桌提燈',lampX,hangY-.18,poleZ,0xffce92,17,6));

  function buoy(x,z,color,paint,name){
    const body=new T.Group();body.name=name;body.userData.blocksEnergyShots=true;scene.add(body);
    const hull=new T.LatheGeometry([new T.Vector2(.09,-.29),new T.Vector2(.32,-.21),
      new T.Vector2(.37,-.04),new T.Vector2(.35,.11),new T.Vector2(.26,.21),
      new T.Vector2(.15,.30),new T.Vector2(.12,.305)],36);
    part(body,hull,paint,0,0,0,1,1,1);
    part(body,cylinder,graphite,0,-.02,0,.374,.057,.374);
    part(body,cylinder,ivory,0,.32,0,.119,.095,.119);
    part(body,cylinder,paint,0,.42,0,.119,.115,.119);
    part(body,cap,graphite,0,.49,0,.17,.045,.17);
    const glass=lens(color);
    part(body,cylinder,glass,0,.595,0,.080,.17,.080);
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      part(body,cylinder,stainless,.102*Math.cos(a),.60,.102*Math.sin(a),.008,.18,.008);
    }
    part(body,cap,graphite,0,.704,0,.126,.051,.126);
    part(body,box,solar,0,.738,0,.159,.014,.129,-.1);
    const {source,power}=lamp(body,name+'信號燈',0,.61,0,color,5.0,4.2);
    return {body,x,z,glass,source,power};
  }
  const buoys=[buoy(-6.25,14.2,0xffac4c,amber,'西側琥珀浮標'),buoy(15.5,14.7,0x9ee4d2,seaGreen,'東側青綠浮標')];
  for(const [parent,surfaces] of batches) for(const [material,shapes] of surfaces) for(const [geometry,matrices] of shapes){
    const mesh=new T.InstancedMesh(geometry,material,matrices.length);
    matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
    mesh.castShadow=material.emissive.getHex()===0;mesh.receiveShadow=true;
    mesh.computeBoundingSphere();parent.add(mesh);
    if(parent===land){
      const lens=material===gardenGlass||material===tableGlass;
      breakableInstances(mesh,lens?'glass':'metal');
      if(lens){
        const breakGlass=mesh.userData.energyImpact,restoreGlass=mesh.userData.restoreEnergyDamage;
        mesh.userData.energyImpact=(point,radius)=>{
          const changed=breakGlass(point,radius);
          if(changed)for(const {source} of landLights){
            if(point.distanceToSquared(source.position)<(radius+.12)**2)source.visible=false;
          }
          return changed;
        };
        mesh.userData.restoreEnergyDamage=()=>{
          restoreGlass();
          for(const {source} of landLights)source.visible=true;
        };
      }
    }
  }
  const positions=buoys.map(()=>new T.Vector3()),radiance=buoys.map(()=>new T.Color());
  function update(seconds,wind,daylight){
    const dark=1.-T.MathUtils.smoothstep(daylight,.02,.72);
    gardenGlass.emissiveIntensity=8.0*dark;tableGlass.emissiveIntensity=9.0*dark;
    for(const {source,power} of landLights) source.intensity=power*dark;
    for(const [i,b] of buoys.entries()){
      const heave=openWaterHeight(b.x,b.z,seconds,wind);
      const slopeX=(openWaterHeight(b.x+.15,b.z,seconds,wind)-heave)/.15;
      const slopeZ=(openWaterHeight(b.x,b.z+.15,seconds,wind)-heave)/.15;
      b.body.position.set(b.x,heave,b.z);
      b.body.rotation.set(-slopeZ*.73,.4+i,slopeX*.73,'ZXY');
      const pulse=.51+.49*Math.pow(.5+.5*Math.cos(seconds*2.2+i*2.8),3);
      b.source.intensity=b.power*dark*pulse;
      b.glass.emissiveIntensity=dark*(3.+9.*pulse);
      b.source.getWorldPosition(positions[i]);
      radiance[i].copy(b.source.color).multiplyScalar(b.source.intensity);
    }
  }
  return {update,waterUniforms:{buoyPosition:{value:positions},buoyRadiance:{value:radiance}}};
}
