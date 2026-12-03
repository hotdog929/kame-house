// The ocean has its own render pass after the island and the painted sky.
export const illustratedIsland = `
uniform sampler2D source, sceneDepth, cloudPainting;
uniform vec2 viewport;
uniform float captureScale,daylight,twilight,moonlight;
uniform vec3 sunDirection,moonDirection;
uniform mat4 cameraProjection,screenToView,cameraWorld;
uniform bool boxed;
varying vec2 st;

float viewDistance(float depth){
  float z=depth*2.-1.;
  return (z*cameraProjection[3][3]-cameraProjection[3][2])/(z*cameraProjection[2][3]-cameraProjection[2][2]);
}

vec3 paintedSky(vec3 observed){
  vec4 view=screenToView*vec4(st*2.-1.,1.,1.);
  vec3 ray=normalize(mat3(cameraWorld)*view.xyz);
  float height=max(ray.y,0.);
  vec3 horizon=mix(vec3(.12,.18,.34),vec3(.58,.88,1.),daylight);
  vec3 zenith=mix(vec3(.028,.047,.14),vec3(.095,.43,.85),daylight);
  vec3 sky=mix(horizon,zenith,1.-exp(-6.5*height));
  float facingSun=max(dot(ray,sunDirection),0.);
  sky=mix(sky,mix(vec3(.64,.43,.65),vec3(1.,.68,.43),pow(facingSun,3.)),twilight*exp(-height*3.));
  // Three banks around the horizon. The open margins keep the panorama seamless.
  float azimuth=atan(ray.x,-ray.z)*.47746483+.49;
  float sector=mod(floor(azimuth),3.);
  float u=fract(azimuth);
  if(mod(sector,2.)>0.)u=1.-u;
  float v=.22+height*(1.85+.14*cos(sector*2.));
  vec4 cloud=texture2D(cloudPainting,vec2(u,clamp(v,0.,1.)));
  float alpha=cloud.a*smoothstep(.0,.025,min(u,1.-u))*smoothstep(.004,.065,height);
  vec3 pigment=cloud.rgb*mix(vec3(.19,.235,.38),vec3(1.),daylight);
  pigment=mix(pigment,pigment*vec3(1.,.75,.69)+vec3(.12,.04,.025),twilight*.88);
  sky=mix(sky,pigment,alpha);
  float solar=smoothstep(.9975,.9998,dot(ray,sunDirection))*daylight;
  float lunar=smoothstep(.998,.9999,dot(ray,moonDirection))*moonlight;
  return mix(sky,observed,max(solar,lunar)*(1.-alpha));
}

void main(){
  vec2 uv=(st-.5)/captureScale+.5;
  vec4 captured=texture2D(source,uv);
  float depth=texture2D(sceneDepth,uv).r;
  gl_FragColor=captured;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  if(captured.a<.98)return;
  if(depth>=.999999){
    if(!boxed)gl_FragColor.rgb=paintedSky(gl_FragColor.rgb);
    return;
  }
  float distance=viewDistance(depth);
  vec2 pixel=1./(captureScale*viewport);
  vec4 nearby=vec4(
    viewDistance(texture2D(sceneDepth,uv+vec2(pixel.x,0.)).r),
    viewDistance(texture2D(sceneDepth,uv-vec2(pixel.x,0.)).r),
    viewDistance(texture2D(sceneDepth,uv+vec2(0.,pixel.y)).r),
    viewDistance(texture2D(sceneDepth,uv-vec2(0.,pixel.y)).r));
  vec4 dz=nearby-distance;
  float jump=max(max(dz.x,dz.y),max(dz.z,dz.w));
  float planar=max(min(abs(dz.x),abs(dz.y)),min(abs(dz.z),abs(dz.w)));
  float tolerance=.048+.0048*distance;
  float silhouette=smoothstep(tolerance,3.*tolerance,jump-1.8*planar);
  // Opposite depth gradients cancel on a flat surface, including inclined boards.
  float curvature=max(abs(dz.x+dz.y),abs(dz.z+dz.w));
  float crease=smoothstep(tolerance*.43,tolerance*1.8,curvature)*(1.-smoothstep(tolerance,4.*tolerance,jump));
  vec3 paint=gl_FragColor.rgb;
  vec3 outline=mix(vec3(.07,.10,.20),paint,.28);
  paint=mix(paint,outline,max(.53*silhouette,.26*crease));
  float air=.12*smoothstep(23.,80.,distance)*(boxed?0.:1.);
  gl_FragColor.rgb=mix(paint,mix(vec3(.12,.18,.31),vec3(.58,.85,.96),daylight),air);
}
`;
