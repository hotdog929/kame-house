// Both the sky dome and the sea sample this same scene-linear sky.
export const islandSky = `
uniform sampler2D environmentMap;
uniform bool logarithmicSky;
uniform vec3 sunDirection, solarTint, moonDirection, moonTint;
uniform float daylight, twilight, directSun, evening, moonlight;

vec3 cloudPanorama(vec2 uv) {
  vec3 color=texture2D(environmentMap,uv).rgb;
  return logarithmicSky ? (exp2(color*log2(705.))-1.)/32. : color;
}

vec3 skyRadiance(vec3 direction) {
  vec3 d=normalize(vec3(direction.x,max(.002,direction.y),direction.z));
  vec2 uv=vec2(atan(d.z,d.x)*.15915494+.5,asin(d.y)*.31830989+.5);
  vec3 photo=cloudPanorama(uv);
  // Replace the photographed sun and its halo with cloud detail at the same elevation.
  float oldSun=dot(d,normalize(vec3(-.910229,.222094,.349511)));
  if(oldSun>.78) photo=mix(photo,cloudPanorama(vec2(uv.x+.38,uv.y)),smoothstep(.78,.97,oldSun));
  float cloudLight=dot(photo,vec3(.2126,.7152,.0722));
  float horizon=exp(-3.7*d.y);
  float towardSun=max(0.,dot(d,sunDirection));
  vec3 daySky=photo*vec3(.89,1.,1.14);
  vec3 nightSky=mix(vec3(.005,.010,.026),vec3(.017,.031,.060),horizon)
                *( .68+.55*min(cloudLight,1.) );
  vec3 dusk=mix(vec3(.98,.47,.22),vec3(1.25,.29,.12),evening);
  vec3 sky=mix(nightSky,daySky,daylight);
  sky+=twilight*horizon*(.10+.90*pow(towardSun,3.))*dusk*(.55+min(cloudLight,1.));
  sky+=solarTint*directSun*(.30*pow(towardSun,80.)+11.*smoothstep(.99991,.999985,towardSun));
  float towardMoon=max(0.,dot(d,moonDirection));
  float moonDisc=smoothstep(.999928,.999961,towardMoon);
  sky+=moonTint*moonlight*(.038*pow(towardMoon,55.)+.24*pow(towardMoon,1450.)+4.8*moonDisc);
  return sky;
}`;
