// All coordinates below are in metres relative to the centre of the tabletop.
export function buildFamilyTable(T, scene, groundHeight) {
  const table = new T.Group();
  const centreX = -.75, centreZ = 4.65;
  const surfaceY = groundHeight(centreX, centreZ) + .79;
  table.position.set(centreX, surfaceY, centreZ);
  table.name = '兩份成人餐與三份兒童餐的海邊餐桌';
  scene.add(table);
  table.userData.rigidFurniture={mass:32,boxes:[{center:[0,-.035,0],size:[2.38,.07,1.10]}]};
  const ground = (x,z) => groundHeight(centreX+x, centreZ+z)-surfaceY;
  const vector = (x,y,z) => new T.Vector3(x,y,z);

  const textures = new T.TextureLoader();
  function scan(name,isColor) {
    const texture=textures.load(new URL('./light-assets/mobile/'+name+'.webp',import.meta.url).href);
    texture.wrapS=texture.wrapT=T.RepeatWrapping;
    texture.anisotropy=4;
    if(isColor) texture.colorSpace=T.SRGBColorSpace;
    return texture;
  }
  const wood = new T.MeshStandardMaterial({map:scan('木作紋理',true),roughness:.78,vertexColors:true});
  const fabric = new T.MeshStandardMaterial({map:scan('亞麻',true),normalMap:scan('亞麻法線',false),
    normalScale:new T.Vector2(.45,.45),roughness:.99,side:T.DoubleSide,vertexColors:true});
  const glaze = new T.MeshStandardMaterial({roughness:.31,vertexColors:true,side:T.DoubleSide});
  const food = new T.MeshStandardMaterial({roughness:.53,vertexColors:true,side:T.DoubleSide});
  const metal = new T.MeshStandardMaterial({roughness:.31,metalness:.80,vertexColors:true});
  wood.name='柚木桌椅';fabric.name='織紋桌旗和餐巾';glaze.name='彩釉餐具';food.name='餐桌上的食物';metal.name='不鏽鋼餐具';

  // Keep a separate material batch for each rigid piece of furniture.
  let owner=table;
  const furnitureBatches=new Map();
  const color=new T.Color(), normalMatrix=new T.Matrix3(), transform=new T.Object3D();
  const point=new T.Vector3(), normal=new T.Vector3();
  function add(geometry,material,tint,x,y,z,sx=1,sy=1,sz=1,rx=0,ry=0,rz=0) {
    if(!furnitureBatches.has(owner))furnitureBatches.set(owner,new Map());
    const batches=furnitureBatches.get(owner);
    if(!batches.has(material)) batches.set(material,{positions:[],normals:[],uvs:[],colors:[],indices:[]});
    const batch=batches.get(material), attrs=geometry.attributes;
    const offset=batch.positions.length/3;
    transform.position.set(x,y,z);transform.scale.set(sx,sy,sz);transform.rotation.set(rx,ry,rz,'YXZ');
    transform.updateMatrix();normalMatrix.getNormalMatrix(transform.matrix);color.set(tint);
    for(let i=0;i<attrs.position.count;i++){
      point.fromBufferAttribute(attrs.position,i).applyMatrix4(transform.matrix);
      normal.fromBufferAttribute(attrs.normal,i).applyMatrix3(normalMatrix).normalize();
      batch.positions.push(point.x,point.y,point.z);batch.normals.push(normal.x,normal.y,normal.z);
      if(material===wood){
        const u=Math.abs(normal.y)>.6?point.z:point.y;
        batch.uvs.push(u*2.8+.32*point.x,point.x*1.16+point.y*1.3+.3*point.z);
      }else batch.uvs.push(attrs.uv.getX(i),attrs.uv.getY(i));
      batch.colors.push(color.r,color.g,color.b);
    }
    const index=geometry.index;
    for(let i=0;i<(index?index.count:attrs.position.count);i++) batch.indices.push(offset+(index?index.getX(i):i));
  }

  const cube=new T.BoxGeometry(1,1,1), sphere=new T.SphereGeometry(1,18,12);
  const bead=new T.SphereGeometry(1,9,6), ring=new T.TorusGeometry(1,.055,6,36);
  const dowel=new T.CylinderGeometry(1,1,1,10), disk=new T.CylinderGeometry(1,1,1,30);
  const upwards=vector(0,1,0);
  function rod(material,tint,a,b,radius) {
    const axis=b.clone().sub(a);
    const euler=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(upwards,axis.clone().normalize()),'YXZ');
    add(dowel,material,tint,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,radius,axis.length(),radius,euler.x,euler.y,euler.z);
  }
  const lathe=profile=>new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),42);
  const plate=lathe([[.07,0],[.63,0],[.72,.010],[.97,.072],[1,.083],[.994,.100],[.95,.106],[.68,.045],[.50,.032],[.001,.032]]);
  const cup=lathe([[.001,0],[.73,0],[.82,.08],[1,1.87],[.99,1.92],[.91,1.92],[.88,1.84],[.66,.15],[.001,.15]]);
  const bowl=lathe([[.001,0],[.42,0],[.64,.12],[.84,.34],[1,.64],[.99,.70],[.91,.70],[.87,.61],[.58,.17],[.001,.075]]);
  const boardTints=[0xaf8159,0xba9064,0xaf855d,0xb38962,0xba946b,0xaa805c];
  for(let n=0;n<6;n++)add(cube,wood,boardTints[n],0,-.035,(n-2.5)*.183,2.38,.07,.177);
  for(const z of [-.41,.41])add(cube,wood,0x96734d,0,-.12,z,2.10,.13,.07);
  for(const x of [-.99,.99]){
    add(cube,wood,0x9b7855,x,-.12,0,.075,.13,.85);
    for(const z of [-.42,.42]){
      const contact=ground(x,z);
      const foot=contact-.035;
      table.userData.rigidFurniture.boxes.push({center:[x,(contact-.064)/2,z],size:[.084,-.064-contact,.084]});
      add(cube,wood,0x9b7652,x,(foot-.064)/2,z,.084,-.064-foot,.084);
    }
  }
  // A woven runner drapes beyond the ends of the boards.
  const runnerLength=1.193;
  function clothHeight(x,z){
    return .009+.0024*Math.sin(x*13+z*8)+.0016*Math.cos(x*22-z*25)
      - Math.max(0,Math.abs(x)-runnerLength)*2.4;
  }
  function runnerStrip(z1,z2,tint,upper=0) {
    const positions=[],uvs=[],indices=[];
    const stations=[-1.274,-1.255,-1.225,-1.204,-1.193,...Array.from({length:24},(_,i)=>-1.15+i*.10),1.193,1.204,1.225,1.255,1.274];
    stations.forEach((x,i)=>{
      for(const z of [z1,z2]){positions.push(x,clothHeight(x,z)+upper,z);uvs.push(x*2.4,z*2.4);}
      const k=i*2;if(i)indices.push(k-2,k-1,k,k,k-1,k+1);
    });
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('uv',new T.Float32BufferAttribute(uvs,2));g.setIndex(indices);g.computeVertexNormals();
    add(g,fabric,tint,0,0,0);
  }
  runnerStrip(-.195,.195,0xe2d9b6);
  for(const sign of [-1,1]){
    runnerStrip(sign*.155-.011,sign*.155+.011,0x476c64,.001);
    runnerStrip(sign*.177-.0035,sign*.177+.0035,0x687c69,.001);
  }

  function chair(x,side,small,tint,pulledOut){
    const z=side*((small?.82:.87)+pulledOut),size=small?.41:.50;
    const seat=-.33+(small?.035:0),back=z+side*size*.43;
    owner=new T.Group();
    owner.name=small?'海邊兒童餐椅':'海邊成人餐椅';
    owner.position.set(centreX+x,surfaceY+seat,centreZ+z);
    scene.add(owner);
    const backHeight=small?.35:.47;
    const boxes=[{center:[0,0,0],size:[size,.046,size]},
      {center:[0,backHeight/2,back-z+side*.035],size:[size,backHeight,.05]}];
    owner.userData.rigidFurniture={mass:small?3.2:5,boxes};
    for(let n=0;n<4;n++)add(cube,wood,0xa67e53,x,seat,z+(n-1.5)*size*.238,size,.046,size*.22);
    for(const sx of [-1,1]){
      const postX=x+sx*size*.39;
      for(const sz of [-1,1]){
        const legZ=z+sz*size*.35,footX=postX+sx*.024,footZ=legZ+sz*.032;
        const footHeight=ground(footX,footZ)-seat;
        const thickness=small?.036:.046;
        boxes.push({center:[footX-x,footHeight/2,footZ-z],size:[thickness,-footHeight,thickness]});
        rod(wood,0x9a7654,vector(footX,ground(footX,footZ)-.02,footZ),vector(postX,seat,legZ),small?.018:.023);
      }
      rod(wood,0x97724f,vector(postX,seat,back),vector(postX,seat+(small?.35:.47),back+side*.073),.019);
    }
    for(let bar=0;bar<(small?2:3);bar++)add(cube,wood,small?tint:0xa17a50,x,seat+.19+bar*.09,back+side*(.038+.014*bar),size,.071,.033,side*.11);
    owner=table;
  }
  function citrus(x,y,z,radius,rind,pulp){
    add(disk,food,rind,x,y,z,radius,.009,radius);
    add(disk,food,0xffecc0,x,y+.005,z,radius*.92,.003,radius*.92);
    add(disk,food,pulp,x,y+.007,z,radius*.80,.002,radius*.80);
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3;
      add(cube,food,0xffebbf,x+Math.sin(a)*radius*.39,y+.0084,z+Math.cos(a)*radius*.39,.0018,.0008,radius*.78,0,a);
    }
  }
  function cutlery(x,z,side,small){
    const y=.015,scale=small?.83:1;
    add(cube,metal,0xc0c3bc,x,y,z,.011,.006,.116*scale);
    add(bead,metal,0xcfd1c8,x,y+.002,z-side*.069*scale,.020,.007,.031*scale);
    add(cube,metal,0xc4c4ba,x-.028,y,z+.003,.009,.005,.13*scale);
    for(let i=0;i<3;i++)add(cube,metal,0xc4c4ba,x-.028+(i-1)*.0045,y,z-side*.078*scale,.0023,.004,.039*scale);
  }
  const settings=[
    {x:-.60,side:-1,tint:0x42666e,small:false},
    {x:.59,side:-1,tint:0x42666e,small:false},
    {x:-.80,side:1,tint:0xcd694e,small:true},
    {x:0,side:1,tint:0xdfac44,small:true},
    {x:.80,side:1,tint:0x529a9b,small:true}
  ];
  for(const [seatIndex,{x,side,tint,small}] of settings.entries()){
    chair(x,side,small,tint,seatIndex===2?.17:0);
    const z=side*.357,r=small?.124:.155;
    add(plate,glaze,small?tint:0xeae5d8,x,.002,z,r,r,r);
    add(disk,glaze,0xf5eedb,x,.008,z,r*.68,.003,r*.68);
    add(ring,glaze,small?0xf0dca5:0x486a72,x,.002+r*.095,z,r*.922,r*.922,.010,Math.PI/2);
    const forkX=x-side*r*1.33;
    add(cube,fabric,small?0xd3c5a4:0x688e87,forkX,.006,z,.091,.011,.168,0,side*.065);
    cutlery(forkX+.011,z,side,small);
    const cupX=x+side*r*.97,cupZ=z-side*.140;
    const cupRadius=small?.037:.044;
    add(cup,glaze,small?tint:0xe4ece2,cupX,.015,cupZ,cupRadius,cupRadius,cupRadius);
    const drinkHeight=[1.50,1.22,1.61,.88,1.31][seatIndex];
    const drinkRadius=cupRadius*(.70+.105*drinkHeight);
    add(disk,food,small?0xda8f34:0x915b36,cupX,.015+drinkHeight*cupRadius,cupZ,drinkRadius,.002,drinkRadius);
    const foodY=.021;
    add(sphere,food,0xf0e0b4,x-r*.27,foodY,z,r*.36,.016,r*.29);
    for(let j=0;j<7;j++){
      const a=j*2.399;
      add(bead,food,0xf6e8c7,x-r*.27+Math.sin(a)*.025,foodY+.010,z+Math.cos(a)*.021,.008,.005,.004,0,a);
    }
    add(sphere,food,0xc78243,x+r*.22,foodY+.002,z+.008,r*.38,.016,r*.20,0,.22*side);
    for(let j=-1;j<=1;j++)add(cube,food,0x824c2d,x+r*.22+j*.020,foodY+.016,z+.007,.002,.001,.029,0,-.32);
    for(let j=0;j<3;j++)add(bead,food,j%2?0xb32f1e:0x718943,x-.023+j*.025,foodY+.002,z-r*.33,.015,.010,.012,0,j);
    if(seatIndex%2===0)citrus(x-.027,foodY,z+.041,.022,0x729041,0xc2c86c);
  }

  // The shared platter has a whole grilled fish on a banana leaf and sliced lime.
  add(plate,glaze,0xe2d6a8,.01,.016,0,.343,.112,.129);
  add(sphere,food,0x5c783f,.01,.037,0,.28,.008,.095,0,-.055);
  add(sphere,food,0xb47d49,.012,.064,0,.184,.037,.068,0,.06);
  add(sphere,food,0x9c794c,-.159,.063,.008,.063,.037,.057,0,.06);
  add(bead,food,0x2f2b22,-.178,.089,.034,.009,.007,.009);
  for(const side of [-1,1]){
    add(sphere,food,0xb7844e,.209,.063,side*.023,.062,.009,.024,0,-side*.48);
    add(sphere,food,0xa6793e,-.019,.053,side*.063,.049,.006,.020,0,side*.35);
  }
  for(let j=-3;j<4;j++)add(cube,food,0x714628,.010+.036*j,.100-.016*(j/3)**2,-.004,.005,.002,.060,0,-.54);
  citrus(-.20,.048,-.053,.037,0x678c39,0xc5c95b);
  citrus(.135,.047,.065,.031,0x738f3d,0xc5c95b);
  for(let n=0;n<6;n++){
    const a=n*2.4;
    add(bead,food,0x56834a,.09+.030*Math.cos(a),.066,-.063+.017*Math.sin(a),.017,.008,.009,0,a);
  }
  // Bread and mangoes on one end, a glazed juice jug on the other.
  add(bowl,glaze,0x967450,-.814,.015,0,.142,.113,.110);
  for(let i=0;i<3;i++){
    add(sphere,food,i===2?0xdb9b37:0xc69058,-.872+i*.054,.083,.018*(i%2),.055,.037,.044,0,i*.38);
    if(i<2)add(cube,food,0xe8c18a,-.872+i*.054,.118,.018*(i%2),.039,.001,.005,0,.42);
  }
  const jug=lathe([[.001,0],[.60,0],[.88,.22],[1,.84],[.84,1.35],[.59,1.61],[.65,1.92],[.57,1.92],[.53,1.67],[.001,1.66]]);
  add(jug,glaze,0x83a7a1,.88,.014,-.015,.092,.117,.092);
  add(ring,glaze,0x82a49c,.955,.137,-.015,.058,.071,.070);
  add(bead,glaze,0x89aaa2,.827,.227,-.015,.028,.015,.034,0,0,-.24);

  for(const [group,batches] of furnitureBatches)for(const [material,batch] of batches){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(batch.positions,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(batch.normals,3));
    g.setAttribute('uv',new T.Float32BufferAttribute(batch.uvs,2));
    g.setAttribute('color',new T.Float32BufferAttribute(batch.colors,3));
    g.setIndex(batch.indices);
    if(group!==table)g.translate(table.position.x-group.position.x,table.position.y-group.position.y,table.position.z-group.position.z);
    g.computeBoundingSphere();
    const mesh=new T.Mesh(g,material);mesh.name=material.name;
    mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
  }
  return table;
}
