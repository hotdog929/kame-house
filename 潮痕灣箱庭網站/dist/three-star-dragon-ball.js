// All dimensions are in metres. The decoration curves around the same sphere
// as the amber surface, with fixed positions in the ball's local coordinates.
export function buildThreeStarDragonBall(THREE,terrain) {
  const scale=.25;
  const radius=.235*scale;
  const sphere=new THREE.SphereGeometry(radius,64,48);
  const amber=new THREE.MeshPhysicalMaterial({
    color:0xff9015,roughness:.23,metalness:0,clearcoat:1,clearcoatRoughness:.13,
    envMapIntensity:.48
  });
  const ball=new THREE.Mesh(sphere,amber);
  ball.name='海床上的三星球';
  ball.castShadow=ball.receiveShadow=true;

  const down=new THREE.Vector3(0,-1,0);
  const ray=new THREE.Raycaster(new THREE.Vector3(-11.10,3,10.60),down);
  const [bed]=ray.intersectObject(terrain,false);
  ball.position.copy(bed.point).addScaledVector(bed.face.normal,radius-.005*scale);

  const paint=new THREE.MeshStandardMaterial({color:0xa70c08,roughness:.36});
  const front=new THREE.Vector3(.53,.75,.39).normalize();
  const right=new THREE.Vector3().crossVectors(new THREE.Vector3(0,1,0),front).normalize();
  const up=new THREE.Vector3().crossVectors(front,right);
  // Subdivide each wedge so even the middle of a star follows the curvature.
  function starOnSphere(cx,cy){
    const vertices=[],indices=[];
    const divisions=4,outer=.245,inner=outer*.43;
    for(let wedge=0;wedge<10;wedge++){
      const a=wedge*Math.PI/5,b=(wedge+1)*Math.PI/5;
      const r1=wedge%2?inner:outer,r2=wedge%2?outer:inner;
      const first=vertices.length/3;
      for(let row=0;row<=divisions;row++){
        for(let col=0;col<=row;col++){
          const u=(row-col)/divisions,v=col/divisions;
          const x=cx+u*r1*Math.sin(a)+v*r2*Math.sin(b);
          const y=cy+u*r1*Math.cos(a)+v*r2*Math.cos(b);
          const point=front.clone().multiplyScalar(Math.sqrt(1-x*x-y*y))
            .addScaledVector(right,x).addScaledVector(up,y).multiplyScalar(radius+.00065*scale);
          vertices.push(point.x,point.y,point.z);
          if(row===divisions)continue;
          const index=first+row*(row+1)/2+col;
          indices.push(index,index+row+2,index+row+1);
          if(col<row)indices.push(index,index+1,index+row+2);
        }
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geo.setIndex(indices);geo.computeVertexNormals();
    return geo;
  }
  for(const [x,y] of [[0,.31],[-.32,-.20],[.32,-.20]]){
    const star=new THREE.Mesh(starOnSphere(x,y),paint);
    star.name='球面紅色五角星';star.receiveShadow=true;
    ball.add(star);
  }
  return ball;
}
