import * as T from './vendor/three.js';
import {Body, Box, ConvexPolyhedron, Quaternion, SAPBroadphase, Vec3, World} from './vendor/cannon-es-0.20.0.js';

const timeStep=1/90, chunkSize=2, sandCell=.5;
const corners=[[-1,-1],[-1,1],[1,1],[1,-1]];
const faces=[[3,2,1,0],[4,5,6],[4,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];
const asVec=v=>new Vec3(v.x,v.y,v.z);
const asQuat=q=>new Quaternion(q.x,q.y,q.z,q.w);

export function createFurniturePhysics(scene,groundHeight){
  const world=new World({gravity:new Vec3(0,-9.81,0),allowSleep:true});
  world.broadphase=new SAPBroadphase(world);
  world.defaultContactMaterial.friction=.56;
  world.defaultContactMaterial.restitution=.035;
  world.solver.iterations=17;

  const furniture=[],floorMeshes=[],groundChunks=new Map(),floorChunks=[];
  const matrix=new T.Matrix4(),worldPose=new T.Vector3(),rotation=new T.Quaternion();
  const origin=new T.Vector3(),dimensions=new T.Vector3(),size=new T.Vector3();
  let remainder=0;
  scene.updateMatrixWorld(true);
  scene.traverse(object=>{
    if(object.userData.furnitureFloor)floorMeshes.push({mesh:object,version:-1});
    const spec=object.userData.rigidFurniture;
    if(!spec)return;
    // Centre the physical mass on the furniture, even when the art pivot sits on the deck.
    const center=new T.Vector3();let volume=0;
    for(const box of spec.boxes){
      const v=box.size.reduce((a,b)=>a*b,1);
      center.addScaledVector(new T.Vector3(...box.center),v);volume+=v;
    }
    center.divideScalar(volume);
    const body=new Body({mass:spec.mass,angularDamping:.12,linearDamping:.025,sleepTimeLimit:.6,sleepSpeedLimit:.085});
    for(const box of spec.boxes){
      const offset=new T.Vector3(...box.center).sub(center);
      body.addShape(new Box(new Vec3(...box.size.map(n=>n/2))),asVec(offset),
        box.quaternion?new Quaternion(...box.quaternion):undefined);
    }
    body.position.copy(asVec(object.localToWorld(center.clone())));
    body.quaternion.copy(asQuat(object.getWorldQuaternion(rotation)));
    body.sleep();
    world.addBody(body);
    furniture.push({object,body,center,position:object.position.clone(),rotation:object.quaternion.clone(),
      startPosition:body.position.clone(),startRotation:body.quaternion.clone()});
  });

  // Separate solid prisms at the same half-metre boundaries as the excavation
  // volume preserve vertical crater lips. A continuous heightfield would create
  // a ramp between the pit bottom and its neighbour's intact top.
  function groundChunk(cx,cz){
    const x=cx*chunkSize,z=cz*chunkSize;
    const body=new Body({mass:0,position:new Vec3(x,0,z)});
    const cells=chunkSize/sandCell,half=sandCell/2;
    for(let ix=0;ix<cells;ix++)for(let iz=0;iz<cells;iz++){
      const px=(ix+.5)*sandCell,pz=(iz+.5)*sandCell;
      const top=corners.map(([dx,dz])=>groundHeight(x+px+dx*(half-.0001),z+pz+dz*(half-.0001)));
      const bottom=Math.min(-5.5,...top)-.5,mid=(bottom+Math.min(...top))/2;
      const vertices=[...corners.map(([dx,dz])=>new Vec3(dx*half,bottom-mid,dz*half)),
        ...corners.map(([dx,dz],i)=>new Vec3(dx*half,top[i]-mid,dz*half))];
      body.addShape(new ConvexPolyhedron({vertices,faces}),new Vec3(px,mid,pz));
    }
    world.addBody(body);
    return body;
  }
  function prepareGround(body){
    const reach=body.boundingRadius+.4;
    const {x,z}=body.position;
    for(let cx=Math.floor((x-reach)/chunkSize);cx<=Math.floor((x+reach)/chunkSize);cx++){
      for(let cz=Math.floor((z-reach)/chunkSize);cz<=Math.floor((z+reach)/chunkSize);cz++){
        const key=cx+','+cz;
        if(!groundChunks.has(key))groundChunks.set(key,groundChunk(cx,cz));
      }
    }
  }
  function refreshFloors(){
    if(!floorMeshes.some(({mesh,version})=>(mesh.instanceMatrix?.version??0)!==version))return;
    for(const body of floorChunks)world.removeBody(body);
    floorChunks.length=0;
    const chunks=new Map();
    for(const record of floorMeshes){
      const {mesh}=record;
      record.version=mesh.instanceMatrix?.version??0;
      if(!mesh.visible)continue;
      mesh.geometry.computeBoundingBox();
      const box=mesh.geometry.boundingBox;
      box.getSize(size);
      for(let i=0;i<(mesh.isInstancedMesh?mesh.count:1);i++){
        if(mesh.isInstancedMesh){mesh.getMatrixAt(i,matrix);matrix.premultiply(mesh.matrixWorld);}
        else matrix.copy(mesh.matrixWorld);
        matrix.decompose(origin,rotation,dimensions);
        box.getCenter(origin).applyMatrix4(matrix);
        const cx=Math.floor(origin.x/chunkSize),cz=Math.floor(origin.z/chunkSize),key=cx+','+cz;
        let body=chunks.get(key);
        if(!body){body=new Body({mass:0,position:new Vec3(cx*chunkSize,0,cz*chunkSize)});chunks.set(key,body);}
        const boxShape=new Box(new Vec3(Math.abs(size.x*dimensions.x)/2,Math.abs(size.y*dimensions.y)/2,Math.abs(size.z*dimensions.z)/2));
        body.addShape(boxShape,new Vec3(origin.x-body.position.x,origin.y,origin.z-body.position.z),asQuat(rotation));
      }
    }
    for(const body of chunks.values()){world.addBody(body);floorChunks.push(body);}
  }
  function afterBlast(point,radius,direction,directHit){
    for(const [key,body] of groundChunks){
      const dx=point.x-Math.max(body.position.x,Math.min(point.x,body.position.x+chunkSize));
      const dz=point.z-Math.max(body.position.z,Math.min(point.z,body.position.z+chunkSize));
      if(dx*dx+dz*dz<=radius*radius){world.removeBody(body);groundChunks.delete(key);}
    }
    refreshFloors();
    for(const {body,object} of furniture){
      const distance=body.position.distanceTo(point);
      if(distance>radius+body.boundingRadius+.4&&object!==directHit)continue;
      body.wakeUp();
      if(object===directHit&&direction){
        const impulse=asVec(direction).scale(body.mass*(.8+.5*radius));
        body.applyImpulse(impulse,new Vec3(point.x-body.position.x,point.y-body.position.y,point.z-body.position.z));
      }
      prepareGround(body);
    }
  }
  function update(dt){
    // Cap elapsed time after tab suspension. The solver always sees identical fixed steps.
    remainder+=Math.min(dt,.1);
    if(furniture.every(({body})=>body.sleepState===Body.SLEEPING)){remainder=0;return;}
    refreshFloors();
    for(const {body} of furniture)if(body.sleepState!==Body.SLEEPING)prepareGround(body);
    while(remainder>=timeStep){world.step(timeStep);remainder-=timeStep;}
    for(const {body,object,center} of furniture){
      rotation.copy(body.quaternion);
      worldPose.copy(center).applyQuaternion(rotation).negate().add(body.position);
      object.position.copy(object.parent.worldToLocal(worldPose));
      object.parent.getWorldQuaternion(object.quaternion).invert().multiply(rotation);
      object.updateMatrixWorld(true);
    }
  }
  function reset(){
    remainder=0;
    for(const body of groundChunks.values())world.removeBody(body);
    groundChunks.clear();
    for(const {body,object,position,rotation,startPosition,startRotation} of furniture){
      body.position.copy(startPosition);body.quaternion.copy(startRotation);body.sleep();
      body.force.setZero();body.torque.setZero();body.aabbNeedsUpdate=true;
      object.position.copy(position);object.quaternion.copy(rotation);object.updateMatrixWorld(true);
    }
    // Floor instances may be restored without any subsequent blast before play resumes.
    for(const floor of floorMeshes)floor.version=-1;
  }
  return {update,afterBlast,reset};
}
