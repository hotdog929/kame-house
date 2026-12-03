// Positions preserve the source scan’s proportions and per-leaf UV coordinates.
async function readPart(THREE, name, base, flexible) {
  const response = await fetch(new URL(name + '.mesh', base));
  if (!response.ok) throw new Error(name + ' 載入失敗 ' + response.status);
  const data = new DataView(await response.arrayBuffer());
  const count = data.getUint32(0, true);
  const indexCount = data.getUint32(4, true);
  let offset = 8;
  const positions = new Float32Array(count * 3);
  const normals = new Float32Array(count * 3);
  const coordinates = new Float32Array(count * 2);
  const indices = new Uint16Array(indexCount);
  function readHalf(values) {
    for (let i = 0; i < values.length; i++, offset += 2)
      values[i] = THREE.DataUtils.fromHalfFloat(data.getUint16(offset, true));
  }
  readHalf(positions);
  for (let i = 0; i < normals.length; i++, offset++) normals[i] = data.getInt8(offset) / 127;
  readHalf(coordinates);
  for (let i = 0; i < indices.length; i++, offset += 2) indices[i] = data.getUint16(offset, true);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(coordinates, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  const flex = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
    const height = THREE.MathUtils.clamp(y / 3.4, 0, 1);
    flex[i * 2] = flexible * height * height;
    // Leaves and their supporting twigs share the phase of the local wind.
    flex[i * 2 + 1] = x * 2.8 + z * 1.6;
  }
  geometry.setAttribute('leafFlex', new THREE.BufferAttribute(flex, 2));
  return geometry;
}

export async function growCoastalCanopy(THREE, forest, base, trees, groundHeight, photoTexture, windShadow) {
  const bark = new THREE.MeshStandardMaterial({
    map:photoTexture('海岸喬木主幹色彩.webp'), normalMap:photoTexture('海岸喬木樹皮法線.webp',false),
    roughness:.92, normalScale:new THREE.Vector2(.7,.7)
  });
  const twigPhoto=photoTexture('海岸喬木枝條色彩.webp');
  twigPhoto.wrapS=twigPhoto.wrapT=THREE.RepeatWrapping;
  const twigs=new THREE.MeshStandardMaterial({map:twigPhoto,roughness:.94});
  const leafPhoto=photoTexture('海岸闊葉色彩.webp');
  const leaf=new THREE.MeshStandardMaterial({
    map:leafPhoto, normalMap:photoTexture('海岸闊葉法線.webp',false),
    normalScale:new THREE.Vector2(.42,.42), alphaTest:.34, side:THREE.DoubleSide,
    roughness:.72, emissive:0x727257, emissiveMap:leafPhoto, emissiveIntensity:.38
  });
  const parts=[['海岸喬木主幹',bark,.022],['海岸喬木枝條',twigs,.075],['海岸喬木葉片',leaf,.119]];
  const meshes=await Promise.all(parts.map(async ([name,material,flexible])=>{
    const geometry=await readPart(THREE,name,base,flexible);
    const mesh=new THREE.InstancedMesh(geometry,material,trees.length);
    const transform=new THREE.Object3D();
    for(const [i,[x,z,height,radius]] of trees.entries()){
      const angle=(i*2.39996+.22*Math.sin(z))*Math.PI;
      transform.position.set(x,groundHeight(x,z)-.09,z);
      transform.rotation.set(.025*Math.sin(i*1.71),angle,.026*Math.cos(i*1.13));
      transform.scale.set(radius*.67,height/3.34,radius*(.60+.08*Math.cos(i)));
      transform.updateMatrix();mesh.setMatrixAt(i,transform.matrix);
      mesh.setColorAt(i,new THREE.Color().setRGB(.90+.08*Math.sin(i*.87),.93+.05*Math.cos(i*1.2),.85+.07*Math.sin(z*.5)));
    }
    mesh.name=name;mesh.castShadow=mesh.receiveShadow=true;windShadow(mesh);
    return mesh;
  }));
  forest.add(...meshes);
}
