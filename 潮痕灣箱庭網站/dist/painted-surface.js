// Pigment stays attached to the mesh while the three light values follow the sun.
export const paintingDaylight = {value:1};
const papers = new Map();

export function brushTexture(THREE, kind) {
  if (papers.has(kind)) return papers.get(kind);
  const sheet = document.createElement('canvas');
  sheet.width = sheet.height = 256;
  const brush = sheet.getContext('2d');
  brush.fillStyle = '#fcfaf6';
  brush.fillRect(0, 0, 256, 256);
  let seed = 1347;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  const wood = kind === 'wood', stone = kind === 'rock';
  for (let i = 0; i < (wood ? 70 : 42); i++) {
    const x = random()*256, y = random()*256;
    const width = (wood ? 26 : 9) + random()*(wood ? 77 : 42);
    const height = 1.5 + random()*(stone ? 8 : 4);
    const slant = stone ? -0.34 : kind === 'ground' ? -0.18 : -0.035;
    brush.fillStyle = i%4 === 0 ? 'rgba(255,255,255,.8)' :
      stone ? 'rgba(113,109,145,.19)' : 'rgba(136,102,85,.15)';
    for (const shift of [-256,0]) {
      const left = x+shift;
      brush.beginPath();
      brush.moveTo(left,y);
      brush.lineTo(left+width*.67,y+width*slant);
      brush.lineTo(left+width,y+width*slant+height*.38);
      brush.lineTo(left+width*.69,y+width*slant+height);
      brush.closePath();
      brush.fill();
    }
  }
  const texture = new THREE.CanvasTexture(sheet);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  papers.set(kind,texture);
  return texture;
}

// Work in scene-linear colour, before the renderer applies the display transform.
export const threePaintValues = `
  vec3 paintLighting(vec3 pigment, vec3 directLight, vec3 shaded, float dayAmount) {
    vec3 incident = directLight / max(pigment, vec3(.008));
    float value = dot(incident, vec3(.25,.63,.12));
    float base = smoothstep(.072,.112,value);
    float sunlit = smoothstep(.45,.51,value);
    vec3 shade = pigment * vec3(.36,.48,.76) + vec3(.012,.015,.030);
    vec3 middle = pigment * vec3(.80,.80,.88);
    vec3 bright = pigment * vec3(1.27,1.11,.91);
    return mix(shaded, mix(mix(shade,middle,base),bright,sunlit),dayAmount);
  }
`;

export function paintedSurface(THREE, kind, options = {}) {
  const material = new THREE.MeshToonMaterial({map:brushTexture(THREE,kind), ...options});
  material.onBeforeCompile = shader => {
    shader.uniforms.paintingDaylight = paintingDaylight;
    shader.fragmentShader = 'uniform float paintingDaylight;\n' + threePaintValues + shader.fragmentShader
      .replace('#include <gradientmap_pars_fragment>', `
        vec3 getGradientIrradiance(vec3 n,vec3 l) {
          return vec3(max(0.,dot(n,l)));
        }`)
      .replace('#include <opaque_fragment>', `
        outgoingLight = paintLighting(diffuseColor.rgb, reflectedLight.directDiffuse,
          outgoingLight-totalEmissiveRadiance, paintingDaylight) + totalEmissiveRadiance;
        #include <opaque_fragment>`);
  };
  material.customProgramCacheKey = () => 'painted-three-values';
  return material;
}
