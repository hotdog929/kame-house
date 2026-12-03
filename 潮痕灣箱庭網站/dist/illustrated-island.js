// Draw the visible island from the existing scene capture. The ocean reads the
// original capture independently for reflections, refraction and the seabed.
export const illustratedIsland = `
uniform sampler2D source, sceneDepth;
uniform vec2 viewport;
uniform float captureScale,daylight,twilight,moonlight;
uniform vec3 sunDirection,moonDirection;
uniform mat4 cameraProjection,screenToView,cameraWorld;
uniform bool boxed;
varying vec2 st;
const vec3 luminanceWeights=vec3(.2126,.7152,.0722);

float viewDistance(float depth){
  float z=depth*2.-1.;
  return (z*cameraProjection[3][3]-cameraProjection[3][2])/(z*cameraProjection[2][3]-cameraProjection[2][2]);
}

float cloudNoise(vec2 p){
  vec2 cell=floor(p),f=fract(p);
  f=f*f*(3.-2.*f);
  vec4 n=fract(sin(mod(vec4(0.,1.,57.,58.)+dot(cell,vec2(1.,57.)),251.))*4375.19);
  return mix(mix(n.x,n.y,f.x),mix(n.z,n.w,f.x),f.y);
}

float cloudMass(vec2 p){
  vec2 bend=vec2(cloudNoise(p*.62+5.),cloudNoise(p*.59-3.));
  p+=.73*bend;
  return .52*cloudNoise(p)+.28*cloudNoise(p*2.06+7.)+
         .14*cloudNoise(p*4.21+13.)+.06*cloudNoise(p*8.3);
}

vec3 paintedSky(vec3 observed){
  vec4 view=screenToView*vec4(st*2.-1.,1.,1.);
  vec3 ray=normalize(mat3(cameraWorld)*view.xyz);
  float height=max(ray.y,0.);
  vec3 horizon=mix(vec3(.19,.26,.44),vec3(.61,.89,1.),daylight);
  vec3 zenith=mix(vec3(.055,.085,.20),vec3(.075,.40,.87),daylight);
  vec3 sky=mix(horizon,zenith,smoothstep(0.,.55,height));
  float facingSun=max(dot(ray,sunDirection),0.);
  sky=mix(sky,mix(vec3(.61,.42,.63),vec3(1.,.64,.36),pow(facingSun,3.)),twilight*.84*exp(-height*3.));

  vec2 field=ray.xz*vec2(3.4,4.5)/(.13+height);
  float mass=cloudMass(field);
  float coverage=smoothstep(.535,.565,mass)*smoothstep(.012,.07,height);
  float litFace=mass-cloudMass(field+sunDirection.xz*.29);
  float cap=smoothstep(-.035,.017,litFace+.033*(mass-.53));
  float softCap=.66*cap+.34*smoothstep(.49,.72,mass);
  vec3 shade=mix(vec3(.13,.19,.33),vec3(.56,.70,.87),daylight);
  vec3 top=mix(vec3(.24,.32,.48),vec3(.98,.98,.95),daylight);
  top=mix(top,vec3(1.,.79,.59),twilight*.75);
  sky=mix(sky,mix(shade,top,softCap),coverage*.92);
  float discs=max(daylight*smoothstep(.996,1.,dot(ray,sunDirection)),moonlight*smoothstep(.997,1.,dot(ray,moonDirection)));
  return mix(sky,observed,max(discs,mix(.48,.18,daylight)));
}

void main(){
  vec2 uv=(st-.5)/captureScale+.5;
  vec4 captured=texture2D(source,uv);
  float depth=texture2D(sceneDepth,uv).r;
  gl_FragColor=captured;
  if(captured.a<.98){
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    return;
  }
  if(depth>=.999999){
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    if(!boxed) gl_FragColor.rgb=paintedSky(gl_FragColor.rgb);
    return;
  }

  float distance=viewDistance(depth);
  vec2 stepUV=1.25/(captureScale*viewport);
  vec4 nearby;
  vec3 pigment=captured.rgb;
  float total=1.;
  for(int i=0;i<4;i++){
    vec2 offset=i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.);
    vec2 probe=uv+stepUV*offset;
    float other=viewDistance(texture2D(sceneDepth,probe).r);
    nearby[i]=other;
    vec3 neighbor=texture2D(source,probe).rgb;
    float contrast=length(neighbor-captured.rgb)/(.10+length(captured.rgb));
    float weight=(1.-smoothstep(.16,1.15,contrast))*(1.-smoothstep(.035,.18,abs(other-distance)));
    pigment+=neighbor*weight;
    total+=weight;
  }
  gl_FragColor=vec4(pigment/total,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  vec3 paint=gl_FragColor.rgb;
  float value=dot(paint,luminanceWeights);
  // Use broad painted values with short, anti-aliased transitions between tones.
  float steps=6.;
  float tier=value*steps;
  float width=clamp(fwidth(tier)*.65,.055,.24);
  float band=(floor(tier)+smoothstep(.5-width,.5+width,fract(tier)))/steps;
  float tone=mix(value,band,mix(.70,.44,smoothstep(.54,.80,value)));
  vec3 chroma=paint-vec3(value);
  vec3 shadowInk=vec3(.027,.047,.115);
  vec3 colored=vec3(tone)+chroma*1.28;
  float green=smoothstep(.012,.11,paint.g-paint.b)*smoothstep(-.012,.045,paint.g-paint.r);
  vec3 leaf=mix(vec3(.055,.23,.22),vec3(.62,.83,.27),smoothstep(.14,.69,tone));
  colored=mix(colored,leaf,green*(.22+.53*daylight));
  float warm=smoothstep(.024,.16,paint.r-paint.b)*(1.-green);
  colored+=warm*daylight*vec3(.047,.009,-.032);
  colored+=vec3(.008,.018,.051)*(1.-smoothstep(.20,.62,value));
  float inkDistance=max(max(nearby.x,nearby.y),max(nearby.z,nearby.w))-distance;
  float allowance=.055+.006*distance;
  // Subtract the local planar slope to keep oblique sand and flat walls clean.
  float slope=max(min(abs(nearby.x-distance),abs(nearby.y-distance)),
                  min(abs(nearby.z-distance),abs(nearby.w-distance)));
  float ink=smoothstep(allowance,allowance*3.,inkDistance-slope*1.7);
  gl_FragColor.rgb=mix(clamp(colored,0.,1.),shadowInk,ink*.76);
}
`;
