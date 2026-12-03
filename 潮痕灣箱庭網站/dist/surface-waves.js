// Offshore floating objects and the water shader use the same swell in metres.
const waves=[
  [-.29,-.957,1.18,.091,0],
  [.16,-.987,1.92,.045,2.4],
  [-.71,-.704,2.72,.026,.8],
  [.47,-.883,4.2,.011,1.7]
];
export function openWaterHeight(x,z,seconds,wind){
  let level=0;
  for(const [dx,dz,k,height,phase] of waves){
    level+=height*Math.sin((x*dx+z*dz)*k-seconds*Math.sqrt(9.81*k)+phase);
  }
  return .014+level*(.42+.58*wind);
}
export const swellTerms=waves.map(values=>{
  const [dx,dz,k,height,phase]=values.map(n=>n.toFixed(3));
  return `wave(p,vec2(${dx},${dz}),${k},${height},${phase})`;
}).join('+');
