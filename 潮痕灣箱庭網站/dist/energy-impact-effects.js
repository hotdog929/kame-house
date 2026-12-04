import * as T from 'three';

const between = (min, max) => min + Math.random() * (max - min);

function glowMap() {
  const side = 64;
  const pixels = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) {
    const x = ((i % side) + 0.5) * 2 / side - 1;
    const y = (Math.floor(i / side) + 0.5) * 2 / side - 1;
    const falloff = Math.max(0, 1 - Math.hypot(x, y));
    pixels.set([255, 255, 255, Math.round(255 * falloff ** 2.3)], i * 4);
  }
  const map = new T.DataTexture(pixels, side, side);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function chippedBlock() {
  const geometry = new T.BoxGeometry(1, 1, 1);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), y = positions.getY(i), z = positions.getZ(i);
    positions.setXYZ(i, x * (0.93 + y * 0.24 + z * 0.13), y + x * z * 0.54, z * (0.88 + y * 0.22));
  }
  geometry.computeVertexNormals();
  return geometry;
}

export function createEnergyEffects(scene, groundHeight = () => 0) {
  const root = new T.Group();
  root.name = '氣功彈與場景破壞特效';
  scene.add(root);
  const map = glowMap();
  const core = new T.MeshBasicMaterial({color: 0xf4ffff, toneMapped: false});
  const wake = new T.MeshBasicMaterial({color: 0x30d9ff, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false});
  const glow = new T.SpriteMaterial({map, color: 0x25dfff, transparent: true, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false});
  const sphere = new T.SphereGeometry(1, 14, 10);
  const taper = new T.ConeGeometry(1, 1, 10);
  const ringShape = new T.RingGeometry(0.93, 1, 48);
  const ringPaint = new T.MeshBasicMaterial({color: 0xccffff, side: T.DoubleSide, transparent: true, depthWrite: false, toneMapped: false});
  const up = new T.Vector3(0, 1, 0), forward = new T.Vector3(0, 0, 1);
  const transform = new T.Object3D();
  const shots = [], rings = [];

  function batch(geometry, material, capacity) {
    const mesh = new T.InstancedMesh(geometry, material, capacity);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    root.add(mesh);
    return {mesh, capacity, particles: []};
  }

  const rubble = batch(chippedBlock(), new T.MeshLambertMaterial({flatShading: true}), 176);
  const hazeMaterial = new T.MeshBasicMaterial({transparent: true, opacity: 0.42, depthWrite: false});
  const dust = batch(new T.IcosahedronGeometry(1, 0), hazeMaterial, 100);
  const alpha = new T.InstancedBufferAttribute(new Float32Array(dust.capacity), 1).setUsage(T.DynamicDrawUsage);
  dust.mesh.geometry.setAttribute('dustAlpha', alpha);
  hazeMaterial.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float dustAlpha; varying float cloudDensity;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\ncloudDensity = dustAlpha;');
    shader.fragmentShader = 'varying float cloudDensity;\n' + shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= cloudDensity;');
  };

  function launch(start, end, onHit) {
    const direction = new T.Vector3().subVectors(end, start);
    const distance = direction.length();
    if (!distance) { onHit?.(); return; }
    direction.divideScalar(distance);
    const body = new T.Group();
    const ball = new T.Mesh(sphere, core);
    ball.scale.setScalar(0.115);
    const trail = new T.Mesh(taper, wake);
    trail.scale.set(0.092, 0.72, 0.092);
    trail.position.y = -0.36;
    trail.rotation.z = Math.PI;
    const halo = new T.Sprite(glow);
    halo.scale.setScalar(0.93);
    body.add(ball, trail, halo);
    body.traverse(part => { part.raycast = () => {}; });
    body.position.copy(start);
    body.quaternion.setFromUnitVectors(up, direction);
    root.add(body);
    shots.push({body, start: start.clone(), end: end.clone(), age: 0, duration: Math.max(0.12, distance / 39), onHit});
  }

  function emit(batch, particle) {
    if (batch.particles.length === batch.capacity) batch.particles.shift();
    batch.particles.push(particle);
  }

  // Direction points into the impact, so the first debris comes back out of the cut.
  function impact(point, direction, color = 0xd4aa75, radius = 1) {
    const outward = direction.clone().normalize().negate();
    const across = new T.Vector3().crossVectors(Math.abs(outward.y) > 0.95 ? forward : up, outward).normalize();
    const along = new T.Vector3().crossVectors(outward, across);
    const scale = T.MathUtils.clamp(radius, 0.45, 2.8);
    const surface = new T.Color(color);
    const puffColor = surface.clone().lerp(new T.Color(0xffe9c6), 0.53);
    const ring = new T.Mesh(ringShape, ringPaint.clone());
    ring.raycast = () => {};
    ring.quaternion.setFromUnitVectors(forward, outward);
    ring.position.copy(point).addScaledVector(outward, 0.13);
    ring.scale.setScalar(0.12);
    root.add(ring);
    rings.push({ring, scale, age: 0});

    for (const [batch, total] of [[rubble, 25], [dust, 12]]) {
      const isDust = batch === dust;
      for (let i = 0; i < total; i++) {
        const theta = between(0, Math.PI * 2);
        const radial = across.clone().multiplyScalar(Math.cos(theta)).addScaledVector(along, Math.sin(theta));
        const pos = point.clone().addScaledVector(radial, scale * between(0.05, 0.56)).addScaledVector(outward, between(0.1, 0.3));
        const speed = Math.sqrt(scale) * (isDust ? between(0.5, 1.5) : between(1.3, 5.4));
        const velocity = radial.multiplyScalar(speed).addScaledVector(outward, speed * between(0.35, 1.0));
        velocity.y += isDust ? 0.8 : between(1.5, 4.1);
        const size = scale * (isDust ? between(0.12, 0.25) : between(0.055, i < 7 ? 0.34 : 0.16));
        emit(batch, {
          pos, velocity, size: new T.Vector3(size * between(0.8, 1.8), size, size * between(0.64, 1.12)),
          rotation: new T.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
          spin: new T.Vector3(between(-7, 7), between(-6, 6), between(-7, 7)),
          color: (isDust ? puffColor : surface).clone().multiplyScalar(between(0.70, 1.18)),
          age: 0, lifetime: isDust ? between(0.43, 0.85) : between(0.8, 1.38)
        });
      }
    }
  }

  function updateParticles(batch, dt) {
    const {mesh, particles} = batch;
    const isDust = batch === dust;
    let visible = 0;
    for (const p of particles) {
      p.age += dt;
      if (p.age >= p.lifetime) continue;
      particles[visible] = p;
      const progress = p.age / p.lifetime;
      if (isDust) p.velocity.multiplyScalar(Math.exp(-2.1 * dt));
      else p.velocity.y -= 12.8 * dt;
      p.pos.addScaledVector(p.velocity, dt);
      if (!isDust) {
        const floor = groundHeight(p.pos.x, p.pos.z) + p.size.y * 0.44;
        if (p.pos.y < floor && p.velocity.y < 0) {
          p.pos.y = floor;
          p.velocity.multiplyScalar(0.57);
          p.velocity.y *= -0.54;
          p.spin.multiplyScalar(0.46);
        }
      }
      p.rotation.addScaledVector(p.spin, dt * (isDust ? 0.13 : 1));
      transform.position.copy(p.pos);
      transform.rotation.set(p.rotation.x, p.rotation.y, p.rotation.z);
      transform.scale.copy(p.size).multiplyScalar(isDust ? 0.45 + progress * 2.5 : 1 - T.MathUtils.smoothstep(progress, 0.7, 1));
      transform.updateMatrix();
      mesh.setMatrixAt(visible, transform.matrix);
      mesh.setColorAt(visible, p.color);
      if (isDust) alpha.setX(visible, 1 - progress ** 1.2);
      visible++;
    }
    mesh.count = particles.length = visible;
    if (!visible) return;
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    if (isDust) alpha.needsUpdate = true;
  }

  function update(dt) {
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i];
      shot.age += dt;
      shot.body.position.lerpVectors(shot.start, shot.end, Math.min(1, shot.age / shot.duration));
      if (shot.age < shot.duration) continue;
      root.remove(shot.body);
      shots.splice(i, 1);
      shot.onHit?.();
    }
    for (let i = rings.length - 1; i >= 0; i--) {
      const item = rings[i];
      item.age += dt;
      const t = Math.min(1, item.age / 0.23);
      item.ring.scale.setScalar(item.scale * (0.15 + 1.25 * (1 - (1 - t) ** 2)));
      item.ring.material.opacity = (1 - t) ** 1.4;
      if (t === 1) {
        root.remove(item.ring);
        item.ring.material.dispose();
        rings.splice(i, 1);
      }
    }
    updateParticles(rubble, dt);
    updateParticles(dust, dt);
  }

  function clear() {
    for (const {body} of shots) root.remove(body);
    for (const {ring} of rings) { root.remove(ring); ring.material.dispose(); }
    shots.length = rings.length = 0;
    for (const batch of [rubble, dust]) batch.particles.length = batch.mesh.count = 0;
  }

  return {launch, impact, update, clear};
}
