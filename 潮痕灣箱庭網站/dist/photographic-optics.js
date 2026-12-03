import * as T from 'three';

// Each emitter has a soft halo and two internal lens reflections.
// The three patches share a visibility measurement from the completed camera image.
export function createPhotographicOptics(scene,sky,frameTexture,depthTexture,captureScale) {
  const lamps=[];
  scene.traverse(object=>{if(object.isPointLight && object.userData.opticalEmitter) lamps.push(object);});
  const count=lamps.length+2;
  const geometry=new T.InstancedBufferGeometry();
  const vertices=[],patches=[],indices=[];
  for(let imagePart=0;imagePart<3;imagePart++){
    const start=vertices.length/3;
    for(const [x,y] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      vertices.push(x,y,0);patches.push(imagePart);
    }
    indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('imagePart',new T.Float32BufferAttribute(patches,1));
  geometry.setIndex(indices);geometry.instanceCount=count;
  function instanceData(name){
    const data=new T.InstancedBufferAttribute(new Float32Array(4*count),4).setUsage(T.DynamicDrawUsage);
    geometry.setAttribute(name,data);return data;
  }
  const centers=instanceData('emitter'),colors=instanceData('lightColor');
  const uniforms={frame:{value:frameTexture},depth:{value:depthTexture},captureScale:{value:captureScale},
    size:{value:new T.Vector2()},projection:{value:new T.Matrix4()}};
  const material=new T.ShaderMaterial({uniforms,transparent:true,blending:T.AdditiveBlending,
    depthTest:false,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute float imagePart;
      attribute vec4 emitter,lightColor;
      uniform vec2 size;
      uniform mat4 projection;
      uniform float captureScale;
      uniform sampler2D frame,depth;
      varying vec2 offsetPixels;
      varying vec3 tint;
      varying float kind,extent,sourceRadius,power;
      float visibleSample(vec2 uv){
        if(any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.)))) return 0.;
        float z=texture2D(depth,(uv-.5)/captureScale+.5).x*2.-1.;
        float surface=(projection[3][2]-z*projection[3][3])/(z*projection[2][3]-projection[2][2]);
        float visible=emitter.z<0.?step(.99998,z):smoothstep(-.035,.035,-surface-emitter.z);
        float luminance=dot(texture2D(frame,uv).rgb,vec3(.2126,.7152,.0722));
        return visible*smoothstep(.5,2.6,luminance);
      }
      void main(){
        kind=imagePart;tint=lightColor.rgb;
        vec2 uv=emitter.xy;
        sourceRadius=emitter.w;
        power=0.;offsetPixels=vec2(0.);extent=1.;
        gl_Position=vec4(2.,2.,0.,1.);
        if(lightColor.a<=0. || any(lessThan(uv,vec2(0.))) || any(greaterThan(uv,vec2(1.)))) return;
        vec2 stepUV=max(.55,sourceRadius*.53)/size;
        float visibility=.40*visibleSample(uv)+.15*(visibleSample(uv+vec2(stepUV.x,0.))
          +visibleSample(uv-vec2(stepUV.x,0.))+visibleSample(uv+vec2(0.,stepUV.y))+visibleSample(uv-vec2(0.,stepUV.y)));
        power=visibility*lightColor.a*smoothstep(.16,1.35,sourceRadius);
        if(power<.001) return;
        float unit=size.y/800.;
        extent=clamp(19.*unit+4.2*sourceRadius,17.*unit,90.*unit);
        vec2 center=uv;
        if(imagePart>.5){
          float offAxis=length((uv-.5)*vec2(size.x/size.y,1.));
          power*=smoothstep(.045,.28,offAxis)*smoothstep(.48,1.3,power);
          float distanceRatio=imagePart<1.5?.42:.94;
          center=.5-(uv-.5)*distanceRatio;
          extent=(imagePart<1.5?8.:14.)*unit+sourceRadius*.45;
        }
        offsetPixels=position.xy*extent;
        gl_Position=vec4(2.*(center+offsetPixels/size)-1.,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 offsetPixels;
      varying vec3 tint;
      varying float kind,extent,sourceRadius,power;
      void main(){
        vec2 p=offsetPixels;float r=length(p),u=r/extent;
        if(u>1.||power<.001) discard;
        vec3 radiance;
        if(kind<.5){
          float core=r/max(.8,sourceRadius*.46);
          float white=24.*exp(-2.6*core*core);
          vec3 warm=mix(tint,vec3(1.),.09);
          float halo=.061*exp(-4.8*u*u)+.19*exp(-10.*u);
          radiance=vec3(white)+warm*halo;
        }else{
          vec2 q=abs(p)/extent;
          float hex=max(q.y,.866025*q.x+.5*q.y);
          float shape=kind<1.5?hex:u;
          float disc=1.-smoothstep(.73,.97,shape);
          vec3 coating=kind<1.5?vec3(.68,.91,.85):vec3(.86,.70,.73);
          radiance=tint*coating*disc*(kind<1.5?.015:.009);
        }
        gl_FragColor=vec4(radiance*power*(1.-smoothstep(.84,1.,u)),1.);
      }`});
  const pass=new T.Scene(),quad=new T.Mesh(geometry,material);
  quad.frustumCulled=false;pass.add(quad);
  const world=new T.Vector3(),view=new T.Vector3(),clip=new T.Vector3();
  const target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
  function place(i,worldPosition,radius,color,strength,distant,camera,height){
    view.copy(worldPosition).applyMatrix4(camera.matrixWorldInverse);
    clip.copy(view).applyMatrix4(camera.projectionMatrix);
    const distance=-view.z;
    const scale=.5*height*camera.projectionMatrix.elements[5]/(camera.isPerspectiveCamera?Math.max(.01,distance):1);
    centers.setXYZW(i,clip.x*.5+.5,clip.y*.5+.5,distant?-1:distance-radius-.015,Math.min(60,scale*radius));
    colors.setXYZW(i,color.r,color.g,color.b,distance>0 && clip.z>=-1 && clip.z<=1?strength:0);
  }
  return {texture:target.texture,render(renderer,camera,size){
    lamps.forEach((lamp,i)=>{
      const {radius,heightOffset}=lamp.userData.opticalEmitter;
      lamp.getWorldPosition(world);world.y+=heightOffset;
      place(i,world,radius,lamp.color,Math.min(1.55,Math.sqrt(lamp.intensity/6)),false,camera,size.y);
    });
    for(const [index,direction,tint,power,radius] of [
      [lamps.length,sky.sunDirection,sky.solarTint,sky.directSun,1.1],
      [lamps.length+1,sky.moonDirection,sky.moonTint,sky.moonlight,.92]]){
      world.copy(direction.value).multiplyScalar(100).add(camera.position);
      place(index,world,radius,tint.value,camera.isPerspectiveCamera?power.value*(index===lamps.length?1.6:.6):0,true,camera,size.y);
    }
    centers.needsUpdate=colors.needsUpdate=true;
    uniforms.size.value.copy(size);uniforms.projection.value.copy(camera.projectionMatrix);
    target.setSize(size.x,size.y);renderer.setRenderTarget(target);renderer.render(pass,camera);
  }};
}
