// Sphere centre and radius in island metres. Its glass and stars share the
// refracted water ray, so all three marks remain anchored inside the ball.
export const dragonBallRefraction = `
uniform vec4 dragonBall;

float dragonStar(vec2 p){
  const float wedge=.62831853;
  float angle=abs(mod(atan(p.x,p.y)+wedge,2.*wedge)-wedge);
  float edge=.43*sin(wedge)/(.43*sin(wedge-angle)+sin(angle));
  return 1.-smoothstep(edge-.045,edge+.045,length(p));
}

bool intersectDragonBall(vec3 origin,vec3 ray,inout float path,inout vec3 colour){
  vec3 offset=origin-dragonBall.xyz;
  float along=-dot(offset,ray);
  vec3 nearest=offset+ray*along;
  float radius=dragonBall.w;
  float chord=radius*radius-dot(nearest,nearest);
  if(chord<=0.)return false;
  float entry=along-sqrt(chord);
  if(entry<=0.||entry>=path)return false;
  vec3 surface=(offset+entry*ray)/radius;
  vec3 normal=normalize(surface);
  float facing=clamp(dot(-ray,normal),0.,1.);
  vec3 inside=refract(ray,normal,1.333/1.53);
  vec3 planeNormal=normalize(vec3(.61,.73,.32));
  vec3 across=normalize(cross(vec3(0.,1.,0.),planeNormal));
  vec3 upward=cross(planeNormal,across);
  float denom=dot(inside,planeNormal);
  float stars=0.;
  if(abs(denom)>.0001){
    float t=-dot(surface,planeNormal)/denom;
    if(t>0. && t<-2.*dot(surface,inside)){
      vec3 core=surface+t*inside;
      vec2 uv=vec2(dot(core,across),dot(core,upward));
      stars=max(dragonStar((uv-vec2(0.,.32))/.245),
            max(dragonStar((uv-vec2(-.34,-.20))/.245),dragonStar((uv-vec2(.34,-.20))/.245)));
    }
  }
  float wrapped=.5+.5*dot(normal,sunDirection);
  vec3 amber=mix(vec3(.56,.052,.002),vec3(1.65,.54,.025),wrapped*facing);
  amber+=vec3(.36,.09,.003)*pow(1.-facing,2.);
  vec3 glass=mix(amber,vec3(.51,.012,.006),stars);
  glass*=mix(vec3(.04,.055,.095),vec3(1.,.94,.86),daylight);
  vec3 reflected=reflect(ray,normal);
  float skyGlint=max(dot(reflected,normalize(vec3(.12,.94,-.30))),0.);
  glass+=vec3(.93,.92,.77)*daylight*(.28*pow(skyGlint,8.)+1.7*pow(skyGlint,62.));
  glass+=solarTint*directSun*(.22*pow(max(dot(reflected,sunDirection),0.),12.)
                             +2.5*pow(max(dot(reflected,sunDirection),0.),95.));
  glass+=moonlight*moonTint*.67*pow(max(dot(reflected,moonDirection),0.),58.);
  colour=glass;path=entry;
  return true;
}

float dragonBallShadow(vec3 bottom){
  vec3 delta=bottom-dragonBall.xyz;
  float contact=exp(-dot(delta.xz,delta.xz)/(dragonBall.w*dragonBall.w*.91));
  float toward=dot(-delta,sunDirection);
  vec3 nearest=delta+toward*sunDirection;
  float projectedShadow=toward>0.?1.-smoothstep(dragonBall.w*.56,dragonBall.w*1.42,length(nearest)):0.;
  return 1.-max(.29*contact,.42*directSun*projectedShadow);
}
`;
