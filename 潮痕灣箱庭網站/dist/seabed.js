import {brushTexture, paintingDaylight, threePaintValues} from './painted-surface.js';

// Each relief image stores the matching scan's tangent normal X/Y and roughness in RGB.
const scans = new Map();
const compactTextures = matchMedia('(pointer:coarse)').matches && Math.min(screen.width, screen.height) < 900;

function scan(THREE, name) {
  if (!scans.has(name)) {
    const folder = compactTextures ? './seabed-assets/mobile/' : './seabed-assets/';
    const texture = new THREE.TextureLoader().load(new URL(folder + name + '.webp', import.meta.url).href);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.anisotropy = 8;
    texture.colorSpace = name.endsWith('-color') ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    scans.set(name, texture);
  }
  return scans.get(name);
}

export function limestoneSurfaces(THREE) {
  return {map: scan(THREE, 'submerged-limestone-color'), relief: scan(THREE, 'submerged-limestone-relief')};
}

export function detailTerrain(THREE, material) {
  const textures = {
    groundPaint: {value: brushTexture(THREE, 'ground')},
    paintingDaylight,
    drySand: {value: scan(THREE, 'dry-beach-sand-color')},
    sandSurface: {value: scan(THREE, 'dry-beach-sand-relief')},
    shellBank: {value: scan(THREE, 'tideline-coral-gravel-color')},
    shellSurface: {value: scan(THREE, 'tideline-coral-gravel-relief')},
    leafLitter: {value: scan(THREE, 'leaf-litter-ground-color')},
    litterSurface: {value: scan(THREE, 'leaf-litter-ground-relief')}
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, textures);
    shader.vertexShader = 'attribute vec2 shoreProfile; varying vec2 shoreline; varying vec3 terrainPoint;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n shoreline=shoreProfile; terrainPoint=position;');
    shader.fragmentShader = `
      uniform float paintingDaylight; uniform sampler2D groundPaint;
      ${threePaintValues}
      varying vec2 shoreline;
      varying vec3 terrainPoint;
      uniform sampler2D drySand, sandSurface, shellBank, shellSurface, leafLitter, litterSurface;
      float landHash(vec2 p){
        vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
        h+=dot(h,h.yzx+33.33);
        return fract((h.x+h.y)*h.z);
      }
      float landNoise(vec2 p){
        vec2 i=floor(p),s=fract(p);s=s*s*(3.-2.*s);
        return mix(mix(landHash(i),landHash(i+vec2(1,0)),s.x),mix(landHash(i+vec2(0,1)),landHash(i+1.),s.x),s.y);
      }
      struct GroundSample {vec3 color;vec2 slope;float roughness;};
      // Sample independent rotated patches at matching colour and relief coordinates.
      // Long irregular regions have one orientation. Only the contact zones blend.
      GroundSample scanGround(sampler2D photo,sampler2D relief,vec2 p,float metresPerTile,float turn,float seed){
        mat2 a=mat2(cos(turn),sin(turn),-sin(turn),cos(turn));
        mat2 b=mat2(cos(turn+1.93),sin(turn+1.93),-sin(turn+1.93),cos(turn+1.93));
        vec2 patchCoords=p*.34+seed;
        float blend=smoothstep(.35,.65,landNoise(patchCoords)+.12*(landNoise(patchCoords*2.8)-.5));
        vec2 first=a*p/metresPerTile+vec2(.17,.34)*seed;
        vec2 second=b*p/(metresPerTile*1.13)+vec2(.29,.73)*seed;
        vec3 c1=texture2D(photo,first).rgb,c2=texture2D(photo,second).rgb;
        vec3 r1=texture2D(relief,first).rgb,r2=texture2D(relief,second).rgb;
        GroundSample surface;
        surface.color=mix(c1,c2,blend);
        surface.slope=mix((r1.rg*2.-1.)*a,(r2.rg*2.-1.)*b,blend);
        surface.roughness=mix(r1.b,r2.b,blend);
        return surface;
      }
    ` + shader.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
      vec2 p=terrainPoint.xz;
      float metresInland=shoreline.x;
      float broad=landNoise(p*.28), medium=landNoise(p*1.13), speck=landNoise(p*5.7);
      float boundary=shoreline.y+1.5*(broad-.5)+.63*(medium-.5)+.15*(speck-.5);
      float greenFloor=smoothstep(-.62,.75,boundary);
      float moisture=1.-smoothstep(.64,2.00,metresInland+(.5-broad)*.7+(.5-medium)*.26);
      float drift=metresInland-(2.1+.62*sin(p.x*.25+p.y*.14)+.72*(broad-.5)+.36*(medium-.5));
      float driftline=(1.-smoothstep(.02,.32,abs(drift)))*smoothstep(.21,.56,medium+.28*(speck-.5));
      float shellPockets=smoothstep(.49,.79,broad+.28*(medium-.5));
      float intertidal=smoothstep(-1.7,-.15,metresInland)*(1.-smoothstep(3.7,5.4,metresInland));
      float shellCover=clamp(.83*driftline+.59*shellPockets*intertidal+.32*(1.-smoothstep(.22,1.35,abs(boundary))),0.,.98);

      float dry=smoothstep(.04,.42,terrainPoint.y);
      vec3 landColor=vec3(0.);
      vec2 groundSlope=vec2(0.);
      float groundRoughness=1.;
      if(dry<1.) {
      GroundSample sand=scanGround(drySand,sandSurface,p,2.25,.37,1.);
      vec3 sandTone=mix(vec3(1.67,1.83,2.30),vec3(.76,.88,1.15),moisture);
      landColor=sand.color*sandTone;
      groundSlope=sand.slope*mix(1.12,.64,moisture);
      groundRoughness=mix(sand.roughness*.94,.19+.13*medium,moisture);
      if(shellCover>.002){
        GroundSample gravel=scanGround(shellBank,shellSurface,p,2.35,-.75,5.);
        landColor=mix(landColor,gravel.color*mix(vec3(1.79,1.69,1.54),vec3(.96,1.01,1.05),moisture),shellCover);
        groundSlope=mix(groundSlope,gravel.slope*1.08,shellCover);
        groundRoughness=mix(groundRoughness,gravel.roughness*(1.-.42*moisture),shellCover);
      }
      if(greenFloor>.001){
        GroundSample litter=scanGround(leafLitter,litterSurface,p,2.0,.19,9.);
        vec3 forestColor=litter.color*vec3(.76,1.04,.74);
        landColor=mix(landColor,forestColor,greenFloor);
        groundSlope=mix(groundSlope,litter.slope*.82,greenFloor);
        groundRoughness=mix(groundRoughness,litter.roughness,greenFloor);
      }
      // Sheltered, submerged sand carries pale cross-current ridges below the strand line.
      float bed=1.-smoothstep(-.18,.03,terrainPoint.y);
      float ridgePhase=p.x*12.2+p.y*4.52+.82*sin(p.x*.6-p.y*.88)+1.7*(broad-.5);
      landColor*=mix(vec3(1.),vec3(1.65,1.82,1.94),bed);
      landColor*=1.+.05*bed*cos(ridgePhase)+.10*(broad-.5)-.13*driftline;
      groundSlope+=vec2(.057,.021)*sin(ridgePhase)*bed;
      }
      if(dry>0.) {
        vec2 strokeUV=p*vec2(.37,.46);
        float strokes=texture2D(groundPaint,strokeUV).r;
        float wash=smoothstep(.41,.46,broad+.14*(medium-.5));
        vec3 shorePaint=mix(vec3(.88,.61,.32),vec3(1.,.79,.46),.35+.47*wash);
        vec3 leaves=mix(vec3(.22,.45,.105),vec3(.43,.61,.125),wash);
        // Sparse crescent-shaped strokes follow the strand, painted in world space.
        vec2 sweep=mat2(.965,.26,-.26,.965)*p*vec2(1.3,2.2);
        sweep.x+=floor(sweep.y)*.43;
        vec2 cell=floor(sweep), local=fract(sweep)-.5;
        float choice=landHash(cell+17.);
        float offset=(landHash(cell-11.)-.5)*.32;
        float ridge=.09*local.x+.36*local.x*local.x+offset;
        float stroke=(1.-smoothstep(.017,.055,abs(local.y-ridge)))*
          (1.-smoothstep(.22,.41,abs(local.x)))*smoothstep(.67,.81,choice);
        shorePaint*=1.-.19*stroke;
        shorePaint+=vec3(.10,.085,.049)*stroke*smoothstep(.0,.16,local.x);
        float turf=smoothstep(-.18,.24,boundary+.25*(medium-.5));
        landColor=mix(landColor,mix(shorePaint,leaves,turf)*(.76+.25*strokes),dry);
        groundSlope*=1.-dry;
        groundRoughness=mix(groundRoughness,.99,dry);
      }
      diffuseColor.rgb=landColor;`)
      .replace('#include <opaque_fragment>', `outgoingLight=mix(outgoingLight,
        paintLighting(diffuseColor.rgb,reflectedLight.directDiffuse,outgoingLight,paintingDaylight),dry);
        #include <opaque_fragment>`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=clamp(groundRoughness,.11,1.);')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal=normalize(normal+mat3(viewMatrix)*vec3(groundSlope.x,0.,groundSlope.y));`);
  };
}

