import * as T from 'three';

// Model coordinates after normalizing the largest dimension to two units.
export function vertices(root){
  root.updateMatrixWorld(true);
  const pts=[],v=new T.Vector3();
  root.traverseVisible(mesh=>{
    if(!mesh.isMesh)return;
    const a=mesh.geometry.attributes.position;
    for(let i=0;i<a.count;i++){
      v.fromBufferAttribute(a,i).applyMatrix4(mesh.matrixWorld);
      pts.push(v.x,v.y,v.z);
    }
  });
  return new Float32Array(pts);
}

// Long-lens product views. Include perspective depth when fitting the outline.
export function frame(name,pts,camera){
  const axis={top:[0,1,.00001],front:[0,0,1],angle:[.78,.44,1]}[name];
  const eye=new T.Vector3(...axis).normalize();
  const right=new T.Vector3().crossVectors(camera.up,eye).normalize();
  const up=new T.Vector3().crossVectors(eye,right);
  const fov=12;
  const safeY=Math.max(.44,Math.min(.83,1-202/innerHeight));
  const tan=Math.tan(fov*Math.PI/360);
  const wx=tan*camera.aspect*(name==='top'?.815:name==='front'?.936:.82);
  const hy=tan*safeY;
  const p=new T.Vector3();
  let d=3,loX=Infinity,hiX=-Infinity,loY=Infinity,hiY=-Infinity;
  for(let i=0;i<pts.length;i+=3){
    p.fromArray(pts,i);
    const x=p.dot(right),y=p.dot(up),z=p.dot(eye);
    loX=Math.min(loX,x-wx*z);hiX=Math.max(hiX,x+wx*z);
    loY=Math.min(loY,y-hy*z);hiY=Math.max(hiY,y+hy*z);
  }
  d=Math.max(d,(hiX-loX)/(2*wx),(hiY-loY)/(2*hy));
  const target=right.clone().multiplyScalar((loX+hiX)/2).addScaledVector(up,(loY+hiY)/2);
  return {target,position:eye.multiplyScalar(d).add(target),fov};
}

// Approximate area-light penumbra from successively higher slices of the model.
export function contact(pts){
  const n=512,span=4;
  const make=()=>{const a=document.createElement('canvas');a.width=a.height=n;return a.getContext('2d')};
  const ctx=make(),mask=make();
  let ground=Infinity;
  for(let i=1;i<pts.length;i+=3)ground=Math.min(ground,pts[i]);
  for(const [height,blur,opacity] of [[1.8,50,.068],[.44,22,.105],[.12,10,.18],[.036,4,.27],[.009,2,.22]]){
    mask.clearRect(0,0,n,n);
    for(let i=0;i<pts.length;i+=3){
      const h=pts[i+1]-ground;
      if(h>height)continue;
      const r=2+Math.min(14,h*45);
      mask.fillRect(n/2+(pts[i]-.24*h)*n/span-r,n/2+(pts[i+2]+.16*h)*n/span-r,r*2,r*2);
    }
    // Draw the source beyond the canvas and retain only its soft shadow.
    ctx.shadowColor = 'black';
    ctx.shadowBlur = 2 * blur;
    ctx.shadowOffsetX = 2 * n;
    ctx.globalAlpha = opacity;
    ctx.drawImage(mask.canvas, -2 * n, 0);
  }
  const map=new T.CanvasTexture(ctx.canvas);
  const floor=new T.Mesh(new T.PlaneGeometry(span,span),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
  floor.rotation.x=-Math.PI/2;floor.position.y=ground-.0005;
  return floor;
}

