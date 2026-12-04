// The original height field is the roof of a sparse volume. Excavating the roof
// also removes its triangles from the shadow, refraction and raycasting passes.
export function enableTerrainDamage(THREE, terrain) {
  const surface = terrain.geometry;
  const vertices = surface.getAttribute('position');
  const index = surface.getIndex();
  const {width, height, widthSegments, heightSegments} = surface.parameters;
  const columns = widthSegments / 2, rows = heightSegments / 2;
  const cellWidth = width / columns, cellDepth = height / rows, layerHeight = .48;
  const layerCount = 16, floorLimit = -4.45;
  const removed = new Uint16Array(columns * rows);
  const excavated = new Set();
  const originalIndices = index.array.slice();
  // Account for the trimmed corners of the diorama when locating surface faces.
  const surfaceTriangles = new Int32Array(widthSegments * heightSegments * 2).fill(-1);
  for (let i = 0; i < originalIndices.length; i += 3) {
    const a = originalIndices[i], b = originalIndices[i + 1], c = originalIndices[i + 2];
    const stride = widthSegments + 1;
    const row = Math.min(Math.floor(a / stride), Math.floor(b / stride), Math.floor(c / stride));
    const col = Math.min(a % stride, b % stride, c % stride);
    const first = (row * widthSegments + col) * 2;
    surfaceTriangles[surfaceTriangles[first] === -1 ? first : first + 1] = i;
  }
  function surfaceHeight(col, row) {
    return vertices.getY(Math.round(row * 2) * (widthSegments + 1) + Math.round(col * 2));
  }
  function openRoof(col, row) {
    for (let dz = 0; dz < 2; dz++) for (let dx = 0; dx < 2; dx++) {
      const first = ((row * 2 + dz) * widthSegments + col * 2 + dx) * 2;
      for (let i = first; i < first + 2; i++) {
        const at = surfaceTriangles[i];
        if (at === -1) continue;
        index.array[at + 1] = index.array[at + 2] = originalIndices[at];
      }
    }
    index.needsUpdate = true;
  }
  const cutMaterial = new THREE.MeshStandardMaterial({vertexColors:true, roughness:1, flatShading:true});
  const cutFaces = new THREE.Mesh(new THREE.BufferGeometry(), cutMaterial);
  cutFaces.name = '坑洞內壁與裸露地層';
  cutFaces.castShadow = true;
  cutFaces.receiveShadow = true;
  cutFaces.geometry.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
  terrain.add(cutFaces);
  const strata = [0xe2b77b, 0xd99d63, 0xbb7957, 0xaa725c, 0x917564, 0x7f7483].map(c => new THREE.Color(c));
  function refreshCutFaces() {
    const points = [], colors = [], faces = [];
    function quad(corners, color, shade) {
      const base = points.length / 3;
      for (const [col, layer, row] of corners) {
        points.push(col * cellWidth - width / 2, Math.max(floorLimit, surfaceHeight(col, row) - layer * layerHeight), row * cellDepth - height / 2);
        colors.push(color.r * shade, color.g * shade, color.b * shade);
      }
      faces.push(base,base+1,base+2,base,base+2,base+3);
    }
    for (const cell of excavated) {
      const layer = cell % layerCount, column = (cell - layer) / layerCount;
      const x = column % columns, z = Math.floor(column / columns), bottom = layer + 1;
      const stone = strata[Math.min(strata.length - 1, layer)];
      const shade = .83 + ((x * 31 + z * 47 + layer * 53) % 13) * .017;
      const mask = removed[column], bit = 1 << layer;
      // Wind each face towards the excavated space so the visible surface is also hittable.
      for (const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]) {
        const nx = x + dx, nz = z + dz;
        if (nx < 0 || nx >= columns || nz < 0 || nz >= rows || (removed[nz * columns + nx] & bit)) continue;
        const startX = x + (dx > 0 || dz < 0 ? 1 : 0);
        const startZ = z + (dz > 0 || dx > 0 ? 1 : 0);
        for (const t of [0,.5]) {
          const ax = startX + dz*t, az = startZ - dx*t;
          const bx = ax + dz*.5, bz = az - dx*.5;
          quad([[ax,layer,az],[bx,layer,bz],[bx,bottom,bz],[ax,bottom,az]], stone, shade);
        }
      }
      const hasFloor = !(mask & (1 << bottom));
      const hasCeiling = layer > 0 && !(mask & (1 << (layer-1)));
      for (const dz of [0,.5]) for (const dx of [0,.5]) {
        const a = x+dx, b=z+dz;
        if (hasFloor) quad([[a,bottom,b],[a,bottom,b+.5],[a+.5,bottom,b+.5],[a+.5,bottom,b]], stone, shade);
        if (hasCeiling) quad([[a,layer,b],[a+.5,layer,b],[a+.5,layer,b+.5],[a,layer,b+.5]], stone, shade*.77);
      }
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setIndex(faces);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
    cutFaces.geometry.dispose();
    cutFaces.geometry = geometry;
  }
  function energyImpact(point, radius) {
    const col = (point.x + width/2)/cellWidth, row = (point.z + height/2)/cellDepth;
    const rangeX = radius/cellWidth, rangeZ = radius/cellDepth;
    let changed = false;
    for (let z = Math.max(0,Math.floor(row-rangeZ)); z <= Math.min(rows-1,Math.floor(row+rangeZ)); z++) {
      for (let x = Math.max(0,Math.floor(col-rangeX)); x <= Math.min(columns-1,Math.floor(col+rangeX)); x++) {
        const horizontal = ((x+.5-col)*cellWidth)**2 + ((z+.5-row)*cellDepth)**2;
        if (horizontal >= radius**2) continue;
        const halfSpan = Math.sqrt(radius**2-horizontal);
        const top = surfaceHeight(x+.5,z+.5), column = z*columns+x;
        const first = Math.max(0,Math.ceil((top-point.y-halfSpan)/layerHeight-.5));
        const last = Math.min(layerCount-1,Math.floor((top-point.y+halfSpan)/layerHeight-.5));
        for (let layer = first; layer <= last && top-layer*layerHeight > floorLimit+.01; layer++) {
          if (removed[column] & (1 << layer)) continue;
          removed[column] |= 1 << layer;
          excavated.add(column*layerCount+layer);
          if (layer === 0) openRoof(x,z);
          changed = true;
        }
      }
    }
    if (changed) refreshCutFaces();
    return changed;
  }
  function restoreEnergyDamage() {
    if (!excavated.size) return;
    index.array.set(originalIndices);
    index.needsUpdate = true;
    removed.fill(0);
    excavated.clear();
    refreshCutFaces();
  }
  for (const mesh of [terrain,cutFaces]) {
    Object.assign(mesh.userData,{energyImpact,restoreEnergyDamage,debrisMaterial:'sand'});
  }
  return function excavatedFloorHeight(x,z) {
    if (!excavated.size) return undefined;
    const cx = (x + width/2)/cellWidth, cz = (z + height/2)/cellDepth;
    const col = Math.floor(cx), row = Math.floor(cz);
    if (col < 0 || row < 0 || col >= columns || row >= rows) return undefined;
    const mask = removed[row*columns+col];
    if (!(mask & 1)) return undefined;
    let depth = 1;
    while (mask & (1 << depth)) depth++;
    const left = Math.floor(cx*2)/2, front = Math.floor(cz*2)/2;
    const u = 2*(cx-left), v = 2*(cz-front);
    const a = surfaceHeight(left,front), b = surfaceHeight(left,front+.5);
    const c = surfaceHeight(left+.5,front+.5), d = surfaceHeight(left+.5,front);
    // The crater floor uses the A-C diagonal, like its generated quads.
    const roof = u <= v ? a*(1-v)+b*(v-u)+c*u : a*(1-u)+c*v+d*(u-v);
    return Math.max(floorLimit,roof-depth*layerHeight);
  };
}
