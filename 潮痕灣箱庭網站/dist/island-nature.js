import {growCoastalCanopy} from './canopy-scan.js';

// All distances are in metres. Z increases towards the open bay.
export function buildIslandNature(THREE, scene, groundHeight) {
  let seed = 41947;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const between = (min, max) => min + (max - min) * random();
  const choose = values => values[Math.floor(random() * values.length)];
  const vector = (x, y, z) => new THREE.Vector3(x, y, z);
  const fullCircle = Math.PI * 2;
  const assets = new URL('./nature-assets/', import.meta.url);
  const textureLoader = new THREE.TextureLoader();
  const useCompactTrees=matchMedia('(max-width: 759px), (pointer: coarse)').matches;
  const treeTextureBase=useCompactTrees ? new URL('mobile/',assets) : assets;
  function photoTexture(name, isColour = true) {
    const map = textureLoader.load(new URL(name,treeTextureBase).href);
    map.colorSpace = isColour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    map.anisotropy = 8;
    return map;
  }
  const windTime = {value: 0}, windPower = {value: 1}, leafDaylight = {value: 1};
  function windMaterial(mat) {
    mat.onBeforeCompile = shader => {
      if(mat.emissiveMap){
        shader.uniforms.leafDaylight=leafDaylight;
        shader.fragmentShader='uniform float leafDaylight;\n'+shader.fragmentShader.replace(
          '#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance*=leafDaylight;');
      }
      shader.uniforms.windTime = windTime;
      shader.uniforms.windPower = windPower;
      shader.vertexShader = 'uniform float windTime,windPower; attribute vec2 leafFlex;\n'+shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec4 localWindPoint=vec4(position,1.);
        #ifdef USE_INSTANCING
          localWindPoint=instanceMatrix*localWindPoint;
        #endif
        vec3 windWorld=(modelMatrix*localWindPoint).xyz;
        float travel = dot(windWorld.xz,vec2(.91,-.41))*.46-windTime*1.8;
        float gust = .57*sin(travel)+.27*sin(travel*.61+.8)+.16*cos(travel*1.71);
        float rustle = sin(windTime*3.8 + leafFlex.y + windWorld.x*1.7 + windWorld.z*2.4);
        float bend = windPower*leafFlex.x*(.45+gust+.23*rustle);
        transformed += vec3(bend*.76,abs(bend)*-.24+bend*.08,bend*-.34);
      `);
    };
  }
  function windShadow(mesh) {
    windMaterial(mesh.material);
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({
      depthPacking:THREE.RGBADepthPacking, map:mesh.material.map,
      alphaTest:mesh.material.alphaTest, side:THREE.DoubleSide
    });
    windMaterial(mesh.customDepthMaterial);
  }
  const forest = new THREE.Group();
  forest.name = '北岸林帶與西岸岩岬';
  scene.add(forest);

  // Assemble small objects sharing a surface into one draw call.
  function batch() {
    const positions = [], colours = [], indices = [], texcoords = [], flex = [];
    function vertex(point, colour, u=0, v=0, sway=0, phase=0) {
      texcoords.push(u,v);flex.push(sway,phase);
      positions.push(point.x, point.y, point.z);
      colours.push(colour.r, colour.g, colour.b);
      return positions.length / 3 - 1;
    }
    function triangle(a, b, c) { indices.push(a, b, c); }
    function quad(a, b, c, d) { indices.push(a, b, d, b, c, d); }
    function surface(parent, name, doubleSided = false) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(texcoords,2));
      geometry.setAttribute('leafFlex',new THREE.Float32BufferAttribute(flex,2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      const material = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.92,
        side: doubleSided ? THREE.DoubleSide : THREE.FrontSide
      });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = name;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    }
    return {vertex, triangle, quad, surface};
  }
  const colour = hex => new THREE.Color(hex);
  const bark = batch();
  const palmBark = batch();
  const leaves = batch();
  const stone = batch();
  const barkPhoto = photoTexture('海岸喬木枝條色彩.webp');
  barkPhoto.wrapS = barkPhoto.wrapT = THREE.RepeatWrapping;
  const barkColour = colour('#76684d');

  function branch(bottom, top, bottomRadius, topRadius, tint, sides = 9) {
    const axis = top.clone().sub(bottom).normalize();
    const tangent = vector(0, 0, 1).cross(axis).normalize();
    const bitangent = axis.clone().cross(tangent);
    const bottomRing = [], topRing = [];
    for (let i = 0; i <= sides; i++) {
      const angle = fullCircle * i / sides;
      const normal = tangent.clone().multiplyScalar(Math.cos(angle)).addScaledVector(bitangent, Math.sin(angle));
      const shade = tint.clone().multiplyScalar(.87 + .13 * Math.cos(angle));
      bottomRing.push(bark.vertex(bottom.clone().addScaledVector(normal, bottomRadius), shade, i/sides, bottom.y*.7));
      topRing.push(bark.vertex(top.clone().addScaledVector(normal, topRadius), shade, i/sides, top.y*.7));
    }
    for (let i = 0; i < sides; i++) {
      const j = i + 1;
      bark.quad(bottomRing[i], bottomRing[j], topRing[j], topRing[i]);
    }
  }

  // Fold a pointed leaf about its midrib; the two halves catch different light.
  function blade(target, root, tip, side, width, fold, tint, flexibility=.14) {
    const mid = root.clone().lerp(tip, .47);
    mid.y += fold;
    const phase = root.x*1.6+root.z*.79;
    const start = target.vertex(root, tint,0,0,flexibility*.09,phase);
    const spine = target.vertex(mid, tint.clone().multiplyScalar(1.1),.5,.5,flexibility*.55,phase);
    const end = target.vertex(tip, tint,.5,1,flexibility,phase);
    const edgeLeft = mid.clone().addScaledVector(side, -width);
    const edgeRight = mid.clone().addScaledVector(side, width);
    edgeLeft.y -= fold * .68; edgeRight.y -= fold;
    const left = target.vertex(edgeLeft, tint.clone().multiplyScalar(.82),0,.5,flexibility*.62,phase);
    const right = target.vertex(edgeRight, tint.clone().multiplyScalar(.91),1,.5,flexibility*.63,phase);
    target.quad(start, left, end, spine);
    target.quad(start, spine, end, right);
  }

  const broadleafColours = ['#e8efd9','#c2dfbd','#e2e5c7','#b0cda9','#ecdfb0','#d5e7c3'];
  const sprays = batch();
  function leafSpray(root, tip, across, width, tint, flex, angle) {
    const atlas=Math.floor(random()*4), u=(atlas%2)*.5, v=Math.floor(atlas/2)*.5;
    const p = root.clone().lerp(tip,.51);p.y+=width*.17;
    const centre = p.clone();centre.y+=width*.085;
    const points = [[root,0,.03,.05], [root.clone().addScaledVector(across,width*.20),1,.03,.07],
      [p.clone().addScaledVector(across,-width*.53),0,.50,.5], [centre,.5,.5,.52],
      [p.clone().addScaledVector(across,width*.53),1,.5,.54],
      [tip.clone().addScaledVector(across,-width*.43),0,.99,1],[tip.clone().addScaledVector(across,width*.43),1,.99,1]];
    points[0][0]=root.clone().addScaledVector(across,-width*.20);
    const indices=points.map(([pt,column,row,bend])=>sprays.vertex(pt,tint,u+.005+column*.49,v+row*.497,flex*bend,angle));
    for(const [a,b,c] of [[0,1,3],[0,3,2],[1,4,3],[2,3,5],[3,6,5],[3,4,6]])sprays.triangle(indices[a],indices[b],indices[c]);
  }
  const canopyPositions=[
    [-15,-4,4.1,2.0],[-13.2,-7.1,5.0,2.2],[-11,-9,5.5,2.5],[-8.3,-10.1,5.85,2.6],
    [-4.9,-10.8,6.3,2.4],[-1.7,-11.6,5.9,2.3],[1.1,-12.0,5.3,2.35],[3.8,-12,4.9,2.05],
    [7.3,-11.3,4.6,2.0],[10.1,-10.6,5.4,2.35],[13,-8.6,4.7,2.1],[15.4,-6.2,4.3,1.85],
    [16,-3.9,3.5,1.7],[-13,-4.6,4.4,1.9],[-10.4,-6.6,5.1,2.1],[-7,-8.1,4.9,1.9],
    [-3.7,-8.3,4.9,1.9],[-.7,-8.8,4.75,1.8],[-16.3,-.5,3.5,1.6]
  ];
  growCoastalCanopy(THREE,forest,assets,canopyPositions,groundHeight,photoTexture,windShadow)
    .catch(error=>console.warn('海岸喬木模型無法載入',error));

  // Shrubs fill the sheltered spaces between the high crown and the leaf litter.
  const thickets=[[-15,2.6,2.3],[-14,-2.5,3.3],[-10,-5,2.7],[-7,-7.8,3.2],
    [-2,-8.8,3.25],[4,-10.5,2.7],[10,-9.5,2.65],[13,-6,3.0],[15,-1.4,1.9],[-16,4,1.3]];
  for(const [cx,cz,extent] of thickets){
    for(let k=0;k<16;k++){
      const angle=between(0,fullCircle),distance=Math.sqrt(random())*extent;
      const x=cx+Math.sin(angle)*distance,z=cz+Math.cos(angle)*distance,level=groundHeight(x,z);
      if(level<.3)continue;
      const root=vector(x,level-.025,z),height=between(.78,2.8)*(z<0?1.25:.88);
      const branchCount=Math.round(between(6,10)), tint=colour(choose(broadleafColours));
      for(let n=0;n<branchCount;n++){
        const a=n*2.39996+angle,h=height*between(.45,.94),radius=height*between(.3,.76);
        const fork=root.clone().add(vector(Math.cos(a)*radius*.31,h*.42,Math.sin(a)*radius*.31));
        const tip=root.clone().add(vector(Math.cos(a)*radius,h,Math.sin(a)*radius));
        if(n%2===0)branch(root,fork,.02*height,.006*height,barkColour,5);
        leafSpray(fork,tip,vector(-Math.sin(a),between(-.4,.4),Math.cos(a)).normalize(),
          height*between(.42,.70),tint.clone().multiplyScalar(between(.62,1.06)),height*.16,a);
      }
    }
  }

  // Overlapping scans have individual apertures; light can pass through the crown.
  const treeLeaves=sprays.surface(forest,'海岸闊葉樹梢',true);
  treeLeaves.material.color.setHex(0xf0ebd2);
  treeLeaves.material.roughness=.96;
  treeLeaves.material.envMapIntensity=.52;
  treeLeaves.material.map=photoTexture('海岸灌木枝梢.webp');
  treeLeaves.material.alphaTest=.33;
  // The scene is copied from a single-sampled colour target. Keep retained leaf pixels opaque.
  treeLeaves.material.alphaToCoverage=false;

  treeLeaves.material.emissive.setHex(0x536644);
  treeLeaves.material.emissiveMap=treeLeaves.material.map;
  treeLeaves.material.emissiveIntensity=.75;
  treeLeaves.material.needsUpdate=true;
  windShadow(treeLeaves);

  const animatedPalms = [];
  const frondPhoto=photoTexture('實拍棕櫚羽狀葉.webp');
  const palmLeafTints=['#e9e0b4','#f7ecc5','#dfe5ba','#e4d399','#f5e6b2','#d5e1b1'];
  function palm(x,z,height,leanX,leanZ,spread) {
    const origin=vector(x,groundHeight(x,z)-.08,z);
    const bend=between(-.28,.28),twist=between(0,fullCircle);
    function trunkAt(t) {
      return origin.clone().add(vector(leanX*t*t+bend*Math.sin(Math.PI*t),height*t,leanZ*t*t));
    }
    // A continuous curved surface carries the complete photographed bark around the stem.
    const rings=26, sides=20;
    const uStart=between(0,1),vStart=between(0,1);
    let lower=null;
    for(let j=0;j<=rings;j++){
      const t=j/rings,center=trunkAt(t);
      const radius=.125+.087*(1-t)+.14*Math.exp(-t*11)+.026*Math.exp(-((t-.89)**2)/.004);
      const row=[];
      for(let k=0;k<=sides;k++){
        const a=k/sides*fullCircle;
        const r=radius*(1+.045*Math.sin(3*a+twist+t*2)+.018*Math.sin(7*a+twist));
        const point=center.clone().add(vector(Math.cos(a)*r,0,Math.sin(a)*r));
        row.push(palmBark.vertex(point,colour('#ffffff'),uStart+k/sides,vStart+t*height*.41));
        if(lower&&k)palmBark.quad(lower[k-1],row[k-1],row[k],lower[k]);
      }
      lower=row;
    }
    const crown=new THREE.Group();
    crown.position.copy(trunkAt(1));forest.add(crown);
    const fronds=batch(), count=23,spin=between(0,fullCircle);
    for(let i=0;i<count;i++){
      const level=(i+.5)/count,angle=spin+i*2.39996+between(-.15,.15);
      const axis=vector(Math.cos(angle),0,Math.sin(angle)),side=vector(-axis.z,0,axis.x);
      const length=spread*between(.83,1.13)*(1-.38*level**2);
      const rootAngle=-.19+1.69*level+.13*Math.sin(i);
      const sag=.20+.48*(1-level)+between(-.11,.11),curl=between(-.17,.20),width=length*between(.42,.54);
      const isOld=i<3;
      const tint=colour(isOld?choose(['#d0ae71','#ccac67','#dfc38b']):choose(palmLeafTints));
      const rows=25,segments=8;let previous=null;
      for(let j=0;j<=rows;j++){
        const t=j/rows;
        const travel=length*t*(Math.cos(rootAngle)*.83+.13+.22*t);
        const spine=axis.clone().multiplyScalar(travel).addScaledVector(side,curl*length*t*t);
        spine.y=length*(Math.sin(rootAngle)*t+(.26+.22*level)*Math.sin(Math.PI*t)-sag*t*t);
        const row=[];
        for(let k=0;k<=segments;k++){
          const u=k/segments,across=(u-.5)*width;
          const pt=spine.clone().addScaledVector(side,across*(1+.22*t));
          // The two leaf rows hang from the midrib; they do not form a flat sheet.
          pt.y-=Math.abs(across)*(.23+.67*t+.16*Math.cos(t*5+angle));
          pt.addScaledVector(axis,-Math.abs(across)*(.17+.28*t));
          pt.y+=across*.2*Math.sin(4*t+angle);
          const col=tint.clone().multiplyScalar(.85+.15*t+.048*Math.cos(u*4.1+angle));
          row.push(fronds.vertex(pt,col,u,t,t*t*.32+.5*t*Math.abs(u-.5),angle+across));
          if(previous&&k)fronds.quad(previous[k-1],previous[k],row[k],row[k-1]);
        }
        previous=row;
      }
    }
    const foliage=fronds.surface(crown,'實拍羽狀棕櫚葉',true);
    const mat=foliage.material;mat.map=frondPhoto;mat.alphaTest=.29;mat.roughness=.68;
    mat.emissive.setHex(0xb6b696);mat.emissiveMap=frondPhoto;mat.emissiveIntensity=.48;
    windShadow(foliage);animatedPalms.push([crown,between(0,fullCircle)]);
  }
  palm(-7,3,6.35,.74,.38,3.25);
  palm(-11,.5,7.35,-1.07,.65,3.45);
  palm(13,4,6.7,1.05,.24,3.45);
  palm(14.7,7.3,4.85,.59,.61,2.55);
  palm(-11.5,-4,6.9,-.22,-.37,2.95);

  const trunksOfPalms=palmBark.surface(forest,'棕櫚樹皮');
  const palmMaterial=trunksOfPalms.material;
  palmMaterial.map=photoTexture('棕櫚樹皮色彩.webp');
  palmMaterial.normalMap=photoTexture('棕櫚樹皮法線.webp',false);
  palmMaterial.roughnessMap=photoTexture('棕櫚樹皮粗糙度.webp',false);
  for(const map of [palmMaterial.map,palmMaterial.normalMap,palmMaterial.roughnessMap])map.wrapS=map.wrapT=THREE.RepeatWrapping;
  palmMaterial.normalScale.set(.79,.79);palmMaterial.roughness=.92;
  palmMaterial.color.setHex(0xfff6e2);
    // Rosettes, grasses and banks of salt-tolerant shrubs under the palms.
  function rosette(x,z,size,tint) {
    const ground = groundHeight(x,z);
    if(ground<.22) return;
    const root=vector(x,ground+.015,z);
    const twist=between(0,fullCircle);
    for(let i=0;i<16;i++) {
      const a=twist+i*2.4;
      const s=vector(-Math.sin(a),0,Math.cos(a));
      const r=size*between(.32,1), h=size*between(.3,.93);
      const end=root.clone().add(vector(Math.cos(a)*r,h,Math.sin(a)*r));
      blade(leaves, root, end, s, size*between(.028,.067), size*.28, tint.clone().multiplyScalar(between(.8,1.13)));
    }
  }
  const groundPlants = ['#839053','#778e49','#9a9e60','#5f7b4d','#829d60','#758c65','#607849'];
  const patches = [[-14,2,2.1],[-12,2.7,2.1],[-6.3,1.5,2.1],[-9,-3,2.8],[-4,-5.6,2.0],[-.6,-6,1.8],
    [1,-8.6,1.5],[13,-4.9,1.8],[14.5,-1,2],[15,3,1.8],[13.7,5.6,1.3],[-14,6,1.2]];
  for(const [cx,cz,r] of patches) {
    for(let i=0;i<24;i++) {
      const a=between(0,fullCircle), w=Math.sqrt(random())*r;
      rosette(cx+Math.cos(a)*w,cz+Math.sin(a)*w,between(.21,.67),colour(choose(groundPlants)));
    }
  }
  // Large paddle leaves at the forest margin grow on sheathing petioles.
  function paddlePlant(x,z,size) {
    const level=groundHeight(x,z);
    if(level<.45)return;
    const centre=vector(x,level-.03,z);
    const twist=between(0,fullCircle);
    for(let n=0;n<8;n++){
      const angle=twist+n*2.39996,pitch=between(.49,1.14),length=size*between(.67,1.18);
      const axis=vector(Math.cos(angle),0,Math.sin(angle)),side=vector(-axis.z,0,axis.x);
      const base=centre.clone().addScaledVector(axis,size*.085);
      base.y+=size*between(.22,.54);
      branch(centre,base,size*.035,size*.017,colour('#93a66f'),5);
      const green=colour(choose(['#557c4f','#6e965b','#809c55','#486f49','#8ea05f']));
      let previous=null;
      for(let j=0;j<=15;j++){
        const t=j/15;
        const spine=base.clone().addScaledVector(axis,length*Math.cos(pitch)*t*(1+.36*t));
        spine.y+=length*(Math.sin(pitch)*t+.31*Math.sin(Math.PI*t)-.17*t*t);
        const width=length*.18*Math.pow(Math.sin(Math.PI*t),.72);
        const left=spine.clone().addScaledVector(side,-width*between(.91,1.04));
        const right=spine.clone().addScaledVector(side,width*between(.91,1.03));
        left.y-=width*(.28+.45*t);right.y-=width*(.35+.35*t);
        const flex=t*t*.21,phase=x*.8+z*.41;
        const row=[
          leaves.vertex(left,green.clone().multiplyScalar(between(.72,.96)),0,t,flex,phase),
          leaves.vertex(spine,green.clone().lerp(colour('#b2ba76'),.26),.5,t,flex*.81,phase),
          leaves.vertex(right,green.clone().multiplyScalar(between(.69,.90)),1,t,flex,phase)
        ];
        if(previous){
          if(j<7||random()>.08)leaves.quad(previous[0],previous[1],row[1],row[0]);
          if(j<7||random()>.06)leaves.quad(previous[1],previous[2],row[2],row[1]);
        }
        previous=row;
      }
    }
  }
  for(const [x,z,r] of [[-13.7,3.3,1.8],[-12.7,2.9,.9],[-14.7,2.4,1.3],[-4.1,-4.1,1.42],
    [-2.8,-4,1.1],[.2,-5,1.75],[12.5,-.9,1.64],[13.3,.25,1.12],[14.2,-2.5,1.49],
    [-14,-6.5,2.0],[-8.9,-5.1,1.25],[8.7,-8.5,1.95]])paddlePlant(x,z,r);

  const understory=leaves.surface(forest,'闊葉與林下植物',true);windShadow(understory);
  const trunks=bark.surface(forest,'樹幹、分枝與棕櫚葉痕');
  trunks.material.map=barkPhoto;trunks.material.bumpMap=barkPhoto;trunks.material.bumpScale=.048;
  trunks.material.vertexColors=false;trunks.material.color.setHex(0xfff3df);
  trunks.material.roughness=.96;trunks.material.needsUpdate=true;

  // Broad, rounded slabs eroded by deep parallel channels. Keep the rock foot
  // below the sand; a distinct wet band follows sea level in world space.
  function rock(x,z,bottom,width,height,depth,rotation) {
    const vertCount=20,horizCount=64, rows=[];
    const phase=between(0,fullCircle);
    const dry=colour(choose(['#b2a18c','#baab95','#b7a691','#a99d8c']));
    const wet=colour('#7b786c');
    const cr=Math.cos(rotation),sr=Math.sin(rotation);
    for(let v=0;v<=vertCount;v++) {
      const lat=(v/vertCount-.5)*Math.PI;
      const signedY=Math.sin(lat);
      const y=bottom+height*(.5+.5*Math.sign(signedY)*Math.pow(Math.abs(signedY),.81));
      const waist=Math.pow(Math.max(0,Math.cos(lat)),.64);
      const row=[];
      for(let u=0;u<horizCount;u++) {
        const a=u*fullCircle/horizCount;
        const flute=Math.pow(.5+.5*Math.cos(a*9+phase+lat*.71+.21*Math.sin(a*3+lat)),4);
        const bulge=1+.052*Math.sin(a*3+phase+lat*.8)+.041*Math.cos(a*5-lat*1.3);
        const profile=waist*(bulge-.122*flute*(.55+.45*Math.cos(lat)));
        const ca=Math.cos(a),sa=Math.sin(a);
        const xp=Math.sign(ca)*Math.pow(Math.abs(ca),.79)*width*.5*profile + signedY*.13;
        const zp=Math.sign(sa)*Math.pow(Math.abs(sa),.79)*depth*.5*profile;
        const point=vector(x+xp*cr-zp*sr,y+.055*waist*Math.sin(a*4+phase),z+xp*sr+zp*cr);
        const shade=dry.clone().lerp(wet,1-THREE.MathUtils.smoothstep(point.y,-.05,.52));
        shade.multiplyScalar(1-.12*flute+.034*Math.sin(a*21+lat*19));
        row.push(stone.vertex(point,shade));
      }
      rows.push(row);
    }
    for(let v=0;v<vertCount;v++) for(let u=0;u<horizCount;u++) {
      const next=(u+1)%horizCount;
      stone.quad(rows[v][u],rows[v+1][u],rows[v+1][next],rows[v][next]);
    }
  }
  rock(-17.1,5.8,groundHeight(-17.1,5.8)-.62,4.35,3.65,3.75,-.61);
  rock(-15.4,8.0,groundHeight(-15.4,8)-.57,3.6,2.95,3.15,.31);
  rock(-16.1,10.2,groundHeight(-16.1,10.2)-.51,3.15,2.4,2.68,.77);
  for(const [x,z,s] of [[-18.6,3.4,1.48],[-13.5,9.3,1.24],[-12.1,10.4,.81],[-14.5,11.1,.92],
    [-16.1,11.8,1.1],[-15,12.7,.66],[-13.6,12.9,.48],[-11.1,11.1,.35],[-12,11.8,.49],
    [-19.1,7.9,.74],[17.3,-7.5,1.46],[18,-6.7,.81],[16.3,-8,.67],[-17.7,-3,.8]]) {
    rock(x,z,groundHeight(x,z)-s*.31,s*1.53,s*1.22,s*1.19,between(0,fullCircle));
  }
  // Each scan keeps its original baked UVs. Positions and normals are packed
  // into sixteen bytes per vertex to keep the coastal close-up inexpensive.
  async function loadRockScan(name) {
    const response=await fetch(new URL(name+'.mesh',assets));
    if(!response.ok)throw new Error('Coastal rock mesh '+response.status);
    const data=await response.arrayBuffer(), reader=new DataView(data);
    const count=reader.getUint32(0,true), indexCount=reader.getUint32(4,true);
    const positions=new Float32Array(count*3), normals=new Float32Array(count*3), uv=new Float32Array(count*2);
    for(let i=0;i<count;i++){
      const offset=8+i*16;
      for(let axis=0;axis<3;axis++){
        positions[i*3+axis]=reader.getUint16(offset+axis*2,true)/65535-(axis===1?0:.5);
        normals[i*3+axis]=reader.getInt16(offset+6+axis*2,true)/32767;
      }
      uv[2*i]=reader.getUint16(offset+12,true)/65535;uv[2*i+1]=reader.getUint16(offset+14,true)/65535;
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
    geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
    geometry.setAttribute('uv',new THREE.BufferAttribute(uv,2));
    geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(data,8+count*16,indexCount),1));
    const [albedo,normal,arm]=await Promise.all(['surface','normal','material'].map(kind=>
      textureLoader.loadAsync(new URL(name+'-'+kind+'.webp',treeTextureBase).href)));
    albedo.colorSpace=THREE.SRGBColorSpace;
    for(const map of [albedo,normal,arm])map.anisotropy=4;
    const material=new THREE.MeshStandardMaterial({map:albedo,normalMap:normal,roughnessMap:arm,aoMap:arm,roughness:.93,aoMapIntensity:.63});
    material.normalScale.set(.82,.82);
    material.onBeforeCompile=shader=>{
      shader.vertexShader='varying vec3 coastRockPosition;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`
        #include <worldpos_vertex>
        vec4 surfacePoint=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          surfacePoint=instanceMatrix*surfacePoint;
        #endif
        coastRockPosition=(modelMatrix*surfacePoint).xyz;`);
      shader.fragmentShader='varying vec3 coastRockPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        float wetBand=1.-smoothstep(.02,.62,coastRockPosition.y+.09*sin(coastRockPosition.x*1.7+coastRockPosition.z*.48));
        diffuseColor.rgb*=mix(vec3(1.18,1.14,1.09),vec3(.46,.54,.50),wetBand);`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=mix(roughnessFactor,.22,wetBand*.86);`);
    };
    return {geometry,material};
  }
  async function loadRockOutcrops(placeholder) {
    try {
      const models=[await loadRockScan('split-headland'),await loadRockScan('round-boulder')];
      const groups=[
        [[-17.2,5.8,6.6,3.64,4.02,-.57],[-16.4,9.75,3.5,1.7,2.4,1.08],[17.6,-7.1,3.5,1.1,2.12,.24]],
        [[-15.8,7.9,3.7,2.81,3.13,-.86],[-18.5,3.7,2.4,1.85,2.1,.94],
          [-14.1,9.2,1.47,.98,1.1,-1.31],[-13.2,10.2,1.84,1.09,1.08,.58],
          [-15.4,12.1,1.6,.86,1.3,2.11],[-12.3,10.9,.93,.55,.81,1.14],
          [-17.8,11.8,1.27,.91,1.08,2.96],[-17.8,-2.5,1.42,1.02,1.28,-.45]]
      ];
      const group=new THREE.Group(); group.name='海岸花崗岩掃描模型';
      for(const [i,places] of groups.entries()){
        const asset=models[i], rocks=new THREE.InstancedMesh(asset.geometry,asset.material,places.length);
        const transform=new THREE.Object3D();
        places.forEach(([x,z,width,height,depth,yaw],index)=>{
          transform.position.set(x,groundHeight(x,z)-height*.21,z);
          transform.scale.set(width,height,depth);transform.rotation.y=yaw;transform.updateMatrix();
          rocks.setMatrixAt(index,transform.matrix);
        });
        rocks.castShadow=rocks.receiveShadow=true;group.add(rocks);
      }
      forest.add(group);forest.remove(placeholder);placeholder.geometry.dispose();placeholder.material.dispose();
    }catch(error){console.warn('海岸岩石使用地形模型',error);}
  }

  const rockUnderstudy=stone.surface(forest,'風化花崗岩岬');
  loadRockOutcrops(rockUnderstudy);
  return function animateIslandNature(timeSeconds, windStrength, daylight) {
    leafDaylight.value=daylight;windTime.value=timeSeconds;windPower.value=windStrength;
    for(const [crown, phase] of animatedPalms) {
      const wave = timeSeconds*1.08 - crown.position.x*.32 + crown.position.z*.14;
      crown.rotation.z = -windStrength*(.018+.055*Math.sin(wave)+.014*Math.sin(timeSeconds*2.12+phase));
      crown.rotation.x = -windStrength*(.013+.025*Math.sin(wave+.18));
    }
  };
}
