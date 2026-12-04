import * as T from 'three';
import {buildSeabed,detailTerrain} from './seabed.js';
import {buildThreeStarDragonBall} from './three-star-dragon-ball.js';
import {createWater} from './tide-water.js';
import {enableTerrainDamage} from './terrain-damage.js';

// The shoreline is a closed survey line in metres, following the setting plan.
const survey = [[-21,-1],[-19,-8],[-10,-14],[0,-15],[8,-13.7],[15,-12],[19,-7],[21,1],[18,7],[16,11],[11,12],[6,9],[1,8],[-5,8.8],[-9,7],[-13,6.4],[-16,8.8],[-18.2,12.6],[-19.7,10],[-18,5]];
const coast = new T.CatmullRomCurve3(survey.map(([x,z])=>new T.Vector3(x,0,z)),true).getPoints(192);
// Sample signed distances to the closed shoreline, including narrow inlets.
const columns=271,rows=241,field=new Float32Array(columns*rows);
for(let row=0;row<rows;row++)for(let col=0;col<columns;col++){
  const x=col/5-27,z=row/5-24;
  let inside=false,nearest=Infinity;
  for(let k=1;k<coast.length;k++){
    const a=coast[k-1],b=coast[k],u=b.x-a.x,v=b.z-a.z;
    const t=T.MathUtils.clamp(((x-a.x)*u+(z-a.z)*v)/(u*u+v*v),0,1);
    nearest=Math.min(nearest,(x-a.x-t*u)**2+(z-a.z-t*v)**2);
    if((a.z>z)!==(b.z>z) && x<a.x+(z-a.z)*u/v)inside=!inside;
  }
  field[row*columns+col]=Math.sqrt(nearest)*(inside?1:-1);
}
export function shoreDistance(x,z){
  const u=T.MathUtils.clamp((x+27)*5,0,columns-1.001),v=T.MathUtils.clamp((z+24)*5,0,rows-1.001);
  const col=Math.floor(u),row=Math.floor(v),k=row*columns+col;
  return T.MathUtils.lerp(T.MathUtils.lerp(field[k],field[k+1],u-col),T.MathUtils.lerp(field[k+columns],field[k+columns+1],u-col),v-row);
}
const smooth=(low,high,x)=>T.MathUtils.smoothstep(x,low,high);
export function groundHeight(x,z){
  const d=shoreDistance(x,z);
  if(d<0){
    const depth=-d;
    const bars=.13*Math.sin(x*.79+z*.45+.8*Math.sin(z*.4))+.08*Math.sin(z*1.17-x*.31);
    return -Math.min(4.35,depth*(.18+.03*Math.sin(x*.35)))+smooth(.1,3.2,depth)*bars;
  }
  const dune=smooth(.4,6.5,d)*(.22*Math.sin(x*.31+z*.26)+.16*Math.cos(z*.55));
  return .68*smooth(0,2.4,d)+.7*smooth(1.7,6,d)+dune+.35*smooth(2,8,d)*smooth(0,12,-z);
}
let excavatedFloorHeight;
export function damagedGroundHeight(x,z){
  return excavatedFloorHeight?.(x,z) ?? groundHeight(x,z);
}
function roundedShape(w,h,r){
  const x=-w/2,y=-h/2, s=new T.Shape();
  s.moveTo(x+r,y);s.lineTo(-x-r,y);s.quadraticCurveTo(-x,y,-x,y+r);
  s.lineTo(-x,-y-r);s.quadraticCurveTo(-x,-y,-x-r,-y);
  s.lineTo(x+r,-y);s.quadraticCurveTo(x,-y,x,-y-r);
  s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);
  return s;
}
function makeTerrain(){
  const terrainGeometry=new T.PlaneGeometry(54,48,216,192);
  terrainGeometry.rotateX(-Math.PI/2);
  const positions=terrainGeometry.attributes.position,shoreProfile=[];
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),z=positions.getZ(i),d=shoreDistance(x,z);
    const forestEdge=4.0+1.3*Math.sin(x*.22+z*.36)+.7*Math.sin(x*.73-z*.26)+1.8*smooth(-2,8,z);
    shoreProfile.push(d,d-forestEdge);
    positions.setY(i,groundHeight(x,z));
  }
  const indices=terrainGeometry.getIndex().array,trimmed=[];
  for(let j=0;j<indices.length;j+=3){
    const k=indices[j],qx=Math.max(Math.abs(positions.getX(k))-25,0),qz=Math.max(Math.abs(positions.getZ(k))-22,0);
    if(qx*qx+qz*qz<3.98)trimmed.push(indices[j],indices[j+1],indices[j+2]);
  }
  terrainGeometry.setIndex(trimmed);
  terrainGeometry.setAttribute('shoreProfile',new T.Float32BufferAttribute(shoreProfile,2));terrainGeometry.computeVertexNormals();
  const mat=new T.MeshStandardMaterial({roughness:.94});
  detailTerrain(T,mat);
  const terrain=new T.Mesh(terrainGeometry,mat);
  terrain.name='可挖掘的沙岸與島嶼地表';terrain.receiveShadow=true;
  excavatedFloorHeight=enableTerrainDamage(T,terrain);
  return terrain;
}
export function buildCoast(scene,renderer,light,buoyUniforms){
  const terrain=makeTerrain();scene.add(terrain);
  const rim=new T.Group();scene.add(rim);
  const outline=roundedShape(54,48,2),points=outline.getPoints(18);
  const positions=[],colors=[];
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    for(const [p,y] of [[a,-4.6],[b,-4.6],[a,.015],[a,.015],[b,-4.6],[b,.015]]){
      positions.push(p.x,y,-p.y);const tint=new T.Color(y<0?'#22545c':'#7eacaa');colors.push(tint.r,tint.g,tint.b);
    }
  }
  const edgeGeometry=new T.BufferGeometry();
  edgeGeometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));edgeGeometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  const edge=new T.Mesh(edgeGeometry,new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}));rim.add(edge);
  // The diorama cut is only visible from the all-island camera.
  const paper=document.createElement('canvas');paper.width=512;paper.height=512;
  const ink=paper.getContext('2d');ink.filter='blur(13px)';ink.fillStyle='rgba(32,58,61,.34)';ink.beginPath();ink.roundRect(53,61,407,398,18);ink.fill();
  const shadeTexture=new T.CanvasTexture(paper);shadeTexture.colorSpace=T.SRGBColorSpace;
  const shadow=new T.Mesh(new T.PlaneGeometry(68,62),new T.MeshBasicMaterial({map:shadeTexture,transparent:true,depthWrite:false,toneMapped:false}));
  shadow.rotation.x=-Math.PI/2;shadow.position.set(.7,-4.65,-.6);rim.add(shadow);
  const width=384,height=336,values=new Uint8Array(width*height);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const distance=shoreDistance((x+.5)/width*54-27,(y+.5)/height*48-24);
    values[y*width+x]=Math.round(T.MathUtils.clamp((distance+24)/32,0,1)*255);
  }
  const field=new T.DataTexture(values,width,height,T.RedFormat);field.minFilter=field.magFilter=T.LinearFilter;field.needsUpdate=true;
  const seabed=buildSeabed(T,scene,groundHeight,shoreDistance);
  scene.add(buildThreeStarDragonBall(T,terrain));
  const draw=createWater(renderer,scene,field,light,buoyUniforms,seabed.swimmingFloor);
  return function renderCoast(camera,time,strength,boxed){
    rim.visible=boxed;seabed.animate(time);
    draw(camera,time,strength,boxed);
  };
}
