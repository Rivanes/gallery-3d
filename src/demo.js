import * as T from 'three';
const tau=2*Math.PI;
function cut(){
  const pts=[];
  const loop=(n,r,h,shift=0)=>Array.from({length:n},(_,i)=>{
    const t=(i+shift)*tau/n;return [r*Math.cos(t),h,-r*Math.sin(t)];
  });
  const table=loop(8,.55,.31), star=loop(8,.79,.197,.5);
  const a=loop(32,1,.028), b=loop(32,1,-.028), low=loop(8,.245,-.695,.5);
  const face=(...p)=>{for(let i=2;i<p.length;i++)pts.push(...p[0],...p[i-1],...p[i])};
  face(...table);
  for(let i=0;i<8;i++){
    const j=(i+1)%8,k=i*4;
    face(table[i],star[i],table[j]);
    face(table[i],a[k],star[i]);face(table[j],star[i],a[(k+4)%32]);
    for(let n=k;n<k+4;n++){
      const m=(n+1)%32;
      face(star[i],a[n],a[m]);face(a[n],b[n],b[m],a[m]);
      face(low[i],b[m],b[n]);
    }
    face([0,-.89,0],low[i],b[k]);face([0,-.89,0],b[(k+4)%32],low[i]);
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pts,3));geo.computeVertexNormals();
  return geo;
}
export function sample(){
  const group=new T.Group();
  const gold=new T.MeshStandardMaterial(),gem=new T.MeshStandardMaterial();
  gold.name='Gold';gem.name='Diamond';
  const add=(parent,geometry,mat=gold)=>{
    const mesh=new T.Mesh(geometry,mat);parent.add(mesh);return mesh;
  };
  function lathe(profile,n=64){
    return new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),n);
  }
  const bandProfile=[];
  for(let i=0;i<=80;i++){
    const t=i*tau/80;
    const power=v=>Math.sign(v)*Math.pow(Math.abs(v),.83);
    bandProfile.push([9+.69*power(Math.cos(t)),.84*power(Math.sin(t))]);
  }
  const band=lathe(bandProfile,256);band.rotateX(Math.PI/2);
  add(group,band);
  const stone=cut();
  const post=lathe([[0,-1.7],[.149,-1.7],[.154,-1.68],[.154,-1.2],[.154,-.84],[.154,-.62],[.154,-.44],[.154,-.3],[.154,-.2],[.154,-.095],[.153,-.065],
    [.148,-.042],[.132,-.023],[.106,-.011],[.075,-.004],[.035,-.001],[0,0]],40);
  function radial(a,z,radius,geo,mat=gold){
    const o=add(group,geo,mat);o.rotation.z=-a;
    o.position.set(radius*Math.sin(a),radius*Math.cos(a),z);return o;
  }
  for(const [angle,z,r] of [[0,0,1.01],[.180,.765,.753],[.180,-.765,.753],[.353,0,.915],[.514,0,.65]]){
    const setting=lathe([[.56,-1.28],[.72,-1.28],[.78,-1.22],[1.047,-.237],
      [1.052,-.19],[1.045,-.166],[1.024,-.15],[.88,-.15],[.85,-.173],[.56,-1.28]]);
    for(const sign of angle?[-1,1]:[1]){
      const y=10.01+.13*r;
      radial(sign*angle,z,y,setting).scale.set(r,1,r);
      const jewel=radial(sign*angle,z,y,stone,gem);jewel.scale.setScalar(r);
      jewel.rotateY(.16+angle*sign+z*.24);
    }
  }
  // Shared posts on the mirror planes, with larger primary claws.
  for(const [angle,z,r] of [[.064,.91,.20],[.117,1.37,.151],[.177,0,.156],
      [.249,1.195,.168],[.273,0,.174],[.409,.9,.22],[.461,.62,.155],[.566,.605,.155]]){
    for(const sign of [-1,1])for(const side of z?[-1,1]:[1]){
      const o=radial(sign*angle,z*side,10.51,post);
      // Tuck the feet into the tapered setting.
      if(z>1.1){
        o.rotateX(side*.26);
        o.rotateZ(sign*(angle<.18?.17:-.19));
      }
      o.scale.set(r/.154,1,r/.154);
    }
  }
  return group;
}
