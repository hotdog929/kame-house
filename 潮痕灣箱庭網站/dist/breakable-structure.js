import * as T from 'three';

// Instance batches keep a contiguous live prefix. Both rendering and raycasting
// read count, so an opening remains open to the next shot as well as to light.
export function breakableInstances(mesh, material) {
  const originalCount = mesh.count;
  if (!mesh.boundingSphere) mesh.computeBoundingSphere();
  const originalMatrices = mesh.instanceMatrix.array.slice();
  const originalColors = mesh.instanceColor?.array.slice();
  const bounds = new T.Box3(), blast = new T.Sphere(), matrix = new T.Matrix4();
  mesh.geometry.computeBoundingBox();
  mesh.userData.debrisMaterial = material;
  mesh.userData.energyImpact = (point, radius) => {
    blast.set(point, radius);
    let changed = false;
    for (let i = mesh.count - 1; i >= 0; i--) {
      mesh.getMatrixAt(i, matrix);
      matrix.premultiply(mesh.matrixWorld);
      bounds.copy(mesh.geometry.boundingBox).applyMatrix4(matrix);
      if (!bounds.intersectsSphere(blast)) continue;
      const last = --mesh.count;
      mesh.instanceMatrix.array.copyWithin(i * 16, last * 16, last * 16 + 16);
      mesh.instanceColor?.array.copyWithin(i * 3, last * 3, last * 3 + 3);
      changed = true;
    }
    if (changed) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
    return changed;
  };
  mesh.userData.restoreEnergyDamage = () => {
    if (mesh.count === originalCount) return;
    mesh.count = originalCount;
    mesh.instanceMatrix.array.set(originalMatrices);
    mesh.instanceMatrix.needsUpdate = true;
    if (originalColors) {
      mesh.instanceColor.array.set(originalColors);
      mesh.instanceColor.needsUpdate = true;
    }
  };
}

export function breakableSurface(mesh, material) {
  const geometry = mesh.geometry;
  geometry.computeBoundingBox();
  const original = geometry.index?.array.slice();
  if (!original) return;
  const positions = geometry.attributes.position, bounds = new T.Box3(), blast = new T.Sphere();
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3();
  const triangle = new T.Triangle(a, b, c), closest = new T.Vector3();
  mesh.userData.debrisMaterial = material;
  mesh.userData.energyImpact = (point, radius) => {
    if (!bounds.copy(geometry.boundingBox).applyMatrix4(mesh.matrixWorld).intersectsSphere(blast.set(point, radius))) return false;
    const indices = geometry.index.array;
    const count = Math.min(indices.length, geometry.drawRange.count);
    let remaining = 0;
    for (let i = 0; i < count; i += 3) {
      a.fromBufferAttribute(positions, indices[i]).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(positions, indices[i + 1]).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(positions, indices[i + 2]).applyMatrix4(mesh.matrixWorld);
      triangle.closestPointToPoint(point, closest);
      if (closest.distanceToSquared(point) > radius * radius) {
        indices.copyWithin(remaining,i,i+3);
        remaining += 3;
      }
    }
    if (remaining === count) return false;
    geometry.setDrawRange(0,remaining);
    geometry.index.needsUpdate = true;
    return true;
  };
  mesh.userData.restoreEnergyDamage = () => {
    if (!Number.isFinite(geometry.drawRange.count)) return;
    geometry.index.array.set(original);
    geometry.setDrawRange(0,Infinity);
    geometry.index.needsUpdate = true;
  };
}

const faces = [
  [[1,0,0], [[1,0,0],[1,1,0],[1,1,1],[1,0,1]]],
  [[-1,0,0], [[0,0,1],[0,1,1],[0,1,0],[0,0,0]]],
  [[0,1,0], [[0,1,1],[1,1,1],[1,1,0],[0,1,0]]],
  [[0,-1,0], [[0,0,0],[1,0,0],[1,0,1],[0,0,1]]],
  [[0,0,1], [[1,0,1],[1,1,1],[0,1,1],[0,0,1]]],
  [[0,0,-1], [[0,0,0],[0,1,0],[1,1,0],[1,0,0]]]
];

