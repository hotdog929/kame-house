import {openWaterHeight as surface} from './surface-waves.js';

// All dimensions are metres. The bow points to +Z, alongside the east face of the pier.
export function buildFamilyWatercraft(T,scene,groundHeight) {
  const v=(x,y,z)=>new T.Vector3(x,y,z);
  const white=0xede7d6, teal=0x207778, coral=0xd76548, ochre=0xe5b84e;
  const coal=0x252c2c, rubber=0x313838, chrome=0xa4a09a;
  const coatings={
    gel:new T.MeshPhysicalMaterial({vertexColors:true,roughness:.27,metalness:.05,clearcoat:.68,clearcoatRoughness:.24}),
    vinyl:new T.MeshStandardMaterial({vertexColors:true,roughness:.77}),
    steel:new T.MeshStandardMaterial({vertexColors:true,roughness:.33,metalness:.72}),
    plastic:new T.MeshStandardMaterial({vertexColors:true,roughness:.53})
  };

  // Bake stationary pieces into one mesh per finish. The hull and its fittings
  // then share a single moving coordinate system and matching shadow caster.
  function assembly(name) {
    const group=new T.Group();
    group.name=name;group.userData.blocksEnergyShots=true;
    const streams=new Map();
    function add(geometry,finish,color,position=v(0,0,0),rotation=new T.Quaternion()){
      geometry.applyMatrix4(new T.Matrix4().makeRotationFromQuaternion(rotation));
      geometry.translate(position.x,position.y,position.z);
      const source=geometry.index?geometry.toNonIndexed():geometry;
      if(!streams.has(finish))streams.set(finish,{positions:[],normals:[],colors:[]});
      const stream=streams.get(finish),tint=new T.Color(color);
      const p=source.attributes.position,n=source.attributes.normal,c=source.attributes.color;
      for(let i=0;i<p.count;i++){
        stream.positions.push(p.getX(i),p.getY(i),p.getZ(i));
        stream.normals.push(n.getX(i),n.getY(i),n.getZ(i));
        stream.colors.push(c?c.getX(i):tint.r,c?c.getY(i):tint.g,c?c.getZ(i):tint.b);
      }
      if(source!==geometry)source.dispose();
      geometry.dispose();
    }
    function box(x,y,z,w,h,d,color,finish='vinyl',pitch=0,yaw=0){
      add(new T.BoxGeometry(w,h,d),finish,color,v(x,y,z),new T.Quaternion().setFromEuler(new T.Euler(pitch,yaw,0,'YXZ')));
    }
    function tube(points,r,color,finish='steel',segments=16){
      const geometry=new T.TubeGeometry(new T.CatmullRomCurve3(points),segments,r,8,false);
      add(geometry,finish,color);
    }
    function finish(){
      for(const [kind,stream] of streams){
        const g=new T.BufferGeometry();
        for(const [name,values] of [['position',stream.positions],['normal',stream.normals],['color',stream.colors]])
          g.setAttribute(name,new T.Float32BufferAttribute(values,3));
        g.computeBoundingSphere();
        const mesh=new T.Mesh(g,coatings[kind]);
        mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);
      }
      return group;
    }
    return {add,box,tube,finish};
  }

  // Sections are [longitudinal station, half beam, keel height, crown height].
  // A closed cross-section keeps a real keel underwater, a chine, and a deck.
  function loft(stations,halfProfile,bandColors){
    const profile=halfProfile.concat(halfProfile.slice(1,-1).reverse().map(([x,y])=>[-x,y]));
    const points=[],indices=[],colorFaces=[],count=profile.length;
    for(const [z,width,low,high] of stations)for(const [x,y] of profile)
      points.push(x*width,low+(high-low)*y,z);
    for(let i=0;i<stations.length-1;i++)for(let j=0;j<count;j++){
      const a=i*count+j,b=(i+1)*count+j,c=(i+1)*count+(j+1)%count,d=i*count+(j+1)%count;
      indices.push(a,b,c,a,c,d);
      const band=Math.min(j,count-1-j);
      colorFaces.push(bandColors[band],bandColors[band]);
    }
    for(const end of [0,stations.length-1]){
      const base=end*count;
      for(let j=1;j<count-1;j++){
        if(end===0)indices.push(base,base+j,base+j+1);
        else indices.push(base,base+j+1,base+j);
        colorFaces.push(bandColors[bandColors.length-1]);
      }
    }
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points,3));g.setIndex(indices);g.computeVertexNormals();
    const flat=g.toNonIndexed(),colors=[],tint=new T.Color();
    for(const code of colorFaces){
      tint.setHex(code);
      for(let k=0;k<3;k++)colors.push(tint.r,tint.g,tint.b);
    }
    flat.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.dispose();return flat;
  }

  const craft=assembly('繫泊的雙座水上摩托車');
  const hullProfile=[[0,1],[.59,.995],[.86,.94],[.97,.82],[1,.72],[1,.65],[.985,.63],[.97,.58],[.95,.55],[.88,.33],[.56,.17],[0,0]];
  const hullSections=[[-1.59,.43,-.115,.21],[-1.53,.53,-.19,.24],[-1.32,.576,-.226,.255],
    [-.92,.585,-.239,.26],[-.37,.593,-.249,.278],[.24,.603,-.246,.33],[.68,.57,-.219,.40],
    [1.02,.48,-.132,.465],[1.30,.339,-.012,.50],[1.51,.16,.13,.482],[1.62,.031,.29,.423]];
  craft.add(loft(hullSections,hullProfile,[white,white,white,teal,teal,0xe5a33e,coal,coal,0x25363b,0x26343a,0x202b32]),'gel',white);
  const fairingProfile=[[0,1],[.54,.94],[.81,.78],[.95,.57],[1,.30],[.99,.10],[0,0]];
  const cowlingSections=[[-.17,.27,.268,.46],[.10,.32,.29,.53],[.40,.40,.34,.67],[.55,.41,.36,.815],
    [.68,.378,.375,.82],[.79,.357,.40,.73],[1.02,.29,.438,.665],[1.27,.18,.47,.56],[1.43,.022,.47,.49]];
  craft.add(loft(cowlingSections,fairingProfile,[teal,teal,0x287e80,white,white,0x454c4b]),'gel',teal);
  // Inset the storage hatch and paired light housings along the actual cowl surface.
  function shellDetail(rows,color,finish,height){
    const positions=[],indices=[];
    for(const [z,left,right] of rows){
      const end=cowlingSections.findIndex(section=>section[0]>=z),start=cowlingSections[end-1],next=cowlingSections[end];
      const t=(z-start[0])/(next[0]-start[0]);
      const dimensions=[1,2,3].map(i=>T.MathUtils.lerp(start[i],next[i],t));
      const [width,bottom,top]=dimensions;
      for(let j=0;j<=6;j++){
        const u=T.MathUtils.lerp(left,right,j/6),edge=fairingProfile.findIndex(point=>point[0]>=Math.abs(u));
        const a=fairingProfile[Math.max(0,edge-1)],b=fairingProfile[edge];
        const fraction=a===b?0:(Math.abs(u)-a[0])/(b[0]-a[0]);
        const elevation=T.MathUtils.lerp(a[1],b[1],fraction);
        positions.push(u*width,bottom+(top-bottom)*elevation+height,z);
      }
    }
    for(let i=0;i<rows.length-1;i++)for(let j=0;j<6;j++){
      const a=i*7+j;indices.push(a,a+7,a+8,a,a+8,a+1);
    }
    const patch=new T.BufferGeometry();patch.setAttribute('position',new T.Float32BufferAttribute(positions,3));
    patch.setIndex(indices);patch.computeVertexNormals();craft.add(patch,finish,color);
  }
  shellDetail([[.79,-.36,.36],[.82,-.51,.51],[.95,-.48,.48],[1.12,-.43,.43],[1.29,-.27,.27],[1.34,-.10,.10]],coal,'vinyl',.005);
  shellDetail([[.806,-.35,.35],[.826,-.47,.47],[.95,-.44,.44],[1.12,-.38,.38],[1.28,-.21,.21],[1.323,-.075,.075]],0x366b67,'gel',.011);
  for(const side of [-1,1]){
    const strip=(rows,color,height)=>shellDetail(rows.map(([z,a,b])=>[z,side<0?-b:a,side<0?-a:b]),color,'gel',height);
    strip([[.76,.82,.87],[.82,.70,.92],[.94,.70,.92],[1.05,.75,.90],[1.15,.83,.87]],coal,.009);
    strip([[.81,.80,.85],[.84,.74,.84],[.94,.76,.84],[1.03,.80,.85],[1.08,.83,.85]],0xb6c9c7,.014);
  }
  const saddleProfile=[[0,1],[.49,.985],[.78,.925],[.95,.76],[1,.53],[.98,.25],[.9,.06],[0,0]];
  craft.add(loft([[-1.23,.205,.252,.493],[-1.16,.29,.25,.58],[-.98,.31,.26,.625],[-.79,.30,.27,.645],
    [-.65,.28,.28,.623],[-.51,.255,.29,.54],[-.37,.225,.30,.515],[-.17,.201,.32,.543],[.04,.167,.345,.617],[.19,.103,.385,.67],[.25,.045,.414,.634]],
    saddleProfile,[0x444743,0x444743,0x414541,0x303635,0x292e2e,coal,coal]),'vinyl',coal);
  for(const side of [-1,1]){
    const x=side*.405;
    craft.box(x,.269,-.61,.171,.018,1.35,rubber);
    for(let s=0;s<14;s++)craft.box(x,.283,-1.21+s*.09,.141,.010,.018,0x464b48);
    craft.tube([v(side*.31,.284,-1.3),v(side*.335,.42,-1.29),v(side*.31,.491,-1.15),v(side*.306,.47,-.97)],.026,coal,'vinyl');
    craft.tube([v(side*.266,.545,-1.14),v(side*.291,.603,-.96),v(side*.265,.608,-.70),v(side*.219,.492,-.40),v(side*.153,.552,-.04)],.0035,0xbcac95,'vinyl');
    for(let s=0;s<4;s++)craft.box(side*(.343-.010*s),.578+.012*s,.66+.055*s,.032,.018,.044,coal,'plastic',-.22,side*.10);
  }
  craft.box(0,.248,-1.442,.70,.025,.197,rubber);
  for(let s=0;s<8;s++)craft.box(-.28+s*.08,.264,-1.442,.011,.008,.153,0x4e504b);
  craft.tube([v(-.25,.16,-1.57),v(-.25,.075,-1.71),v(0,.064,-1.73),v(.25,.075,-1.71),v(.25,.16,-1.57)],.018,chrome);
  craft.tube([v(0,.65,.54),v(0,.83,.49),v(0,.936,.398)],.07,coal,'vinyl');
  craft.tube([v(-.35,.96,.29),v(-.23,.979,.335),v(-.105,.927,.408),v(.105,.927,.408),v(.23,.979,.335),v(.35,.96,.29)],.022,chrome);
  for(const side of [-1,1]){
    craft.tube([v(side*.23,.979,.335),v(side*.295,.972,.31),v(side*.37,.957,.28)],.030,rubber,'vinyl');
    craft.box(side*.207,.965,.348,.058,.054,.063,coal);
  }
  craft.box(-.20,.994,.344,.029,.009,.018,coral,'plastic');
  craft.box(0,.824,.634,.185,.025,.095,0x232c2b,'plastic',.48);
  craft.box(0,.84,.621,.145,.008,.062,0x69817a,'gel',.48);
  const bowEye=v(-.045,.383,1.557);
  craft.tube([v(-.075,.403,1.526),bowEye,v(-.03,.36,1.515)],.012,chrome);
  const hull=craft.finish();scene.add(hull);

  const board=assembly('立式划槳板、彈力行李繩與船槳');
  const boardProfile=[[0,1],[.74,.97],[.95,.8],[1,.62],[1,.43],[.91,.14],[0,0]];
  board.add(loft([[-1.49,.16,.017,.126],[-1.42,.27,.009,.135],[-1.09,.345,0,.136],[-.58,.392,0,.137],
    [.03,.39,.002,.141],[.63,.345,.018,.153],[1.13,.239,.051,.178],[1.42,.118,.092,.198],[1.55,.018,.131,.193]],
    boardProfile,[0xddd9bf,white,teal,teal,ochre,white]),'plastic',white);
  board.add(loft([[-1.29,.14,.126,.142],[-1.17,.26,.136,.15],[-.8,.297,.137,.153],[-.20,.31,.137,.155],[.25,.28,.141,.157],[.42,.19,.148,.159]],
    boardProfile,[0x527e77,0x527e77,0x527e77,0x527e77,0x527e77,0x527e77]),'vinyl',teal);
  for(let i=0;i<18;i++){
    const z=-1.08+i*.073;
    board.box(0,.154,z,.47,.004,.006,0x66918a,'vinyl');
  }
  for(const side of [-1,1]){
    board.tube([v(side*.183,.154,.52),v(-side*.16,.164,.77),v(side*.128,.177,1.01)],.009,coal,'vinyl',8);
  }
  board.tube([v(-.082,.157,0),v(-.06,.188,0),v(.06,.188,0),v(.082,.157,0)],.011,rubber,'vinyl',8);
  board.tube([v(-.21,.198,-.87),v(-.037,.205,-.09),v(.18,.222,.80)],.012,0x404a49);
  const blade=new T.SphereGeometry(1,16,8);blade.scale(.092,.012,.247);blade.rotateY(.26);
  board.add(blade,'plastic',coral,v(.224,.222,.994));
  board.tube([v(-.27,.198,-.86),v(-.21,.198,-.87),v(-.15,.198,-.886)],.016,coal,'vinyl',6);

  function onSand(group,x,z,yaw,lift=0){
    const sample=.13;
    const dx=(groundHeight(x+sample,z)-groundHeight(x-sample,z))/(2*sample);
    const dz=(groundHeight(x,z+sample)-groundHeight(x,z-sample))/(2*sample);
    group.quaternion.setFromUnitVectors(v(0,1,0),v(-dx,1,-dz).normalize());
    group.rotateY(yaw);group.position.set(x,groundHeight(x,z)+lift,z);scene.add(group);
  }
  onSand(board.finish(),12.62,10.02,1.36,.002);

  // Three small swimming rings use different sizes and the family's colours.
  const rings=assembly('三個孩子的泳圈與沙灘桶');
  function swimRing(x,y,z,r,color,tilt){
    const tubeRadius=r*.24;
    const ring=new T.TorusGeometry(r,tubeRadius,12,70);
    ring.rotateX(Math.PI/2);ring.rotateZ(tilt);
    rings.add(ring,'plastic',color,v(x,y,z));
    for(const start of [.49*Math.PI,1.37*Math.PI]){
      const panel=new T.TorusGeometry(r,tubeRadius+.001,12,8,.085*Math.PI);
      panel.rotateZ(start);panel.rotateX(Math.PI/2);panel.rotateZ(tilt);
      rings.add(panel,'plastic',0xf0e6c7,v(x,y,z));
    }
  }
  swimRing(-.56,.078,.07,.275,teal,-.045);
  swimRing(.09,.092,-.03,.248,coral,-.17);
  swimRing(.60,.063,.26,.218,ochre,.045);
  const bucket=new T.LatheGeometry([[0,0],[.083,.002],[.117,.18],[.122,.183],[.121,.194],[.112,.194],[.107,.181],[.078,.014],[0,.014]].map(([x,y])=>new T.Vector2(x,y)),24);
  rings.add(bucket,'plastic',ochre,v(.55,.006,-.43));
  rings.tube([v(.43,.177,-.43),v(.445,.263,-.445),v(.55,.305,-.451),v(.653,.263,-.445),v(.67,.177,-.43)],.007,teal,'plastic',13);
  onSand(rings.finish(),12.56,8.99,.17,.009);

  const dockEnd=v(10.77,1.005,18.72),floatingEnd=v(0,0,0);
  const ropeGeometry=new T.BufferGeometry(),segments=18,sides=6;
  const ropeVertices=new Float32Array((segments+1)*sides*3),ropeNormals=new Float32Array(ropeVertices.length);
  const ropeIndex=[];
  for(let i=0;i<segments;i++)for(let j=0;j<sides;j++){
    const a=i*sides+j,b=i*sides+(j+1)%sides;
    ropeIndex.push(a,b,a+sides,b,b+sides,a+sides);
  }
  ropeGeometry.setAttribute('position',new T.BufferAttribute(ropeVertices,3).setUsage(T.DynamicDrawUsage));
  ropeGeometry.setAttribute('normal',new T.BufferAttribute(ropeNormals,3).setUsage(T.DynamicDrawUsage));
  ropeGeometry.setIndex(ropeIndex);
  const rope=new T.Mesh(ropeGeometry,new T.MeshStandardMaterial({color:0xa4875b,roughness:.95}));
  rope.name='由船首繫至棧橋木樁的纜繩';rope.frustumCulled=false;rope.castShadow=rope.receiveShadow=true;scene.add(rope);
  const up=v(0,1,0),centre=v(0,0,0),tangent=v(0,0,0),right=v(0,0,0),normal=v(0,0,0);
  const ringAngles=Array.from({length:sides},(_,i)=>[Math.cos(i*Math.PI*2/sides),Math.sin(i*Math.PI*2/sides)]);
  function placeRope(){
    floatingEnd.copy(bowEye).applyQuaternion(hull.quaternion).add(hull.position);
    for(let i=0;i<=segments;i++){
      const t=i/segments;
      centre.lerpVectors(dockEnd,floatingEnd,t);centre.y-=.51*t*(1-t);
      tangent.subVectors(floatingEnd,dockEnd);tangent.y-=.51*(1-2*t);tangent.normalize();
      right.crossVectors(tangent,up).normalize();normal.crossVectors(tangent,right).normalize();
      for(let j=0;j<sides;j++){
        const [c,s]=ringAngles[j],k=(i*sides+j)*3;
        for(let axis=0;axis<3;axis++){
          const component=normal.getComponent(axis)*s+right.getComponent(axis)*c;
          ropeNormals[k+axis]=component;ropeVertices[k+axis]=centre.getComponent(axis)+.013*component;
        }
      }
    }
    ropeGeometry.attributes.position.needsUpdate=ropeGeometry.attributes.normal.needsUpdate=true;
  }

  function drift(time,wind){
    const x=11.80+.047*Math.sin(time*.58),z=16.70+.035*Math.sin(.81*time+.2);
    const stern=surface(x,z-1.10,time,wind),bow=surface(x,z+1.10,time,wind);
    const port=surface(x-.46,z,time,wind),starboard=surface(x+.46,z,time,wind);
    hull.position.set(x,(stern+bow+port+starboard)*.25,z);
    hull.rotation.set(-Math.atan2(bow-stern,2.2),.026+.021*Math.sin(time*.47),Math.atan2(starboard-port,.92),'YXZ');
    placeRope();
  }
  drift(0,1);
  return drift;
}
