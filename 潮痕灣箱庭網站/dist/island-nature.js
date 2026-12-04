import {breakableGranite} from './breakable-structure.js';
import {brushTexture,paintedSurface,paintingDaylight,threePaintValues} from './painted-surface.js';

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
  function paintedTexture(width,height,draw) {
    const canvas=document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    draw(canvas.getContext('2d'),width,height);
    const map=new THREE.CanvasTexture(canvas);
    map.colorSpace=THREE.SRGBColorSpace;
    map.anisotropy=4;
    return map;
  }
  const windTime = {value: 0}, windPower = {value: 1}, leafDaylight = {value: 1};
  function windMaterial(mat) {
    const paint=mat.onBeforeCompile.bind(mat);
    const program=mat.customProgramCacheKey();
    mat.customProgramCacheKey=()=>program+'-island-wind';
    mat.onBeforeCompile = shader => {
      paint(shader);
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
      const material = paintedSurface(THREE,'wall',{
        vertexColors: true,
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
  const fallbackRocks = new THREE.Group();
  const cutGranite = new THREE.MeshLambertMaterial({color:0x967e88,vertexColors:true,flatShading:true});
  forest.add(fallbackRocks);
  const barkColour=colour('#9b725e');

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

  // Rounded canopy masses carry broad painted planes. The darker underside
  // belongs to each lobe so it stays attached when the branch moves.
  const grove=batch(), leafyTwigs=batch();
  const broadleafClusters=paintedTexture(256,256,(ctx,w,h)=>{
    const shades=['#207865','#32875b','#37995b','#5ca950','#79b657','#a0c761'];
    function leaflet(x,y,angle,length,width,shade) {
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);
      ctx.fillStyle=shades[shade];ctx.beginPath();ctx.moveTo(0,0);
      ctx.bezierCurveTo(-length*.02,-width*.55,length*.59,-width*.56,length,0);
      ctx.quadraticCurveTo(length*.50,width*.65,0,0);ctx.fill();
      if(shade>=3){
        ctx.fillStyle=shades[Math.min(5,shade+1)];ctx.beginPath();ctx.moveTo(length*.12,-width*.06);
        ctx.quadraticCurveTo(length*.46,-width*.46,length*.89,-width*.035);
        ctx.lineTo(length*.34,-width*.12);ctx.closePath();ctx.fill();
      }
      ctx.restore();
    }
    for(let spray=0;spray<12;spray++){
      const angle=-Math.PI+.27+spray*.225;
      const startX=w*(.46+between(-.11,.11)),startY=h*(.88+between(-.06,.03));
      const reach=h*between(.59,.76),dx=Math.cos(angle)*reach*.63,dy=Math.sin(angle)*reach;
      const tone=spray%3;
      for(let j=0;j<6;j++){
        const t=.23+j*.137;
        const x=startX+dx*t,y=startY+dy*t;
        const length=w*(.17-.07*t)*between(.83,1.12);
        for(const side of [-1,1]){
          leaflet(x,y,angle+side*(.67+.18*Math.cos(j+spray)),length,length*.54,
            Math.min(5,tone+(j>3?2:1)));
        }
        if(j===5)leaflet(x,y,angle,length*.86,length*.36,Math.min(5,tone+3));
      }
    }
  });
  function leafySpray(base,tip,tangent,width,phase,tint) {
    const low=base.clone().addScaledVector(tangent,-width*.41);
    const high=tip.clone().addScaledVector(tangent,-width*.5);
    const middle=base.clone().lerp(tip,.52);middle.y+=width*.14;
    const a=leafyTwigs.vertex(low,tint,0,0,.045,phase);
    const b=leafyTwigs.vertex(base.clone().addScaledVector(tangent,width*.41),tint,1,0,.045,phase);
    const c=leafyTwigs.vertex(tip.clone().addScaledVector(tangent,width*.5),tint,1,1,.13,phase);
    const d=leafyTwigs.vertex(high,tint,0,1,.13,phase);
    const e=leafyTwigs.vertex(middle,tint,.5,.52,.09,phase);
    for(const [left,right] of [[a,b],[b,c],[c,d],[d,a]])leafyTwigs.triangle(left,right,e);
  }
  function canopyLobe(center,radius,height,phase) {
    const rows=[];
    const colours=['#247a66','#25815d','#3d9656','#6ead56','#88b861'];
    const sections=13;
    for(let j=0;j<5;j++){
      const row=[],ring=[.16,.75,1,.64,.05][j];
      for(let k=0;k<sections;k++){
        const a=k*fullCircle/sections;
        const scallop=1+.15*Math.sin(3*a+phase)+.13*Math.cos(5*a-phase);
        const p=center.clone().add(vector(Math.cos(a)*ring*radius*scallop,
          ([-.72,-.49,-.08,.44,.67][j]+.135*Math.sin(4*a+phase)*ring)*height,
          Math.sin(a)*ring*radius*.85*scallop));
        const tint=colour(colours[j]).multiplyScalar(.91+.11*Math.cos(a*2+phase));
        row.push(grove.vertex(p,tint,0,0,.05+ring*.11,phase));
      }
      rows.push(row);
    }
    for(let j=1;j<rows.length;j++)for(let k=0;k<sections;k++){
      const next=(k+1)%sections;
      grove.quad(rows[j-1][k],rows[j][k],rows[j][next],rows[j-1][next]);
    }
    for(let k=1;k<sections-1;k++){
      grove.triangle(rows[0][0],rows[0][k],rows[0][k+1]);
      grove.triangle(rows[4][0],rows[4][k+1],rows[4][k]);
    }
    // Project leafy sprays from the canopy surface. Different slopes at
    // the skirt and crown interrupt the outline from every camera angle.
    for(let k=0;k<21;k++){
      const angle=k*2.4+phase;
      const tier=k%3,r=[.78,.57,.25][tier]*radius;
      const axis=vector(Math.sin(angle),0,Math.cos(angle));
      const side=vector(Math.cos(angle),between(-.16,.16),-Math.sin(angle)).normalize();
      const base=center.clone().addScaledVector(axis,r);
      base.y+=height*[-.24,.03,.34][tier];
      const tip=base.clone().addScaledVector(axis,radius*between(.46,.79));
      tip.y+=height*(tier===0?between(-.40,.09):between(.45,.85));
      leafySpray(base,tip,side,radius*between(.93,1.39),phase,
        colour(tier===0?'#a8d3cb':tier===1?'#edf7c7':'#fff3a4'));
    }
  }
  const canopyPositions=[[-14.4,-4,3.1,2.0],[-11.1,-8.4,5.10,1.8],[-7.9,-9.5,3.0,2.6],
    [-3.9,-10.5,4.05,2.15],[-.3,-11.3,3.4,1.55],[5.3,-12.1,3.45,2.15],
    [10.65,-10.0,4.55,1.82],[13.75,-6.4,3.50,2.07],[15.4,-3.7,2.50,1.55]];
  for(const [x,z,height,radius] of canopyPositions){
    const root=vector(x,groundHeight(x,z)-.08,z);
    const fork=root.clone().add(vector(.23,height*.42,.12));
    branch(root,fork,.19,.12,barkColour);
    const count=4+Math.floor(random()*3);
    for(let i=0;i<count;i++){
      const a=i*2.4+x;
      const extent=i===count-1?.13:radius*between(.41,.76);
      const center=root.clone().add(vector(extent*Math.cos(a),
        height*(i===count-1?1:between(.70,.91)),extent*Math.sin(a)));
      branch(fork,center,.095,.038,barkColour,7);
      canopyLobe(center,radius*between(.58,.82),radius*between(.47,.68),a);
    }
  }
  const canopy=grove.surface(forest,'海岸林的樹冠');
  canopy.receiveShadow=false;
  windShadow(canopy);
  const crownSprays=leafyTwigs.surface(forest,'海岸樹冠的層疊闊葉',true);
  crownSprays.material.map=broadleafClusters;crownSprays.material.alphaTest=.45;
  crownSprays.receiveShadow=false;
  windShadow(crownSprays);

  const animatedPalms=[];
  const paintedFrond=paintedTexture(256,512,(ctx,width,height)=>{
    // Leave slits of sky between long spear-shaped leaflets. Within each
    // leaflet a second painted plane follows the fold, from stem to tip.
    for(let i=0;i<12;i++){
      const t=(i+.5)/12,y=height*(.94-.82*t);
      const span=(.22+.78*Math.pow(Math.sin(Math.PI*(.10+.90*t)),.66))*width*.48;
      const dy=height*(.035+.07*Math.sin(t*Math.PI));
      for(const side of [-1,1]){
        const root=width*.5;
        const tip=root+side*span,tipY=y-dy-(side>0?3:0);
        const base=19-7*t;
        ctx.fillStyle=side>0?'#2ca65b':'#218750';
        ctx.beginPath();ctx.moveTo(root,y+base);
        ctx.quadraticCurveTo(root+side*span*.49,y+base*.71,tip,tipY);
        ctx.quadraticCurveTo(root+side*span*.63,y-base*1.33,root,y-base*.40);
        ctx.closePath();ctx.fill();
        ctx.fillStyle=side>0?'#82c64e':'#54b555';
        ctx.beginPath();ctx.moveTo(root,y-base*.4);
        ctx.quadraticCurveTo(root+side*span*.63,y-base*1.33,tip,tipY);
        ctx.quadraticCurveTo(root+side*span*.34,y+base*.15,root,y+2);
        ctx.closePath();ctx.fill();
      }
    }
    ctx.fillStyle='#9cc354';ctx.beginPath();ctx.moveTo(width*.48,height);
    ctx.lineTo(width*.498,height*.16);ctx.lineTo(width*.52,0);
    ctx.lineTo(width*.508,height*.2);ctx.lineTo(width*.514,height);ctx.fill();
  });
  const palmLeafTints=['#f4ffd4','#deffe9','#ecffd0','#dbf7d4'];
  function palm(x,z,height,leanX,leanZ,spread) {
    const origin=vector(x,groundHeight(x,z)-.08,z);
    const bend=between(-.28,.28),twist=between(0,fullCircle);
    function trunkAt(t) {
      return origin.clone().add(vector(leanX*t*t+bend*Math.sin(Math.PI*t),height*t,leanZ*t*t));
    }
    // Continuous UVs wrap the painted leaf scars around the curved stem.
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
    const fronds=batch(), count=15,spin=between(0,fullCircle);
    for(let i=0;i<count;i++){
      const level=(i+.5)/count,angle=spin+i*2.39996+between(-.15,.15);
      const axis=vector(Math.cos(angle),0,Math.sin(angle)),side=vector(-axis.z,0,axis.x);
      const length=spread*between(.83,1.13)*(1-.38*level**2);
      const rootAngle=-.19+1.69*level+.13*Math.sin(i);
      const sag=.20+.48*(1-level)+between(-.11,.11),curl=between(-.17,.20),width=length*between(.42,.52);
      const isOld=i===0;
      const tint=colour(isOld?choose(['#e7d781','#f8e5a9']):choose(palmLeafTints));
      const rows=16,segments=4;let previous=null;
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
    const foliage=fronds.surface(crown,'雙色羽狀棕櫚葉',true);
    const mat=foliage.material;mat.map=paintedFrond;mat.alphaTest=.41;foliage.receiveShadow=false;
    mat.emissive.setHex(0xb4dabd);mat.emissiveMap=paintedFrond;mat.emissiveIntensity=.24;
    windShadow(foliage);animatedPalms.push([crown,between(0,fullCircle)]);
  }
  palm(-7,3,6.35,.74,.38,3.25);
  palm(-11,.5,7.35,-1.07,.65,3.45);
  palm(14.3,2.5,6.9,1.1,.24,3.35);
  palm(16.45,6.4,4.95,.73,.58,2.55);
  palm(-11.5,-4,6.9,-.22,-.37,2.95);

  const trunksOfPalms=palmBark.surface(forest,'棕櫚樹皮');
  const palmMaterial=trunksOfPalms.material;
  palmMaterial.map=paintedTexture(256,256,(ctx,w,h)=>{
    ctx.fillStyle='#c69a6c';ctx.fillRect(0,0,w,h);
    for(let i=0;i<4;i++){
      const y=12+i*64;
      ctx.fillStyle='#a6755a';
      ctx.beginPath();ctx.moveTo(0,y);
      ctx.bezierCurveTo(w*.31,y-13,w*.70,y+13,w,y);
      ctx.lineTo(w,y+5);ctx.bezierCurveTo(w*.68,y+18,w*.37,y-4,0,y+6);
      ctx.closePath();ctx.fill();
      ctx.strokeStyle='#e9bb83';ctx.lineWidth=3;ctx.beginPath();
      ctx.moveTo(w*.12,y+8);ctx.quadraticCurveTo(w*.27,y+4,w*.47,y+9);ctx.stroke();
    }
  });
  palmMaterial.map.wrapS=palmMaterial.map.wrapT=THREE.RepeatWrapping;
  // Rosettes and paddle leaves grow in distinct clusters under the palms.
  function rosette(x,z,size,tint) {
    const ground = groundHeight(x,z);
    if(ground<.22) return;
    const root=vector(x,ground+.015,z);
    const twist=between(0,fullCircle);
    for(let i=0;i<9;i++) {
      const a=twist+i*2.4;
      const s=vector(-Math.sin(a),0,Math.cos(a));
      const r=size*between(.32,1), h=size*between(.3,.93);
      const end=root.clone().add(vector(Math.cos(a)*r,h,Math.sin(a)*r));
      blade(leaves, root, end, s, size*between(.055,.095), size*.28, tint.clone().multiplyScalar(between(.8,1.13)));
    }
  }
  const groundPlants = ['#66bb64','#8bc763','#64ad60','#25896c','#55aa65'];
  const patches = [[-14,2,2.1],[-12,2.7,2.1],[-6.3,1.5,2.1],[-9,-3,2.8],[-4,-5.6,2.0],[-.6,-6,1.8],
    [1,-8.6,1.5],[13,-4.9,1.8],[14.5,-1,2],[15,3,1.8],[13.7,5.6,1.3],[-14,6,1.2]];
  for(const [cx,cz,r] of patches) {
    for(let i=0;i<8;i++) {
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
      const green=colour(choose(['#248c6a','#61b658','#84c45c','#2b905e','#65b75d']));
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
  bark.surface(forest,'海岸林的樹幹與分枝');

  // Broad, rounded slabs eroded by deep parallel channels. Keep the rock foot
  // below the sand; a distinct wet band follows sea level in world space.
  function rock(x,z,bottom,width,height,depth,rotation) {
    const stone=batch();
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
    breakableGranite(stone.surface(fallbackRocks,'風化花崗岩岬'),cutGranite);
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
      shader.uniforms.rockBrush={value:brushTexture(THREE,'rock')};
      shader.uniforms.paintingDaylight=paintingDaylight;
      shader.vertexShader='varying vec3 coastRockPosition;\n'+shader.vertexShader.replace('#include <worldpos_vertex>',`
        #include <worldpos_vertex>
        vec4 surfacePoint=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          surfacePoint=instanceMatrix*surfacePoint;
        #endif
        coastRockPosition=(modelMatrix*surfacePoint).xyz;`);
      shader.fragmentShader='varying vec3 coastRockPosition; uniform sampler2D rockBrush; uniform float paintingDaylight;\n'+threePaintValues+shader.fragmentShader
        .replace('#include <color_fragment>',`#include <color_fragment>
          float wetBand=1.-smoothstep(.02,.62,coastRockPosition.y+.09*sin(coastRockPosition.x*1.7+coastRockPosition.z*.48));
          diffuseColor.rgb*=mix(vec3(1.18,1.14,1.09),vec3(.46,.54,.50),wetBand);
          float dryStone=smoothstep(.02,.37,coastRockPosition.y);
          vec2 mineralPlane=vec2(coastRockPosition.x+.55*coastRockPosition.z,coastRockPosition.y+.21*coastRockPosition.z);
          vec3 pigment=texture2D(rockBrush,mineralPlane*.64).rgb*vec3(.72,.565,.50);
          diffuseColor.rgb=mix(diffuseColor.rgb,pigment,dryStone);`)
        .replace('#include <normal_fragment_maps>',`vec3 stonePlane=normal;
          #include <normal_fragment_maps>
          normal=normalize(mix(normal,stonePlane,dryStone));`)
        .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
          roughnessFactor=mix(mix(roughnessFactor,.22,wetBand*.86),1.,dryStone);`)
        .replace('#include <opaque_fragment>',`
          vec3 paintedStone=paintLighting(diffuseColor.rgb,reflectedLight.directDiffuse,
            outgoingLight,paintingDaylight);
          float darkFace=1.-smoothstep(.16,.39,dot(reflectedLight.directDiffuse/max(diffuseColor.rgb,vec3(.01)),vec3(.22,.69,.09)));
          // Resolve shaded planes against the open sky and sand even when
          // the primary sunlight is entirely behind the headland.
          vec3 rockNormal=inverseTransformDirection(stonePlane,viewMatrix);
          float bedding=coastRockPosition.y*.70 + mineralPlane.x*.20
            + .14*abs(fract(mineralPlane.x*.54)-.5) + .09*sin(mineralPlane.x*2.);
          float shelf=fract(bedding);
          float grain=.08*sin(mineralPlane.x*2.1+coastRockPosition.z*.64)
            +.07*sin(bedding*7.);
          float facing=dot(rockNormal,normalize(vec3(-.67,.66,.33)))+grain;
          vec3 rockPigment=mix(vec3(.081,.092,.157),vec3(.177,.197,.295),smoothstep(-.13,-.065,facing));
          rockPigment=mix(rockPigment,vec3(.318,.300,.372),smoothstep(.35,.41,facing));
          float skyline=smoothstep(.47,.62,rockNormal.y+grain);
          rockPigment=mix(rockPigment,vec3(.605,.492,.415),skyline);
          float exposedSeam=(1.-smoothstep(.018,.074,shelf))*smoothstep(.10,.46,rockNormal.y+.20);
          rockPigment=mix(rockPigment,vec3(.687,.584,.496),exposedSeam*.61);
          float split=(1.-smoothstep(.026,.066,fract(bedding+.06)))
            *smoothstep(.04,.61,sin(mineralPlane.x*1.94+coastRockPosition.z*.57));
          rockPigment*=1.-.24*split;
          rockPigment*=.92+.08*texture2D(rockBrush,mineralPlane*.64).r;
          paintedStone=mix(paintedStone,rockPigment,darkFace*paintingDaylight);
          float pencil=mineralPlane.x*6.6-mineralPlane.y*10.5;
          float footprint=max(fwidth(pencil),.025);
          float stroke=1.-smoothstep(.075,.075+footprint,abs(fract(pencil)-.5));
          float pencilGroup=smoothstep(.22,.69,sin(mineralPlane.x*4.+mineralPlane.y)*cos(mineralPlane.y*3.));
          paintedStone*=1.-.47*darkFace*stroke*pencilGroup*(1.-smoothstep(.18,.46,footprint))*paintingDaylight;
          outgoingLight=mix(outgoingLight,paintedStone,dryStone);
          #include <opaque_fragment>`);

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
        const asset=models[i];
        for (const [x,z,width,height,depth,yaw] of places) {
          const rock=new THREE.Mesh(asset.geometry,asset.material);
          rock.name='海岸花崗岩';
          rock.position.set(x,groundHeight(x,z)-height*.21,z);
          rock.scale.set(width,height,depth); rock.rotation.y=yaw;
          rock.castShadow=rock.receiveShadow=true;
          breakableGranite(rock,cutGranite);
          group.add(rock);
        }
      }
      // A fallback boulder may already be excavated on a slow connection.
      if (placeholder.children.some(rock=>rock.children.length)) {
        for (const {geometry,material} of models) {
          geometry.dispose();
          for (const texture of new Set([material.map,material.normalMap,material.roughnessMap,material.aoMap])) texture?.dispose();
          material.dispose();
        }
        return;
      }
      forest.add(group); forest.remove(placeholder);
      placeholder.children.forEach(rock=>{rock.geometry.dispose();rock.material.dispose();});
    }catch(error){console.warn('海岸岩石使用地形模型',error);}
  }

  loadRockOutcrops(fallbackRocks);
  return function animateIslandNature(timeSeconds, windStrength, daylight) {
    leafDaylight.value=daylight;windTime.value=timeSeconds;windPower.value=windStrength;
    for(const [crown, phase] of animatedPalms) {
      const wave = timeSeconds*1.08 - crown.position.x*.32 + crown.position.z*.14;
      crown.rotation.z = -windStrength*(.018+.055*Math.sin(wave)+.014*Math.sin(timeSeconds*2.12+phase));
      crown.rotation.x = -windStrength*(.013+.025*Math.sin(wave+.18));
    }
  };
}
