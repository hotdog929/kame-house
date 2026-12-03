import {paintedSurface} from './painted-surface.js';

// Source meshes use metres and the upper-left UV convention of glTF.
const assets = new URL('./groundcover-assets/', import.meta.url);

async function loadPlantShapes(THREE) {
  const response = await fetch(new URL('coastal-plants.glb', assets));
  if (!response.ok) throw new Error('林緣植物模型載入失敗 ' + response.status);
  const file = await response.arrayBuffer();
  const header = new DataView(file);
  const layoutLength = header.getUint32(12, true);
  const layout = JSON.parse(new TextDecoder().decode(new Uint8Array(file, 20, layoutLength)));
  const dataOffset = 28 + layoutLength;
  function attribute(index, components) {
    const accessor = layout.accessors[index];
    const buffer = layout.bufferViews[accessor.bufferView];
    const Type = accessor.componentType === 5123 ? Uint16Array : Float32Array;
    const data = new Type(file, dataOffset + buffer.byteOffset, accessor.count * components);
    return new THREE.BufferAttribute(data, components);
  }
  return layout.meshes.map(mesh => {
    const primitive = mesh.primitives[0], attrs = primitive.attributes;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', attribute(attrs.POSITION, 3));
    geometry.setAttribute('normal', attribute(attrs.NORMAL, 3));
    geometry.setAttribute('uv', attribute(attrs.TEXCOORD_0, 2));
    geometry.setIndex(attribute(primitive.indices, 1));
    geometry.computeBoundingBox();
    return {name:mesh.name, geometry};
  });
}

