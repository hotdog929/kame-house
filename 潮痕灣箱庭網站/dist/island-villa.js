import {breakableInstances, breakableSurface} from './breakable-structure.js';
import {paintedSurface} from './painted-surface.js';

// All dimensions are metres. The open south doorway frames the writing desk.
export function buildIslandVilla(THREE, scene, groundHeight) {
  const villa = new THREE.Group();
  villa.name = '龜仙屋、棧橋與上岸石徑';
  scene.add(villa);
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  const solid = paintedSurface(THREE, 'wall', {color:0xffffff});
  const timber = paintedSurface(THREE, 'wood', {color:0xffffff});
  const glass = new THREE.MeshStandardMaterial({
    color: 0xf7d5ad, transparent: true, opacity: 0.13,
    roughness: 0.3, depthWrite: false, side: THREE.DoubleSide
  });
  const luminous = new THREE.MeshStandardMaterial({
    emissive: 0xffbe69, emissiveIntensity: 0.76, roughness: 0.8
  });
  const white = 0xffffff;
  const post = 0x785b43;
  const frame = 0x8a674b;
  const floorWood = [0xd29462, 0xd99b64, 0xc88a5b, 0xda9f70, 0xd29760];
  const shapes = {
    box: new THREE.BoxGeometry(1, 1, 1),
    round: new THREE.CylinderGeometry(1, 1, 1, 12),
    stone: new THREE.CylinderGeometry(1, 1.07, 1, 7),
    ropeLoop: new THREE.TorusGeometry(0.13, 0.018, 5, 12)
  };
  let partOwner=villa;
  const memberBatches=new Map();
  const furnitureAttachments=[];
  function furniture(name,x,y,z,yaw,mass,boxes){
    const item=new THREE.Group();
    item.name=name;item.position.set(x,y,z);item.rotation.y=yaw;
    item.userData.rigidFurniture={mass,boxes};
    villa.add(item);
    return item;
  }
  const transform = new THREE.Object3D();
  const up = v(0, 1, 0);
  const tint = new THREE.Color();
  let seed = 619;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function instance(shape, material, color) {
    if(!memberBatches.has(partOwner))memberBatches.set(partOwner,new Map());
    const batches=memberBatches.get(partOwner);
    if (!batches.has(shape)) batches.set(shape, new Map());
    const materialBatches = batches.get(shape);
    if (!materialBatches.has(material)) materialBatches.set(material, []);
    transform.updateMatrix();
    materialBatches.get(material).push([transform.matrix.clone(), color]);
  }
  function piece(shape, material, color, x, y, z, w, h, depth, yaw = 0, pitch = 0, roll = 0) {
    transform.position.set(x, y, z);
    transform.scale.set(w, h, depth);
    transform.rotation.set(pitch, yaw, roll, 'YXZ');
    instance(shape, material, color);
  }
  function box(color, x, y, z, w, h, depth, yaw = 0, pitch = 0, roll = 0, material = solid) {
    // Large slabs, roofing and beams break into metre-scale pieces. The
    // subdivision follows each member's local axes, including pitched roofs.
    const nx=Math.max(1,Math.ceil(w/1.15)), ny=Math.max(1,Math.ceil(h/1.15)), nz=Math.max(1,Math.ceil(depth/1.15));
    if (nx*ny*nz === 1) {
      piece(shapes.box, material, color, x,y,z,w,h,depth,yaw,pitch,roll);
      return;
    }
    const rotation = new THREE.Euler(pitch,yaw,roll,'YXZ');
    const offset = new THREE.Vector3();
    for (let ix=0;ix<nx;ix++) for (let iy=0;iy<ny;iy++) for (let iz=0;iz<nz;iz++) {
      offset.set(((ix+.5)/nx-.5)*w,((iy+.5)/ny-.5)*h,((iz+.5)/nz-.5)*depth).applyEuler(rotation);
      piece(shapes.box,material,color,x+offset.x,y+offset.y,z+offset.z,w/nx,h/ny,depth/nz,yaw,pitch,roll);
    }
  }
  function wood(color, x, y, z, w, h, depth, yaw = 0, finish = timber) {
    box(color, x, y, z, w, h, depth, yaw, 0, 0, finish);
  }
  function round(color, x, y, z, radius, h, material = solid) {
    piece(shapes.round, material, color, x, y, z, radius, h, radius);
  }
  function strut(start, end, width, color, shape = shapes.round) {
    const axis = end.clone().sub(start);
    transform.position.copy(start).addScaledVector(axis, 0.5);
    transform.scale.set(width, axis.length(), width);
    transform.quaternion.setFromUnitVectors(up, axis.normalize());
    instance(shape, solid, color);
  }
  function mesh(geometry, material, name) {
    const result = new THREE.Mesh(geometry, material);
    result.castShadow = true;
    result.receiveShadow = true;
    result.name = name;
    villa.add(result);
    if(partOwner.userData.rigidFurniture)furnitureAttachments.push([partOwner,result]);
    return result;
  }
  function illustration(width, height, paint) {
    const canvas = document.createElement('canvas');
    const density=width>=256?2:1;
    canvas.width = width*density;
    canvas.height = height*density;
    const context=canvas.getContext('2d');
    context.scale(density,density);
    paint(context, width, height);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 4;
    return texture;
  }
  const scans = new THREE.TextureLoader();
  function loadScan(filename, color = false) {
    const compact = matchMedia('(max-width: 759px), (pointer: coarse)').matches && !filename.includes('粗糙度');
    const url = new URL((compact ? './light-assets/mobile/' : './light-assets/') + filename, import.meta.url);
    const texture = scans.load(url.href);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 6;
    if (color) texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }
  function scanSet(name){
    return {map:loadScan(name+'.webp',true),normalMap:loadScan(name+'法線.webp'),roughnessMap:loadScan(name+'粗糙度.webp')};
  }
  const dockFinish = timber;
  const plasterFinish = paintedSurface(THREE, 'wall', {color:0xffffff});
  const roofFinish = paintedSurface(THREE, 'roof', {color:0xffffff});
  const linen = new THREE.MeshStandardMaterial({...scanSet('亞麻'), roughness:.98,
    normalScale:new THREE.Vector2(.24,.24), side:THREE.DoubleSide});
  const hardware = new THREE.MeshStandardMaterial({metalness:.54,roughness:.55});

  // Timber foundation, deck boards and the uncovered edge of the south veranda.
  const floorSupports=new THREE.Group();
  floorSupports.name='別墅地板與承重基礎';
  villa.add(floorSupports);
  partOwner=floorSupports;
  for (const x of [2.15, 6, 9.85]) {
    for (const z of [-6.85, -1.2, 1.75]) {
      const bottom = groundHeight(x, z) - 0.28;
      const height = Math.max(0.3, 1.99 - bottom);
      round(0x8b8173, x, 1.99 - height / 2, z, 0.22, height);
    }
  }
  wood(post, 6, 1.96, -2.5, 8.12, 0.18, 9.05);
  for (let i = 0; i < 44; i++) {
    wood(floorWood[i % floorWood.length], 6, 2.065, -6.9 + i * 0.203, 8.04, 0.07, 0.195);
  }
  partOwner=villa;
  const plaster = 0xf3e9d6;
  function plasterWall(color,x,y,z,w,h,d) {box(color,x,y,z,w,h,d,0,0,0,plasterFinish);}
  plasterWall(plaster, 6, 3.34, -6.93, 7.85, 2.47, 0.15);
  plasterWall(plaster, 2.07, 3.32, -4.8, 0.14, 2.43, 4.25);
  plasterWall(plaster, 9.93, 2.53, -4, 0.14, 0.85, 5.82);
  plasterWall(plaster, 9.93, 4.39, -4, 0.14, 0.41, 5.82);
  plasterWall(0xd7be98, 6.58, 3.3, -5.25, 0.12, 2.37, 3.15);
  for (const x of [2.1, 6.58, 9.9]) {
    wood(post, x, 3.35, -6.87, 0.16, 2.52, 0.17);
  }
  for (const z of [-6.9, -4, -1.06]) {
    wood(frame, 9.91, 3.35, z, 0.16, 2.51, 0.15);
  }
  box(white, 9.91, 3.55, -4, 0.025, 1.26, 5.7, 0, 0, 0, glass);
  wood(frame, 9.91, 2.98, -4, 0.17, 0.1, 5.78);
  wood(frame, 9.91, 4.16, -4, 0.17, 0.09, 5.78);
  // Two closed bays flank the opening. Back and side light stays visible through the glass.
  for (const x of [3.05, 8.44]) {
    const width = x < 4 ? 1.82 : 2.68;
    box(white, x, 3.18, -1.03, width, 2.08, 0.025, 0, 0, 0, glass);
    for (const y of [2.17, 4.21]) wood(frame, x, y, -1.02, width, 0.075, 0.093);
    for (const edge of [-1, 1]) wood(frame, x + edge * width / 2, 3.19, -1.02, 0.085, 2.15, 0.09);
  }
  for (const x of [2.1, 4.0, 7.06, 9.9]) wood(post, x, 3.34, -1.08, 0.14, 2.5, 0.17);
  // Pairs of pencil marks record two visits to the measuring post for each child.
  const heightNotes=illustration(160,800,(ctx,width,height)=>{
    const lower=.78,upper=1.50;
    ctx.lineCap='round';ctx.textAlign='left';ctx.font='italic 20px "Georgia",serif';
    for(const [oldHeight,newHeight,ink] of [[.94,.98,'#d9a891'],[1.12,1.17,'#e4cd91'],[1.35,1.41,'#a6cbc0']]){
      for(const [level,current] of [[oldHeight,false],[newHeight,true]]){
        const y=height*(upper-level)/(upper-lower);
        ctx.strokeStyle=ctx.fillStyle=ink;ctx.lineWidth=current?3:2;ctx.globalAlpha=current?.95:.60;
        ctx.beginPath();ctx.moveTo(9,y);ctx.lineTo(current?86:58,y-3);ctx.stroke();
        if(current)ctx.fillText(String(Math.round(level*100)),91,y+5);
      }
    }
  });
  const measuringPost=mesh(new THREE.PlaneGeometry(.135,.72),new THREE.MeshStandardMaterial({
    map:heightNotes,transparent:true,depthWrite:false,roughness:1
  }),'三個孩子的身高筆記');
  measuringPost.position.set(4.0,2.10+1.14,-.992);
  measuringPost.castShadow=false;
  wood(frame, 6, 4.4, -1.08, 8.03, 0.31, 0.19);
  wood(post, 6, 4.54, -4, 7.82, 0.12, 6.00);
  // A joined soffit and narrow skirting throw contact shadows at the wall edges.
  for(let board=0;board<29;board++){
    const z=-6.91+board*.204;
    wood(board%4===0?0xa38567:0xac9173,6,4.457,z,7.88,.045,.201);
  }
  for(const z of [-5.97,-4.01,-2.02])wood(0x88684f,6,4.405,z,7.88,.1,.14);
  wood(0x886e54,6,2.165,-6.82,7.75,.12,.051);
  wood(0x886e54,2.172,2.165,-4.79,.051,.12,4.25);
  // Gathered curtain fabric is anchored under the rail. Pleats flare near
  // the hem and expose different angles to sidelight from the open doorway.
  for (const [startX, breadth] of [[2.18,.44],[6.59,.37],[9.33,.42]]) {
    const g=new THREE.PlaneGeometry(1,1,36,17);
    const pos=g.attributes.position, uv=g.attributes.uv;
    for(let i=0;i<pos.count;i++){
      const u=uv.getX(i),vCoord=uv.getY(i);
      const wave=u*9*Math.PI+.35*Math.sin(vCoord*3.1+u);
      const fullness=1.0-vCoord;
      const x=startX+(u-.5)*breadth*(1.+fullness*.25)+breadth*.5+.014*Math.sin(vCoord*9.);
      const y=2.118+2.17*vCoord+.014*(1-vCoord)*Math.sin(wave);
      const z=-1.22+.067*Math.cos(wave)*(1+.34*fullness)+.025*Math.cos(2*wave+.6)*fullness;
      pos.setXYZ(i,x,y,z);uv.setXY(i,u*.55,vCoord*2.7);
    }
    g.computeVertexNormals();
    const fabric=linen.clone();fabric.color.set(0xece1c9);
    mesh(g,fabric,'落地門亞麻簾');
  }

  const cream = 0xffedc6;
  const shutterBlue = 0x259fae;
  const shutterDark = 0x21516e;
  const siding = [0xfc95b0, 0xfa9bb6, 0xf78eab, 0xf893ae, 0xffa2b9];
  const eaveHeight = 5.38;
  const ridgeHeight = 8.92;
  const wallLeft = 1.975;
  const wallRight = 10.055;
  const frontZ = -.87;
  const backZ = -7.04;
  const risePerMetre = (ridgeHeight-eaveHeight)/4.55;
  const boardHeight = .275;

  // Adjacent paint tones mark the laps. Coplanar edges stay continuous as
  // each board narrows to less than a pixel in the island view.
  const boardCorners = [], boardTints = [], boardUv = [], boardIndices = [];
  function boardSection(points, color) {
    const first = boardCorners.length/3;
    const pigment = new THREE.Color(color);
    for (const point of points) {
      boardCorners.push(...point);
      boardTints.push(pigment.r, pigment.g, pigment.b);
      boardUv.push((point[0]+point[2])*.41, point[1]*.38);
    }
    boardIndices.push(first,first+1,first+2,first,first+2,first+3);
  }
  function sidingFace(points, color) {
    const [a,b,c,d]=points.map(point=>new THREE.Vector3(...point));
    const pieces=Math.max(1,Math.ceil(Math.max(a.distanceTo(b),c.distanceTo(d))/.53));
    const at=(start,end,t)=>start.clone().lerp(end,t).toArray();
    for (let i=0;i<pieces;i++) boardSection([
      at(a,b,i/pieces),at(a,b,(i+1)/pieces),at(d,c,(i+1)/pieces),at(d,c,i/pieces)
    ],color);
  }
  function frontBoards(left, right, low, high, depth, gable = false) {
    for (let y = low, row=0; y < high-.0001; y+=boardHeight,row++) {
      const top = Math.min(y+boardHeight,high);
      const halfWidth = h=>Math.max(.004,Math.min((right-left)/2,(ridgeHeight-h)/risePerMetre));
      const x1 = gable ? 6-halfWidth(y) : left, x2 = gable ? 6+halfWidth(y) : right;
      const x3 = gable ? 6+halfWidth(top) : right, x4 = gable ? 6-halfWidth(top) : left;
      sidingFace([[x1,y,depth],[x2,y,depth],[x3,top,depth],[x4,top,depth]],siding[row%siding.length]);
    }
  }
  frontBoards(wallLeft,4.08,2.10,4.38,frontZ);
  frontBoards(7.04,wallRight,2.10,4.38,frontZ);
  frontBoards(wallLeft,wallRight,4.38,ridgeHeight-.02,frontZ,true);
  frontBoards(wallLeft,wallRight,2.10,ridgeHeight-.02,backZ,true);
  function sideBoards(x, low, high, startZ, endZ) {
    for(let y=low,row=0;y<high-.001;y+=boardHeight,row++) {
      const top=Math.min(y+boardHeight,high);
      sidingFace([[x,y,endZ],[x,y,startZ],[x,top,startZ],[x,top,endZ]],siding[(row+2)%siding.length]);
    }
  }
  for(const x of [wallLeft,wallRight]) {
    sideBoards(x,2.10,2.98,backZ,frontZ);
    sideBoards(x,4.16,5.81,backZ,frontZ);
    for(const [start,end] of [[backZ,-5.18],[-3.0,frontZ]]) sideBoards(x,2.98,4.16,start,end);
  }
  const weatherboards = new THREE.BufferGeometry();
  weatherboards.setAttribute('position',new THREE.Float32BufferAttribute(boardCorners,3));
  weatherboards.setAttribute('color',new THREE.Float32BufferAttribute(boardTints,3));
  weatherboards.setAttribute('uv',new THREE.Float32BufferAttribute(boardUv,2));
  weatherboards.setIndex(boardIndices);
  weatherboards.computeVertexNormals();
  mesh(weatherboards,paintedSurface(THREE,'wall',{color:0xffffff,vertexColors:true,side:THREE.DoubleSide}),'粉紅色搭接牆板');
  for(const x of [wallLeft,wallRight]) for(const z of [frontZ,backZ])
    wood(cream,x,3.95,z,.15,3.70,.15);
  wood(cream,5.55,4.34,frontZ+.07,3.10,.15,.15);
  for(const x of [4.08,7.04]) wood(cream,x,3.21,frontZ+.045,.14,2.23,.15);

  const windowGlass = new THREE.MeshStandardMaterial({color:0x4297a7,
    emissive:0xffb768,emissiveIntensity:0,roughness:.80});
  function shutteredWindow(cx,cy,cz,width,height,yaw=0) {
    const unit = (color,x,y,z,w,h,d,material=solid,roll=0) =>
      box(color,cx+Math.cos(yaw)*x+Math.sin(yaw)*z,cy+y,cz-Math.sin(yaw)*x+Math.cos(yaw)*z,
        w,h,d,yaw,0,roll,material);
    unit(shutterDark,0,0,.04,width+.17,height+.18,.11);
    unit(0xffffff,0,0,.105,width,height,.07,windowGlass);
    unit(0x9bd3d8,-width*.25,height*.29,.15,width*.27,.033,.012,solid,.33);
    unit(0x76bdc9,-width*.33,height*.19,.15,width*.13,.019,.012,solid,.33);
    for(const x of [-1,1]) {
      unit(cream,x*(width/2+.018),0,.16,.065,height+.12,.065);
      const panelWidth = width*.38, center=x*(width/2+.10+panelWidth/2);
      unit(shutterDark,center,0,.075,panelWidth+.045,height+.08,.115);
      unit(shutterBlue,center,0,.15,panelWidth-.035,height-.025,.055);
      for(let row=0;row<5;row++) {
        const level=-height*.37+row*height*.18;
        unit(0x227f98,center,level,.195,panelWidth-.085,.075,.053);
        unit(0x6ac8c4,center,level+.027,.218,panelWidth-.085,.021,.023);
      }
    }
    unit(cream,0,-height/2-.07,.17,width+.29,.115,.25);
    unit(cream,0,height/2+.03,.17,width+.15,.085,.115);
    unit(cream,0,0,.18,width,.040,.035);
    unit(cream,0,0,.18,.040,height,.035);
  }
  shutteredWindow(7.15,6.35,frontZ,1.22,1.05);
  shutteredWindow(3.05,3.26,frontZ,1.04,1.0);
  shutteredWindow(8.50,3.26,frontZ,1.36,1.0);
  // East and west windows use the same construction around real openings.
  for (const side of [-1,1])
    shutteredWindow(side===1?wallRight:wallLeft,3.56,-4.09,1.86,1.10,side*Math.PI/2);

  // The lettering is built from drawn strokes. The wall's paint and seams
  // remain visible between letters, even when the camera approaches the porch.
  const letters = {
    K:[[[0,0],[0,1]],[[.98,0],[.05,.49],[1,1]]],
    A:[[[0,1],[.45,.02],[.59,0],[1,1]],[[.19,.65],[.81,.65]]],
    M:[[[0,1],[0,0],[.5,.59],[1,0],[1,1]]],
    E:[[[1,0],[0,0],[0,1],[1,1]],[[.02,.48],[.77,.48]]],
    H:[[[0,0],[0,1]],[[1,0],[1,1]],[[0,.48],[1,.48]]],
    O:[[[.19,0],[.79,.01],[1,.21],[.98,.78],[.82,.99],[.21,1],[.01,.81],[0,.2],[.19,0]]],
    U:[[[0,0],[0,.77],[.18,.99],[.73,1],[1,.78],[1,0]]],
    S:[[[.97,.10],[.81,.02],[.23,0],[.02,.17],[.02,.35],[.2,.48],[.77,.53],[.96,.70],[.93,.89],[.74,1],[.15,.97],[0,.85]]]
  };
  const signTexture=illustration(704,400,ctx=>{
    ctx.lineCap='square';ctx.lineJoin='round';
    function word(word,x,y,letterWidth,height,step) {
      [...word].forEach((letter,i)=>{
        const draw=(color,weight,ox,oy)=>{
          ctx.strokeStyle=color;ctx.lineWidth=weight;
          for(const shape of letters[letter]) {
            ctx.beginPath();
            shape.forEach(([u,v],j)=>{
              const px=x+i*step+u*letterWidth+(1-v)*12+ox, py=y+v*height+oy;
              if(j===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
            });
            ctx.stroke();
          }
        };
        draw('#fff0d1',29,2,3);
        draw('#d33342',24,0,0);
      });
    }
    ctx.translate(15,23);ctx.rotate(-.055);
    word('KAME',56,20,80,122,112);
    word('HOUSE',31,183,75,122,101);
  });
  const sign=mesh(new THREE.PlaneGeometry(3.91,2.25,12,7),
    new THREE.MeshLambertMaterial({map:signTexture,transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1}), '牆上手繪的 KAME HOUSE 字樣');
  sign.position.set(4.79,5.71,frontZ+.05);
  sign.castShadow=false;

  const eaveReach = 4.55;
  const pitch = Math.atan(risePerMetre);
  const slopeLength = Math.hypot(eaveReach,ridgeHeight-eaveHeight);
  const roofFront = -.38, roofBack = -7.65, roofMidZ=(roofFront+roofBack)/2;
  for (const side of [-1,1]) {
    const roll=-side*pitch;
    const onRoof=(along,above)=>[6+side*along*Math.cos(pitch)+side*above*Math.sin(pitch),
      ridgeHeight-along*Math.sin(pitch)+above*Math.cos(pitch)];
    const [centreX,centreY]=onRoof(slopeLength/2,0);
    box(0x903448,centreX,centreY,roofMidZ,slopeLength,.27,roofFront-roofBack,0,0,roll,roofFinish);
    // Large overlapping courses read as enamel panels from the beach. A few
    // short registration strokes suggest hand-laid seams without a fine grid.
    const courseLength=slopeLength/6;
    for(let row=0;row<6;row++) {
      const [px,py]=onRoof((row+.5)*courseLength,.126);
      const reds=[0xe84d3f,0xe95342,0xea4f40,0xe65341,0xe85140,0xed5743];
      box(reds[row],px,py,roofMidZ,courseLength-.026,.060,roofFront-roofBack+.025,0,0,roll,roofFinish);
      for(let col=0;col<3;col++) {
        const offset=1.12+col*2.03+(row%2)*.49;
        const [sx,sy]=onRoof((row+.69)*courseLength,.159);
        box(0xc74043,sx,sy,roofFront-offset,courseLength*.43,.008,.032,0,0,roll,roofFinish);
      }
    }
    for(const z of [roofFront+.01,roofBack-.01]) {
      box(cream,centreX,centreY-.063,z,slopeLength+.09,.178,.105,0,0,roll);
      const [tx,ty]=onRoof(slopeLength/2,.14);
      box(0xff7350,tx,ty,z,slopeLength+.12,.11,.13,0,0,roll,roofFinish);
    }
    const [ex,ey]=onRoof(slopeLength,.10);
    box(0xb33642,ex,ey,roofMidZ,.15,.18,roofFront-roofBack+.10,0,0,roll,roofFinish);
  }
  box(0xf66a4d,6,ridgeHeight+.18,roofMidZ,.25,.17,roofFront-roofBack+.18,0,0,0,roofFinish);
  // Tapered brick chimney intersects the roof on the rear, ocean-facing pitch.
  const chimneyX=7.83, chimneyZ=-5.9;
  box(0xab5153,chimneyX,8.27,chimneyZ,.63,2.16,.67);
  for(let row=0;row<6;row++) {
    const cy=7.46+row*.32;
    box(row%2?0xd96958:0xd47764,chimneyX,cy,chimneyZ,.65,.298,.70);
    box(0xb15450,chimneyX+(row%2?-.13:.16),cy,chimneyZ+.354,.024,.295,.01);
  }
  box(0xe88a72,chimneyX,9.37,chimneyZ,.83,.19,.85);
  box(0x743b47,chimneyX,9.476,chimneyZ,.51,.028,.54);
  // The compact porch shelters the opening, leaving the windows and their
  // shutters visible from the dock. The desk camera stands inside this bay.
  const porchMiddle=5.5, porchWidth=3.62;
  const porchPitch=.16;
  box(0xce4447,porchMiddle,4.42,.50,porchWidth,.14,2.80,0,porchPitch,0,roofFinish);
  box(0xff7662,porchMiddle,4.49,.50,porchWidth+.055,.08,2.82,0,porchPitch,0,roofFinish);
  wood(cream,porchMiddle,4.19,1.85,porchWidth+.07,.15,.14);
  for(const x of [3.84,7.16]) {
    wood(cream,x,3.17,1.77,.14,2.15,.14);
    wood(0x579b9d,x,2.25,1.77,.21,.31,.21);
    strut(v(x,3.86,1.77),v(x+(x<5?.27:-.27),4.13,1.77),.07,cream,shapes.box);
  }
  for (const x of [2.1, 9.9]) {
    wood(cream,x,2.79,.22,.085,.10,2.78);
    for(let i=0;i<6;i++) wood(cream,x,2.43,-.79+i*.44,.056,.62,.056);
  }

  // Desk, woven chair and shaded brass lamp.
  const deskY = 2.84;
  const desk=furniture('附桌燈的南廊書桌',4.94,deskY,-2.53,0,29,[
    {center:[0,-.045,0],size:[1.87,.09,.93]}
  ]);
  partOwner=desk;
  wood(0x966442, 4.94, deskY - 0.045, -2.53, 1.87, 0.09, 0.93);
  wood(frame, 4.94, deskY - 0.15, -2.83, 1.68, 0.16, 0.24);
  for (const x of [4.13, 5.75]) for (const z of [-2.87, -2.19]){
    wood(frame, x, 2.42, z, .085, .67, .085);
    desk.userData.rigidFurniture.boxes.push({center:[x-4.94,2.425-deskY,z+2.53],size:[.085,.65,.085]});
  }
  // Soft, short-range contact darkening under the furniture complements
  // fine direct shadows; the falloff goes to zero before the texture edges.
  const softContact=illustration(128,128,(ctx,w,h)=>{
    const shadow=ctx.createRadialGradient(w*.5,h*.5,0,w*.5,h*.5,w*.49);
    shadow.addColorStop(0,'rgba(45,29,19,.7)');shadow.addColorStop(.48,'rgba(45,29,19,.42)');
    shadow.addColorStop(1,'rgba(45,29,19,0)');ctx.fillStyle=shadow;ctx.fillRect(0,0,w,h);
  });
  const contactMat=new THREE.MeshBasicMaterial({map:softContact,transparent:true,
    depthWrite:false,opacity:.56,polygonOffset:true,polygonOffsetFactor:-.2});
  for(const [x,z,w,d] of [[4.95,-2.58,2.58,1.82],[5.85,-1.58,1.13,1.14],
    [8.25,-4.55,2.71,3.96],[4.69,-6.35,2.98,1.54],[8.13,.51,1.09,1.01]]){
    const contact=new THREE.Mesh(new THREE.PlaneGeometry(w,d),contactMat);
    // A baked shadow belongs on the intact veranda only.
    contact.userData.intactFloorShadow=true;
    contact.rotation.x=-Math.PI/2;contact.position.set(x,2.105,z);villa.add(contact);
  }
  const brass = 0x9c7848;
  round(brass, 4.55, 2.865, -2.73, 0.15, 0.04,hardware);
  round(brass, 4.55, 3.06, -2.73, 0.027, 0.4,hardware);
  const shade = mesh(new THREE.CylinderGeometry(0.108, 0.225, 0.27, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: 0xffe6b6, emissive: 0xffbd72, emissiveIntensity: 0.65,
      map:linen.map, normalMap:linen.normalMap, roughnessMap:linen.roughnessMap, normalScale:new THREE.Vector2(.32,.32),roughness: 0.8, side: THREE.DoubleSide }), '亞麻桌燈');
  shade.position.set(4.55, 3.32, -2.73);
  round(0xffe5ae, 4.55, 3.19, -2.73, 0.205, 0.009, luminous);
  const lamp = new THREE.PointLight(0xffcb82, 3.2, 4.5, 2);
  lamp.position.set(4.55, 3.16, -2.73);
  villa.add(lamp);furnitureAttachments.push([desk,lamp]);
  const bookTexture = illustration(768, 400, (ctx, width, height) => {
    ctx.fillStyle = '#f0e1bd'; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#5c5347'; ctx.font = '600 25px serif';
    ctx.fillText('潮 位 紀 錄', 36, 52);
    ctx.font = 'italic 19px serif'; ctx.fillText('Tide observations', 423, 48);
    ctx.lineWidth = 1.8;
    ctx.strokeStyle = '#b7a98a';
    for (const x of [29, 414]) {
      for (let i = 0; i < 9; i++) {
        ctx.beginPath(); ctx.moveTo(x, 85 + i * 31); ctx.lineTo(x + 315, 85 + i * 31); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(x + 70, 72); ctx.lineTo(x + 70, 350); ctx.stroke();
    }
    ctx.font = 'italic 16px serif'; ctx.fillStyle = '#6b6253';
    ['06:10     0.46 m','09:20     0.81 m','12:40     1.24 m','15:30     0.94 m','17:10     0.62 m'].forEach(
      (label, i) => ctx.fillText(label, 38, 109 + i * 31));
    ctx.beginPath();
    for (let i = 0; i <= 49; i++) {
      const x = 435 + i * 5.9, y = 204 + 48 * Math.sin(i / 8 + 1.3) + 3 * Math.sin(i * 1.4);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#687b79'; ctx.lineWidth = 3.5; ctx.stroke();
    const gutter = ctx.createLinearGradient(width / 2 - 15, 0, width / 2 + 15, 0);
    gutter.addColorStop(0, '#efe1bd00'); gutter.addColorStop(0.49, '#9b826c99'); gutter.addColorStop(1, '#efe1bd00');
    ctx.fillStyle = gutter; ctx.fillRect(width / 2 - 15, 0, 30, height);
  });
  const book = mesh(new THREE.PlaneGeometry(0.70, 0.44), new THREE.MeshStandardMaterial({
    map: bookTexture, roughness: 1, side: THREE.DoubleSide
  }), '翻開的潮位紀錄簿');
  book.position.set(5.08, 2.910, -2.44);
  book.rotation.set(-Math.PI / 2 + 0.17, 0, -0.09);
  box(0x705347, 5.08, 2.885, -2.44, 0.72, 0.026, 0.46, 0.09, 0.17);
  box(0xe7d6b1, 5.08, 2.900, -2.44, 0.705, 0.016, 0.443, 0.09, 0.17);
  strut(v(5.55, 2.852, -2.33), v(5.69, 2.852, -2.56), 0.012, 0xb87b35);
  strut(v(5.69, 2.852, -2.56), v(5.708, 2.852, -2.59), 0.008, 0x4b4339);

  partOwner=villa;
  function chair(cx, cz, angle) {
    const boxes=[{center:[0,0,0],size:[.53,.10,.48]},
      {center:[0,.27,.287],size:[.50,.33,.055]}];
    for(const side of [-.25,.25])for(const foot of [-.23,.21]){
      boxes.push({center:[side,-.225,foot],size:[.063,.45,.063]});
    }
    partOwner=furniture('別墅藤編扶手椅',cx,2.55,cz,angle,7.2,boxes);
    const local = (x, y, z) => v(cx + Math.cos(angle) * x + Math.sin(angle) * z,
      y, cz - Math.sin(angle) * x + Math.cos(angle) * z);
    const slat = (a, b, r, color) => strut(local(...a), local(...b), r, color);
    const cushion = local(0, 2.55, 0);
    bedding('椅上的亞麻坐墊',cushion.x,cushion.y,cushion.z,.53,.115,.48,0xd3c5a7,angle);
    for (const side of [-0.25, 0.25]) {
      slat([side, 2.11, -0.23], [side, 2.55, -0.17], 0.035, frame);
      slat([side, 2.11, 0.21], [side, 2.98, 0.31], 0.034, frame);
      slat([side, 2.76, -0.19], [side, 2.76, 0.27], 0.028, frame);
      slat([side, 2.48, -0.15], [side, 2.74, -0.14], 0.025, frame);
    }
    for (let i = 0; i < 13; i++) {
      const y=2.65+i*.025;
      slat([-.24,y,.27+i*.003],[.24,y,.27+i*.003],.009,i%2?0xb08a62:0xab8259);
    }
    for(let i=0;i<19;i++) {
      const x=-.223+i*.0247;
      slat([x,2.642,.273],[x,2.961,.31],.0058,i%2?0x97724d:0xc19971);
    }
    partOwner=villa;
  }
  chair(5.88, -1.58, -2.07);
  chair(8.13, 0.52, -2.85);

  // Quiet background details establish the two rooms' different uses.
  box(0x82583e, 8.25, 2.32, -4.52, 2.15, 0.42, 3.31);
  function bedding(name,cx,cy,cz,w,h,d,color,angle=0) {
    const g=new THREE.SphereGeometry(1,36,20);
    const pa=g.attributes.position,uv=g.attributes.uv;
    const round=(s,k)=>Math.sign(s)*Math.pow(Math.abs(s),k);
    for(let i=0;i<pa.count;i++){
      const x=round(pa.getX(i),.51),y=round(pa.getY(i),.51),z=round(pa.getZ(i),.51);
      const press=1-.19*Math.exp(-8*(x*x+z*z));
      pa.setXYZ(i,w*x*.5,h*y*.5*press+.008*Math.sin(9*x+4*z)*z*z,d*z*.5);
      uv.setXY(i,uv.getX(i)*w*3.,uv.getY(i)*d*2.);
    }
    g.computeVertexNormals();
    const cloth=linen.clone();cloth.color.set(color);
    const cushion=mesh(g,cloth,name);cushion.position.set(cx,cy,cz);cushion.rotation.y=angle;
  }
  bedding('麻布床單',8.25,2.61,-4.52,2.09,.26,3.24,0xeaddc7);
  for(const [x,angle] of [[7.77,.05],[8.73,-.07]])
    bedding('鼓起的亞麻枕',x,2.82,-5.69,.89,.21,.53,0xf0e8d7,angle);
  const cover=new THREE.PlaneGeometry(1,1,42,28);
  const coverPos=cover.attributes.position,coverUV=cover.attributes.uv;
  for(let i=0;i<coverPos.count;i++){
    const u=coverUV.getX(i),t=coverUV.getY(i),ax=(u-.5)*2.42,z=(t-.5)*1.52;
    const overhang=Math.max(0,Math.abs(ax)-.97);
    const fold=.025*Math.sin(ax*13.+z*3.5)+.014*Math.cos(z*7.-ax*5.);
    const x=8.25+Math.sign(ax)*(Math.min(Math.abs(ax),.97)+overhang*.31);
    coverPos.setXYZ(i,x,2.76+.024*fold+fold*(.4+.6*t)-overhang*.98,-3.63+z);
    coverUV.setXY(i,u*3.2,t*2.1);
  }
  cover.computeVertexNormals();
  const blanket=linen.clone();blanket.color.set(0x97a18b);
  mesh(cover,blanket,'垂落床沿的薄毯');
  wood(0x8a6345, 8.25, 2.75, -6.2, 2.24, 1.22, 0.1);
  wood(0x795236, 4.69, 2.7, -6.43, 2.5, 0.12, 0.61);
  wood(frame, 3.57, 2.4, -6.43, 0.09, 0.59, 0.49);
  wood(frame, 5.82, 2.4, -6.43, 0.09, 0.59, 0.49);
  wood(0x7d5e44, 4.82, 3.66, -6.80, 1.72, 0.88, 0.06);
  const chartTexture = illustration(512, 256, (ctx, width, height) => {
    ctx.fillStyle = '#d9d0a9'; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#9da996'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(330, 0);
    ctx.bezierCurveTo(372, 60, 267, 72, 249, 110); ctx.bezierCurveTo(227, 160, 83, 120, 0, 245);
    ctx.fill();
    ctx.strokeStyle = '#658881';
    for (let j = 0; j < 8; j++) {
      ctx.beginPath(); ctx.moveTo(360 + 11 * j, 0);
      ctx.bezierCurveTo(390 + 13 * j, 68, 274 + 16 * j, 79, 262 + 16 * j, 120);
      ctx.bezierCurveTo(250 + 15 * j, 163, 102 + 18 * j, 131 + 8 * j, 8 + 18 * j, 256); ctx.stroke();
    }
  });
  const chart = mesh(new THREE.PlaneGeometry(1.60, 0.76),
    new THREE.MeshStandardMaterial({ map: chartTexture, roughness: 1 }), '起居間牆上海岸圖');
  chart.position.set(4.82, 3.66, -6.76);
  // Field notebooks, a woven rush mat, and a leafy cutting on the back cabinet.
  const bindingColors = [0x88947c, 0xa28556, 0x684e3b, 0xaba48b, 0x677c74];
  for (let index = 0; index < 9; index++) {
    const height = 0.27 + 0.13 * random();
    box(bindingColors[index % bindingColors.length], 3.77 + 0.072 * index, 2.76 + height / 2,
      -6.39, 0.061, height, 0.22);
    box(0xc5b697, 3.77 + 0.072 * index, 2.85, -6.274, 0.047, 0.014, 0.008);
  }
  wood(frame, 4.68, 2.24, -6.45, 2.28, 0.08, 0.47);
  for (let i = 0; i < 23; i++) {
    const color = i < 2 || i > 20 || i === 4 || i === 18 ? 0x88907a : (i % 2 ? 0xc6ad89 : 0xceba98);
    box(color, 4.26, 2.113, -4.49 + i * 0.076, 2.29, 0.019, 0.076,0,0,0,linen);
  }
  const pottery = mesh(new THREE.LatheGeometry([
    new THREE.Vector2(0.085, 0), new THREE.Vector2(0.145, 0.1), new THREE.Vector2(0.15, 0.18),
    new THREE.Vector2(0.08, 0.29), new THREE.Vector2(0.075, 0.32)
  ], 16), new THREE.MeshStandardMaterial({ color: 0x859a8f, roughness: 0.57 }), '插著新枝的陶罐');
  pottery.position.set(5.52, 2.765, -6.43);
  for (let branch = 0; branch < 3; branch++) {
    const start = v(5.52, 3.01, -6.43);
    const end = v(5.47 + (branch - 1) * 0.15, 3.4 + (branch % 2) * 0.07, -6.39 + branch * 0.032);
    strut(start, end, 0.009, 0x697250);
    for (let h = 0; h < 4; h++) {
      const leaf = start.clone().lerp(end, 0.33 + h * 0.17);
      const sign = h % 2 === 0 ? -1 : 1;
      piece(shapes.stone, solid, h % 2 ? 0x85926c : 0x738765,
        leaf.x + sign * 0.04, leaf.y, leaf.z, 0.076, 0.012, 0.034, h * 0.50, 0.31, sign * 0.36);
    }
  }
  // A rattan pendant reinforces the lit bedroom from the distant island view.
  const bedroomLight = new THREE.PointLight(0xffc87d, 3.4, 4.5, 2);
  bedroomLight.position.set(8.65, 3.45, -4.5);
  villa.add(bedroomLight);
  round(brass, 8.65, 4.18, -4.5, 0.018, 0.59);
  const weave=illustration(256,128,(ctx,w,h)=>{
    ctx.clearRect(0,0,w,h);
    for(let row=0;row<16;row++){
      ctx.fillStyle=row%3?'#aa7951':'#bd9064';ctx.fillRect(0,row*8,w,3);
      for(let col=0;col<32;col++){
        ctx.fillStyle=(row+col)%2?'#dbb98a':'#976b44';
        ctx.fillRect(col*8,row*8,2.5,8);
      }
    }
  });
  const lantern=mesh(new THREE.LatheGeometry([
    new THREE.Vector2(.105,-.19),new THREE.Vector2(.19,-.16),new THREE.Vector2(.267,-.04),
    new THREE.Vector2(.255,.061),new THREE.Vector2(.15,.16),new THREE.Vector2(.064,.18)
  ],40),new THREE.MeshStandardMaterial({map:weave,alphaTest:.48,side:THREE.DoubleSide,
      emissive:0x442915,roughness:.82}), '藤編臥室吊燈');
  lantern.position.set(8.65,3.85,-4.5);
  const bulb=mesh(new THREE.SphereGeometry(.063,12,8),luminous,'吊燈燈泡');
  bulb.position.set(8.65,3.84,-4.5);

  // Stairs meet the stone path at its local terrain height.
  partOwner=floorSupports;
  const stairCount = 5;
  const stairRun = 0.34;
  const bottomY = Math.min(1.9, groundHeight(3.7, 2 + stairCount * stairRun));
  for (let i = 0; i < stairCount; i++) {
    const z = 2.1 + i * stairRun;
    const level = 2.1 - (i + 1) * (2.1 - bottomY) / (stairCount + 1);
    const height = Math.max(0.11, level - groundHeight(3.7, z) + 0.13);
    wood(floorWood[i], 3.7, level - height / 2, z, 1.52, height, stairRun + 0.012);
  }
  partOwner=villa;
  const path = new THREE.CatmullRomCurve3([
    v(3.7, 0, 3.82), v(4.85, 0, 4.75), v(7.23, 0, 6.30), v(8.38, 0, 8.13), v(10, 0, 10.95)
  ]);
  const paving = paintedSurface(THREE, 'rock', {color:0xffffff});
  const stoneColors = [0xd7c6a6, 0xcabba3, 0xdfcfaf, 0xbfb49f];
  for (let i = 0; i < 16; i++) {
    const p = path.getPointAt(i / 15);
    const dir = path.getTangentAt(i / 15);
    const yaw = Math.atan2(dir.x, dir.z) + (random() - 0.5) * 0.21;
    piece(shapes.stone, paving, stoneColors[i % stoneColors.length],
      p.x, groundHeight(p.x, p.z) + 0.035, p.z, 0.60 + random() * 0.12, 0.10, 0.26 + random() * 0.07, yaw);
  }
  partOwner=floorSupports;
  // Short ramp fixes the small drop from the raised pier to sand.
  const beach = path.getPointAt(1);
  const approachHeight = groundHeight(beach.x, beach.z) + 0.09;
  for (let i = 0; i < 5; i++) {
    const t = (i + 0.5) / 5;
    wood(floorWood[i], 10, approachHeight + (0.74 - approachHeight) * t, 10.25 + t * 0.75, 1.56, 0.09, 0.16);
  }
  const dockBoards = [0xcb995f, 0xd4a673, 0xdbad7a, 0xc79568, 0xd2a372];
  for (let i = 0; i < 40; i++) {
    const z = 11.1 + i * 0.2;
    wood(dockBoards[i % dockBoards.length], 10, 0.752, z, 1.60 + 0.03 * random(), 0.096, 0.189,0,dockFinish);
    for (const x of [9.37, 10.63]) round(0x776a56, x, 0.801, z, 0.014, 0.007,hardware);
  }
  for (const side of [9.38, 10.62]) {
    wood(frame, side, 0.57, 15, 0.155, 0.23, 8.05,0,dockFinish);
    for (const z of [11.2, 13.8, 16.4, 18.8]) {
      round(0x7d614a, side, -0.2, z, 0.12, 1.86,dockFinish);
      round(0x595749, side, -0.15, z, 0.127, 0.47,dockFinish);
    }
  }
  partOwner=villa;
  // Mooring bollards with end grain and binding. One damp line lies on the deck.
  for (const [x, z, height] of [[10.67, 18.72, 0.78], [9.33, 15.54, 0.5], [10.67, 12.52, 0.52]]) {
    round(0x705039, x, 0.78 + height / 2, z, 0.125, height,dockFinish);
    round(0xaa8259, x, 0.785 + height, z, 0.127, 0.015,dockFinish);
    for (let i = 0; i < 3; i++) {
      piece(shapes.ropeLoop, solid, 0x917653, x, 0.95 + i * 0.035, z, 1, 1, 1, 0, Math.PI / 2);
    }
  }
  const looseRope = new THREE.CatmullRomCurve3([
    v(10.54, 1.00, 18.72), v(10.35, 0.83, 18.54), v(10.12, 0.827, 18.64), v(9.85, 0.827, 18.58),
    v(9.77, 0.827, 18.34), v(9.99, 0.827, 18.18), v(10.22, 0.827, 18.38), v(9.99, 0.848, 18.55),
    v(9.81, 0.842, 18.37), v(9.98, 0.844, 18.24), v(10.21, 0.829, 18.05)
  ]);
  const fibreHeight=illustration(240,128,(ctx,w,h)=>{
    const pixels=ctx.createImageData(w,h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const twist=2*Math.PI*(x/w*3+y/h);
      const strand=.5+.5*Math.cos(twist),fibre=Math.cos(twist*9.+.6*Math.sin(2*Math.PI*x/w));
      const light=72+132*strand+.16*40*fibre;
      const i=4*(y*w+x);pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=light;pixels.data[i+3]=255;
    }
    ctx.putImageData(pixels,0,0);
  });
  fibreHeight.wrapS=fibreHeight.wrapT=THREE.RepeatWrapping;fibreHeight.repeat.set(16,2);
  const ropeMaterial=new THREE.MeshStandardMaterial({color:0x997853,bumpMap:fibreHeight,bumpScale:.008,roughness:.9});
  mesh(new THREE.TubeGeometry(looseRope, 80, .023, 10, false),ropeMaterial,'橋面濕繩');
  wood(0x755c47, 9.09, 0.41, 18.77, 0.19, 2.82, 0.14);
  for (let i = -4; i < 9; i++) {
    const painted = (i + 4) % 2 === 0 ? 0xf0ead3 : 0x3b413b;
    box(painted, 9.09, i * 0.2 + 0.1, 18.853, 0.175, 0.199, 0.032);
    for (let tick = 1; tick < 4; tick++) {
      box(painted === 0xf0ead3 ? 0x383b36 : 0xe6dfca, 9.035, i * 0.2 + tick * 0.05, 18.871,
        tick === 2 ? 0.068 : 0.04, 0.009, 0.004);
    }
  }
  // Individual meshes and lights were authored in villa coordinates.
  // Reparent after all placements so each rigid body keeps its original pose.
  for(const [group,attachment] of furnitureAttachments)group.attach(attachment);
  for (const [group,batches] of memberBatches) for (const [geometry, materialBatches] of batches) {
    group.updateMatrix();
    const groupInverse=group.matrix.clone().invert();
    for (const [material, instances] of materialBatches) {
      const combined = new THREE.InstancedMesh(geometry, material, instances.length);
      instances.forEach(([matrix, color], index) => {
        combined.setMatrixAt(index, matrix.premultiply(groupInverse));
        combined.setColorAt(index, tint.set(color));
      });
      combined.castShadow = material !== glass && material !== luminous;
      combined.receiveShadow = material !== glass;
      combined.computeBoundingSphere();
      if(group===floorSupports)combined.userData.furnitureFloor=true;
      if(!group.userData.rigidFurniture)breakableInstances(combined, material===glass || material===windowGlass ? 'glass' : material===paving ? 'stone' : material===plasterFinish ? 'plaster' : 'wood');
      group.add(combined);
    }
  }
  for (const part of villa.children) {
    if (part.isMesh && !part.isInstancedMesh && part.name) {
      breakableSurface(part, part===sign || part.geometry===weatherboards ? 'wood' : 'plaster');
    }
  }
  return function updateVillaLights(daylight){
    const lamps=1.-daylight;
    windowGlass.emissiveIntensity=.06+1.38*lamps;
    lamp.intensity=.6+5.8*lamps;
    bedroomLight.intensity=.8+9.*lamps;
    luminous.emissiveIntensity=.15+7.*lamps;
    shade.material.emissiveIntensity=.12+3.8*lamps;
    lantern.material.emissiveIntensity=.2+1.8*lamps;
  };
}