function randomSource(seed) {
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
}

export function buildSeabed(THREE,scene,groundHeight,shoreDistance) {
  const random=randomSource(21651);
  const fromTo=(a,b)=>a+(b-a)*random();
  const bottom=new THREE.Group();
  bottom.name='潛水區的礁岩與海草';
  scene.add(bottom);

  const stone=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.82});
  const {map:albedo,relief}=limestoneSurfaces(THREE);
  stone.onBeforeCompile=shader=>{
    shader.uniforms.reefPhoto={value:albedo};shader.uniforms.reefRelief={value:relief};
    shader.vertexShader='varying vec3 reefPoint;varying vec3 reefAxis;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      mat3 reefAxes=mat3(instanceMatrix);
      vec3 length2=vec3(dot(reefAxes[0],reefAxes[0]),dot(reefAxes[1],reefAxes[1]),dot(reefAxes[2],reefAxes[2]));
      reefPoint=(instanceMatrix*vec4(position,1.)).xyz;reefAxis=normalize(reefAxes*(objectNormal/length2));`);
    shader.fragmentShader='varying vec3 reefPoint; varying vec3 reefAxis; uniform sampler2D reefPhoto,reefRelief;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 rockWeights=pow(abs(normalize(reefAxis)),vec3(3.));
      rockWeights/=max(.001,rockWeights.x+rockWeights.y+rockWeights.z);
      vec2 rockTop=reefPoint.xz*.63,rockFront=reefPoint.xy*.63,rockSide=reefPoint.zy*.63;
      vec3 weathering=texture2D(reefPhoto,rockTop).rgb*rockWeights.y+texture2D(reefPhoto,rockFront).rgb*rockWeights.z+texture2D(reefPhoto,rockSide).rgb*rockWeights.x;
      vec3 upper=texture2D(reefRelief,rockTop).rgb,front=texture2D(reefRelief,rockFront).rgb,side=texture2D(reefRelief,rockSide).rgb;
      vec2 t=upper.rg*2.-1.,f=front.rg*2.-1.,s=side.rg*2.-1.;
      vec3 reliefSlope=rockWeights.y*vec3(t.x,0.,t.y)+rockWeights.z*vec3(f.x,f.y,0.)+rockWeights.x*vec3(0.,s.y,s.x);
      float rockRoughness=dot(vec3(side.b,upper.b,front.b),rockWeights);
      diffuseColor.rgb*=clamp(weathering/vec3(.4,.34,.275),.11,2.9);
      diffuseColor.rgb*=mix(vec3(.54,.66,.49),vec3(1.05,1.04,.99),smoothstep(-.35,.99,reefAxis.y));`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor=clamp(rockRoughness*.86,.19,.93);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        normal=normalize(normal+.88*mat3(viewMatrix)*reliefSlope);`);
  };
  const deposits=[[-17,14,2.6],[-11,12.6,2.3],[-5,13,1.55],[1,18.5,2.1],[5.2,14.4,1.2],
    [6.3,18.4,1.5],[13.7,16.5,2.2],[19,13.7,1.9],[21,6.4,1.4],[-22,-6,1.9],[-19,-13,1.8],[9,-16,1.4]];
  const obstacles=[];
  const reefShapes=Array.from({length:5},()=>[]);
  const rockPalette=['#898877','#6b7163','#8b907a','#9b9782','#b6ac91','#828578','#ad9c7e','#666956'];
  function placeRock(x,z,radius){
    const y=groundHeight(x,z);
    if (y>-.14 || shoreDistance(x,z)>-.4) return;
    // A rock can break the surface near the headland; keep the dock's swimming channel submerged.
    const rise=Math.min(radius*fromTo(.48,.87),Math.max(.10,-y*.92));
    const group=Math.floor(random()*reefShapes.length);
    reefShapes[group].push({x,z,y:y+rise*.23,radius,rise,turn:fromTo(0,Math.PI*2),width:fromTo(.55,1.05),tint:rockPalette[Math.floor(random()*rockPalette.length)]});
  }
  for(const [cx,cz,spread] of deposits){
    const grade=fromTo(.54,1);
    placeRock(cx,cz,spread*grade*.71);
    for(let i=0;i<6;i++){
      const a=fromTo(0,Math.PI*2),r=fromTo(.28,1)*spread;
      placeRock(cx+Math.cos(a)*r,cz+Math.sin(a)*r*.72,fromTo(.25,.62)*spread*grade);
    }
    for(let i=0;i<18;i++){
      const a=fromTo(0,Math.PI*2),r=fromTo(.8,1.75)*spread;
      placeRock(cx+Math.cos(a)*r,cz+Math.sin(a)*r*.72,fromTo(.055,.21)*spread*grade);
    }
  }
  const dummy=new THREE.Object3D(),rockColour=new THREE.Color();
  reefShapes.forEach((instances,shapeIndex)=>{
    if(!instances.length)return;
    const geo=new THREE.SphereGeometry(1,20,12),p=geo.attributes.position;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
      const groove=.086*Math.sin(4.6*x+1.1*y+shapeIndex)*Math.cos(4*z+1.6*y);
      const ridge=.062*Math.sin(8.2*x+5.4*z+3.2*y+shapeIndex)+.025*Math.cos(13*x-12*z+4*y);
      const broad=.93+groove+ridge+.09*x*z;
      p.setXYZ(i,x*broad+.09*y*z,Math.sign(y)*Math.pow(Math.abs(y),.69)*broad,z*broad);
    }
    geo.computeVertexNormals();geo.computeBoundingBox();
    const batch=new THREE.InstancedMesh(geo,stone,instances.length);
    instances.forEach((rock,i)=>{
      dummy.position.set(rock.x,rock.y,rock.z);
      dummy.rotation.set(.07*Math.sin(rock.turn),rock.turn,.09*Math.cos(rock.turn));
      dummy.scale.set(rock.radius,rock.rise,rock.radius*rock.width);
      dummy.updateMatrix();
      obstacles.push(geo.boundingBox.clone().applyMatrix4(dummy.matrix));
      batch.setMatrixAt(i,dummy.matrix);batch.setColorAt(i,rockColour.set(rock.tint));
    });
    batch.name='浸水石灰岩與碎礁';batch.castShadow=batch.receiveShadow=true;bottom.add(batch);
  });

  // Low branching colonies grow outward from single holdfasts in the sheltered lagoon.
  // Short, pale terminal branches break up the silhouette when seen through refracting water.
  const reefBranches=[],reefColours=[],reefIndices=[];
  const upright=new THREE.Vector3(0,1,0),horizontal=new THREE.Vector3(1,0,0);
  function coralBranch(start,end,baseWidth,tipWidth,baseTint,tipTint){
    const axis=end.clone().sub(start).normalize();
    const side=new THREE.Vector3().crossVectors(axis,Math.abs(axis.y)>.95?horizontal:upright).normalize();
    const across=new THREE.Vector3().crossVectors(axis,side);
    const offset=reefBranches.length/3,segments=7;
    for(let level=0;level<4;level++){
      const step=[0,.7,.94,1][level];
      const centre=start.clone().lerp(end,step);
      const tint=baseTint.clone().lerp(tipTint,step*step);
      const width=[baseWidth,baseWidth*.32+tipWidth*.68,tipWidth,tipWidth*.16][level];
      for(let j=0;j<segments;j++){
        const a=2*Math.PI*j/segments;
        const vertex=centre.clone().addScaledVector(side,width*Math.cos(a)).addScaledVector(across,width*Math.sin(a));
        reefBranches.push(vertex.x,vertex.y,vertex.z);
        reefColours.push(tint.r,tint.g,tint.b);
        if(level<3){
          const left=offset+level*segments+j,right=offset+level*segments+(j+1)%segments;
          reefIndices.push(left,right,left+segments,right,right+segments,left+segments);
        }
      }
    }
  }
  function addColony(x,z,size){
    const y=groundHeight(x,z);
    if(y>-.54)return;
    const firstVertex=reefBranches.length;
    const base=new THREE.Vector3(x,y-.015,z);
    const tint=new THREE.Color(random()>.5?'#998976':'#807b68');
    const tip=new THREE.Color(random()>.5?'#c3b99c':'#b4a4a6');
    const rays=13+Math.floor(random()*6);
    for(let n=0;n<rays;n++){
      const angle=2*Math.PI*(n+random()*.65)/rays;
      const radial=new THREE.Vector3(Math.cos(angle),0,Math.sin(angle));
      const tangent=new THREE.Vector3(-Math.sin(angle),0,Math.cos(angle));
      const crown=size*fromTo(.24,.63);
      const knee=base.clone().addScaledVector(radial,crown*.48).addScaledVector(upright,size*fromTo(.07,.15));
      const outer=knee.clone().addScaledVector(radial,crown*.55).addScaledVector(upright,size*fromTo(.09,.19));
      coralBranch(base,knee,size*.047,size*.039,tint,tint);
      coralBranch(knee,outer,size*.039,size*.024,tint,tint);
      for(let j=0;j<4;j++){
        const root=knee.clone().lerp(outer,j/3);
        const bud=root.clone().addScaledVector(tangent,size*(j%2?-.10:.09)).addScaledVector(radial,size*.06).addScaledVector(upright,size*fromTo(.12,.22));
        coralBranch(root,bud,size*fromTo(.022,.035),size*.016,tint,tip);
      }
    }
    const bounds=new THREE.Box3(), point=new THREE.Vector3();
    for(let i=firstVertex;i<reefBranches.length;i+=3) bounds.expandByPoint(point.fromArray(reefBranches,i));
    obstacles.push(bounds);
  }
  for(const [x,z,size] of [[-10.2,13.8,1.32],[-9.25,13.2,.76],[-6.5,13.8,1.04],[2.7,17.3,1.37],[4.05,17.7,.69],[5.7,20.4,1.13],[13.2,18.7,1.26],[17.9,15.1,.84],[-19,16.1,1.18]])addColony(x,z,size);
  const coralGeometry=new THREE.BufferGeometry();
  coralGeometry.setAttribute('position',new THREE.Float32BufferAttribute(reefBranches,3));
  coralGeometry.setAttribute('color',new THREE.Float32BufferAttribute(reefColours,3));
  coralGeometry.setIndex(reefIndices);coralGeometry.computeVertexNormals();
  const coralMaterial=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.84});
  coralMaterial.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 coralPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncoralPoint=position;');
    shader.fragmentShader='varying vec3 coralPoint;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      // A damped pore field keeps the calyxes distinct near the camera without distant shimmer.
      vec2 field=vec2(coralPoint.x+.41*coralPoint.z,coralPoint.y+.61*coralPoint.z)*91.;
      field.x+=.5*mod(floor(field.y),2.);
      vec2 cell=fract(field)-.5;
      float pore=length(cell);
      float visibleDetail=1.-smoothstep(.24,.89,max(length(dFdx(field)),length(dFdy(field))));
      float rim=(1.-smoothstep(.045,.12,abs(pore-.28)))*visibleDetail;
      float centre=(1.-smoothstep(.08,.235,pore))*visibleDetail;
      diffuseColor.rgb*=1.+rim*.23-centre*.49;`);
  };
  const coral=new THREE.Mesh(coralGeometry,coralMaterial);
  coral.name='淺礁的枝狀珊瑚';coral.castShadow=coral.receiveShadow=true;bottom.add(coral);

  const positions=[],colours=[],indices=[],flex=[],bladeUV=[];
  const leafBase=new THREE.Color(),leafTip=new THREE.Color(),shade=new THREE.Color();
  function seagrass(x,z,scale) {
    const y=groundHeight(x,z);
    if(y>-.32 || shoreDistance(x,z)>-1.2)return;
    const n=Math.floor(fromTo(4,8));
    for(let b=0;b<n;b++){
      const a=fromTo(0,Math.PI*2),dx=Math.cos(a),dz=Math.sin(a);
      const height=Math.min(fromTo(.18,.55)*scale,-y*.75);
      const width=fromTo(.009,.022)*scale;
      const bend=height*fromTo(.26,.78);
      leafBase.setRGB(.034,.048,.019);leafTip.setRGB(fromTo(.105,.19),fromTo(.14,.23),fromTo(.048,.081));
      const start=positions.length/3;
      for(let j=0;j<=4;j++){
        const u=j/4,s=u*u,half=width*(.75+.32*Math.sin(u*Math.PI))*(1-.94*u**3);
        const cx=x+dx*bend*s+.085*scale*s,cz=z+dz*bend*s;
        shade.copy(leafBase).lerp(leafTip,u);
        for(const side of [-1,1]){
          positions.push(cx+side*dz*half,y+height*u-.063*s,cz-side*dx*half);
          colours.push(shade.r,shade.g,shade.b);flex.push(s*scale);bladeUV.push(side*.5+.5,u);
        }
        if(j){const k=start+(j-1)*2;indices.push(k,k+1,k+2,k+2,k+1,k+3);}
      }
    }
  }
  // Irregular meadows follow the outside of the reefs. The channel between the jetty piles remains open.
  for(const [cx,cz,r] of [[-14.4,14.3,2.2],[-8.7,12.3,2.4],[-4,12.1,2.6],[3.2,16.6,1.6],[7.1,17.3,1.4],[14.8,16.4,2.5],[19.6,11.8,2.2],[-20,13.5,1.2]]){
    for(let j=0;j<Math.round(r*16);j++){
      const a=fromTo(0,Math.PI*2),d=Math.sqrt(random())*r;
      seagrass(cx+Math.cos(a)*d,cz+Math.sin(a)*d*.78,fromTo(.64,1.35));
    }
  }
  const grassGeometry=new THREE.BufferGeometry();
  grassGeometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  grassGeometry.setAttribute('color',new THREE.Float32BufferAttribute(colours,3));
  grassGeometry.setAttribute('uv',new THREE.Float32BufferAttribute(bladeUV,2));
  grassGeometry.setAttribute('bladeFlex',new THREE.Float32BufferAttribute(flex,1));
  grassGeometry.setIndex(indices);grassGeometry.computeVertexNormals();
  const plants=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.78});
  const currentTime={value:0};
  plants.onBeforeCompile=s=>{
    s.uniforms.currentTime=currentTime;
    s.vertexShader='attribute float bladeFlex; uniform float currentTime; varying vec2 bladeCoord;\n'+s.vertexShader.replace(
      '#include <begin_vertex>',`#include <begin_vertex>
      bladeCoord=uv;
      float drift=sin(currentTime*1.2+position.x*.66+position.z*.36)+.42*sin(currentTime*.82-position.z*.71);
      transformed.xz+=vec2(.059,.025)*bladeFlex*drift;`);
    s.fragmentShader='varying vec2 bladeCoord;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      float midrib=1.-smoothstep(.018,.105,abs(bladeCoord.x-.50));
      float flecks=sin(bladeCoord.x*48.+.9*sin(bladeCoord.y*9.));
      diffuseColor.rgb*=.86+.16*flecks+.43*midrib;
      diffuseColor.rgb+=vec3(.038,.025,.005)*smoothstep(.65,.99,bladeCoord.y);`);
  };
  const meadow=new THREE.Mesh(grassGeometry,plants);meadow.name='灣內海草床';meadow.receiveShadow=true;bottom.add(meadow);
  // Include the tail length so a fish can turn beside a rock without clipping it.
  const obstaclesNearSurface=obstacles.filter(box=>box.max.y>-1.35);
  function swimmingFloor(x,z) {
    let height=groundHeight(x,z);
    for(const {min,max} of obstaclesNearSurface){
      if(x>=min.x-.40 && x<=max.x+.40 && z>=min.z-.40 && z<=max.z+.40)
        height=Math.max(height,max.y);
    }
    return height;
  }
  return {swimmingFloor, animate(time){currentTime.value=time;}};
}