export function buildGroundcover(THREE, scene, groundHeight) {
  const group = new THREE.Group();
  group.name = '林緣竹芋、蕨類與濱草';
  scene.add(group);
  const time = {value:0}, wind = {value:1};
  const loader = new THREE.TextureLoader();
  let seed = 472143;
  function random() {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function foliageMask(name) {
    const compact=matchMedia('(max-width: 759px), (pointer: coarse)').matches;
    const map=loader.load(new URL((compact?'mobile/':'')+name+'-color.webp',assets).href);
    map.colorSpace=THREE.SRGBColorSpace;
    map.flipY=false;
    map.anisotropy=4;
    return map;
  }
  function bendLeaves(material) {
    const paint=material.onBeforeCompile.bind(material);
    const program=material.customProgramCacheKey();
    material.customProgramCacheKey=()=>program+'-coastal-foliage';
    material.onBeforeCompile = shader => {
      paint(shader);
      if(material.isMeshToonMaterial){
        shader.vertexShader='attribute float bladeHeight; varying float foliageHeight;\n'+shader.vertexShader
          .replace('#include <color_vertex>','#include <color_vertex>\nfoliageHeight=bladeHeight;');
        shader.fragmentShader='varying float foliageHeight;\n'+shader.fragmentShader
          .replace('#include <map_fragment>',`#include <map_fragment>
            // Retain the alpha silhouette; reserve the interior for two pigment values.
            float markings=smoothstep(.10,.13,diffuseColor.g+.18*diffuseColor.r);
            vec3 root=mix(vec3(.041,.202,.113),vec3(.066,.32,.135),markings);
            vec3 tip=mix(vec3(.105,.405,.117),vec3(.33,.59,.123),markings);
            diffuseColor.rgb=mix(root,tip,smoothstep(.12,.89,foliageHeight));`)
          .replace('#include <normal_fragment_begin>',`#include <normal_fragment_begin>
            #ifdef UPRIGHT_GRASS
              normal=normalize(mix(normal,normalize(viewMatrix[1].xyz),.84));
            #endif`);
      }
      shader.uniforms.plantTime = time;
      shader.uniforms.plantWind = wind;
      shader.vertexShader = 'uniform float plantTime, plantWind;\n'+shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vec2 location = instanceMatrix[3].xz;
        vec2 footprint = (instanceMatrix * vec4(position,1.)).xz;
        vec2 direction = vec2(.91,-.41);
        float gust = .57*sin(dot(footprint,direction)*.46-plantTime*1.8)
                   + .23*sin(dot(location,direction)*.29-plantTime*1.09);
        float flutter = sin(plantTime*3.3 + position.y*19. + dot(footprint,vec2(1.6,2.6)));
        vec2 localWind = vec2(dot(normalize(instanceMatrix[0].xz),direction),
                              dot(normalize(instanceMatrix[2].xz),direction));
        float flex = pow(max(0.,position.y),1.36);
        transformed.xz += localWind * flex * plantWind * (.14*gust+.032*flutter);
      `);
    };
  }

  // Each patch has a denser shaded centre and a tapering tongue of grass towards the beach.
  // Entries describe centre, spread, broadleaf/fern/grass counts and the local height multiplier.
  const patches = [
    [-13.9,2.4,1.8, 4,4,4,1.18], [-11.3,4.4,2.0, 2,3,5,1.02], [-8.4,3.8,1.8, 2,2,5,1.04],
    [-5.4,1.2,2.1, 2,3,4,.95], [-2,.4,1.8, 3,3,3,1.06], [.9,1.7,1.0, 2,2,3,.83],
    [1.4,4.25,.85, 1,2,3,.73], [9.5,3.2,1.5, 3,4,5,1.12], [12.0,3.4,1.9, 4,3,5,1.23],
    [14.4,5.2,1.5, 3,2,6,1.08], [13.0,7.3,.95, 0,1,6,.78], [16.8,3.5,1.25, 1,2,5,.96],
    [14.7,-1.6,2.2, 3,4,4,1.08], [9.8,-8.8,1.8, 2,3,2,.93],
    [-7.9,-5.3,2.2, 2,2,3,1.13], [-14.7,-1.0,1.4, 2,2,3,.96]
  ];
  const placements = new Map([['round-leaf',[]],['feather-fern',[]],['coastal-grass',[]]]);
  const coverTypes = [...placements.keys()];
  for (const [x,z,radius,broadleaf,fern,grass,heightFactor] of patches) {
    for (const [kind,count] of [broadleaf,fern,grass].entries()) {
      for (let i=0;i<count;i++) {
        const angle=random()*Math.PI*2;
        const spread=radius*Math.sqrt(random())*(kind===2?1.2:.82);
        const px=x+spread*Math.cos(angle), pz=z+spread*Math.sin(angle)*.74+(kind===2?.50:0);
        const level=groundHeight(px,pz);
        if (level<.50 || (px>1.6 && px<10.2 && pz<2.35 && pz>-7.4)) continue;
        const pathX=3.7+Math.max(0,pz-3.7)*.88;
        if (pz>1.9 && pz<11 && Math.abs(px-pathX)<1.38) continue;
        const height=([.73,.48,.29][kind])*(.70+.60*random())*heightFactor;
        placements.get(coverTypes[kind]).push({x:px,y:level-.035,z:pz,height,yaw:random()*Math.PI*2});
      }
    }
  }

  async function populate() {
    const materials=new Map();
    for (const name of coverTypes) {
      const material=paintedSurface(THREE,'wall',{
        map:foliageMask(name),alphaTest:name==='coastal-grass'?.4:.48,side:THREE.DoubleSide
      });
      if(name==='coastal-grass')material.defines={...material.defines,UPRIGHT_GRASS:1};
      bendLeaves(material);
      materials.set(name,material);
    }
    const shapes=await loadPlantShapes(THREE);
    const transform=new THREE.Object3D();
    for (const name of coverTypes) {
      const material=materials.get(name);
      const variants=shapes.filter(shape=>shape.name===name);
      const plants=placements.get(name);
      for (const [variant,shape] of variants.entries()) {
        const subset=plants.filter((_,i)=>i%variants.length===variant);
        const mesh=new THREE.InstancedMesh(shape.geometry,material,subset.length);
        mesh.name=({'round-leaf':'條紋竹芋','feather-fern':'羽葉蕨叢','coastal-grass':'海岸草叢'})[name];
        const top=shape.geometry.boundingBox.max.y;
        const position=shape.geometry.getAttribute('position');
        const heights=new Float32Array(position.count);
        for(let i=0;i<heights.length;i++)heights[i]=position.getY(i)/top;
        shape.geometry.setAttribute('bladeHeight',new THREE.BufferAttribute(heights,1));
        subset.forEach((plant,index)=>{
          const scale=plant.height/top;
          transform.position.set(plant.x,plant.y,plant.z);
          transform.rotation.set(0,plant.yaw,0);
          transform.scale.setScalar(scale);
          transform.updateMatrix();mesh.setMatrixAt(index,transform.matrix);
          const light=.78+.23*random();
          mesh.setColorAt(index,new THREE.Color().setRGB(light*.96,light,light*(.86+.15*random())));
        });
        mesh.receiveShadow=name!=='coastal-grass';
        mesh.castShadow=mesh.receiveShadow;
        mesh.customDepthMaterial=new THREE.MeshDepthMaterial({
          depthPacking:THREE.RGBADepthPacking,map:material.map,alphaTest:material.alphaTest,side:THREE.DoubleSide
        });
        bendLeaves(mesh.customDepthMaterial);
        mesh.computeBoundingSphere();
        group.add(mesh);
      }
    }
  }
  populate().catch(error=>console.warn('林下植物載入失敗',error));
  return (seconds,strength=1)=>{time.value=seconds;wind.value=strength;};
}