// Keep the original scanned skin on intact cells. New faces are generated only
// at the boundary between excavated and solid cells, including inside tunnels.
function graniteCells(mesh, geometry) {
  const bounds = geometry.boundingBox, size = bounds.getSize(new T.Vector3());
  const scale = mesh.getWorldScale(new T.Vector3());
  const nx = Math.max(2, Math.ceil(size.x * scale.x / .34));
  const ny = Math.max(2, Math.ceil(size.y * scale.y / .34));
  const nz = Math.max(2, Math.ceil(size.z * scale.z / .34));
  const step = size.divide(new T.Vector3(nx, ny, nz));
  const cell = (x,y,z) => x + nx * (z + nz * y);
  const occupied = new Uint8Array(nx * ny * nz), removed = new Uint8Array(occupied.length);
  const ceiling = new Float32Array(nx*nz).fill(-Infinity);
  const vertices = geometry.attributes.position, indices = geometry.index.array;
  const shell = new Uint32Array(indices.length / 3);
  const a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(), center = new T.Vector3();
  for (let i=0; i<indices.length; i+=3) {
    a.fromBufferAttribute(vertices, indices[i]).sub(bounds.min).divide(step);
    b.fromBufferAttribute(vertices, indices[i+1]).sub(bounds.min).divide(step);
    c.fromBufferAttribute(vertices, indices[i+2]).sub(bounds.min).divide(step);
    center.copy(a).add(b).add(c).multiplyScalar(1/3).floor();
    const id = cell(T.MathUtils.clamp(center.x,0,nx-1), T.MathUtils.clamp(center.y,0,ny-1), T.MathUtils.clamp(center.z,0,nz-1));
    shell[i/3] = id; occupied[id] = 1;
    const bx=b.x-a.x, bz=b.z-a.z, cx=c.x-a.x, cz=c.z-a.z, det=bx*cz-bz*cx;
    if (Math.abs(det)<1e-8) continue;
    for (let z=Math.max(0,Math.ceil(Math.min(a.z,b.z,c.z)-.5)); z<Math.min(nz,Math.max(a.z,b.z,c.z)+.5); z++) {
      for (let x=Math.max(0,Math.ceil(Math.min(a.x,b.x,c.x)-.5)); x<Math.min(nx,Math.max(a.x,b.x,c.x)+.5); x++) {
        const px=x+.5-a.x, pz=z+.5-a.z, u=(px*cz-pz*cx)/det, v=(bx*pz-bz*px)/det;
        if (u<0 || v<0 || u+v>1) continue;
        const y=a.y+u*(b.y-a.y)+v*(c.y-a.y), column=x+nx*z;
        ceiling[column]=Math.max(ceiling[column],y);
      }
    }
  }
  for (let z=0; z<nz; z++) for (let x=0; x<nx; x++) {
    const column=x+nx*z;
    // The coastal scans have open undersides below the sand. Fill the core
    // down to the base of each photographed column to give them real depth.
    for (let y=0; y<Math.min(ny,ceiling[column]+.5); y++) occupied[cell(x,y,z)] = 1;
  }
  return {nx,ny,nz,step,cell,occupied,removed,shell};
}

export function breakableGranite(mesh, cutMaterial) {
  const original = mesh.geometry;
  original.computeBoundingBox();
  const bounds = new T.Box3(), blast = new T.Sphere(), center = new T.Vector3();
  let grid, interior, damagedSkin;
  mesh.userData.debrisMaterial = 'stone';
  mesh.userData.energyImpact = (point, radius) => {
    if (!bounds.copy(original.boundingBox).applyMatrix4(mesh.matrixWorld).intersectsSphere(blast.set(point,radius))) return false;
    grid ??= graniteCells(mesh, original);
    const {nx,ny,nz,step,cell,occupied,removed,shell} = grid, min=original.boundingBox.min;
    let changed = false;
    for (let y=0;y<ny;y++) for (let z=0;z<nz;z++) for (let x=0;x<nx;x++) {
      const id=cell(x,y,z);
      if (!occupied[id] || removed[id]) continue;
      center.set(x+.5,y+.5,z+.5).multiply(step).add(min).applyMatrix4(mesh.matrixWorld);
      if (center.distanceToSquared(point) > radius*radius) continue;
      removed[id]=1; changed=true;
    }
    if (!changed) return false;
    if (!damagedSkin) {
      damagedSkin = original.clone();
      mesh.geometry=damagedSkin;
      interior=new T.Mesh(new T.BufferGeometry(),cutMaterial);
      interior.name='花崗岩破口內壁';
      interior.castShadow=interior.receiveShadow=true;
      // The same damage handler on the freshly exposed interior enables deeper shots.
      interior.userData.debrisMaterial='stone';
      interior.userData.energyImpact=mesh.userData.energyImpact;
      mesh.add(interior);
    }
    const keep=[], indices=original.index.array;
    for (let triangle=0;triangle<shell.length;triangle++) if (!removed[shell[triangle]]) {
      const i=3*triangle; keep.push(indices[i],indices[i+1],indices[i+2]);
    }
    damagedSkin.index.array.set(keep);
    damagedSkin.setDrawRange(0,keep.length);
    damagedSkin.index.needsUpdate=true;
    const positions=[], normals=[], colors=[], faceIndices=[];
    for (let y=0;y<ny;y++) for (let z=0;z<nz;z++) for (let x=0;x<nx;x++) {
      const id=cell(x,y,z);
      if (!occupied[id] || removed[id]) continue;
      for (const [normal,corners] of faces) {
        const X=x+normal[0], Y=y+normal[1], Z=z+normal[2];
        if (X<0 || X>=nx || Y<0 || Y>=ny || Z<0 || Z>=nz || !removed[cell(X,Y,Z)]) continue;
        const offset=positions.length/3, shade=.73+.19*Math.abs(Math.sin(id*4.79));
        for (const corner of corners) {
          positions.push(min.x+(x+corner[0])*step.x,min.y+(y+corner[1])*step.y,min.z+(z+corner[2])*step.z);
          normals.push(...normal); colors.push(shade,shade*.83,shade*.73);
        }
        faceIndices.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
      }
    }
    const cut=new T.BufferGeometry();
    cut.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    cut.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
    cut.setAttribute('color',new T.Float32BufferAttribute(colors,3));
    cut.setIndex(faceIndices);
    interior.geometry.dispose(); interior.geometry=cut;
    return true;
  };
  mesh.userData.restoreEnergyDamage = () => {
    grid=null;
    if (!damagedSkin) return;
    mesh.geometry=original;
    damagedSkin.dispose(); damagedSkin=null;
    interior.geometry.dispose(); mesh.remove(interior); interior=null;
  };
}
