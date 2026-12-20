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

// A running sum keeps the work independent of the penumbra width.
// Transposing each pass lets us use the same code for both axes.
function blurRows(input, output, size, radius) {
  const scale = 1 / (2 * radius + 1);
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = 0;
    for (let x = 0; x < radius; x++) sum += input[row + x];
    for (let x = 0; x < size; x++) {
      if (x + radius < size) sum += input[row + x + radius];
      if (x > radius) sum -= input[row + x - radius - 1];
      output[x * size + y] = sum * scale;
    }
  }
}

export function contact(pts) {
  const size = 512;
  const pixelsPerUnit = size / 4;
  const mask = new Float32Array(size * size);
  const scratch = new Float32Array(mask.length);
  const alpha = new Float32Array(mask.length);
  const layers = [[1.8,50,.068],[.44,22,.105],[.12,10,.18],[.036,4,.27],[.009,2,.22]];
  let ground = Infinity;
  for (let i = 1; i < pts.length; i += 3) ground = Math.min(ground, pts[i]);

  for (const [height, sigma, opacity] of layers) {
    mask.fill(0);
    for (let i = 0; i < pts.length; i += 3) {
      const h = pts[i + 1] - ground;
      if (h > height) continue;
      const radius = 2 + Math.min(14, h * 45);
      const cx = size / 2 + (pts[i] - .24 * h) * pixelsPerUnit;
      const cy = size / 2 - (pts[i + 2] + .16 * h) * pixelsPerUnit;
      const first = Math.max(0, Math.round(cx - radius));
      const last = Math.min(size, Math.round(cx + radius));
      const bottom = Math.min(size, Math.round(cy + radius));
      for (let y = Math.max(0, Math.round(cy - radius)); y < bottom; y++) {
        mask.fill(1, y * size + first, y * size + last);
      }
    }
    // Approximate a Gaussian once when loading the model.
    for (const radius of [sigma - 1, sigma, sigma]) {
      blurRows(mask, scratch, size, radius);
      blurRows(scratch, mask, size, radius);
    }
    for (let i = 0; i < mask.length; i++) {
      alpha[i] += (1 - alpha[i]) * opacity * mask[i];
    }
  }

  const rgba = new Uint8Array(mask.length * 4);
  for (let i = 0; i < alpha.length; i++) rgba[i * 4 + 3] = Math.round(alpha[i] * 255);
  const map = new T.DataTexture(rgba, size, size);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  const material = new T.MeshBasicMaterial({map, transparent:true, depthWrite:false, toneMapped:false});
  const floor = new T.Mesh(new T.PlaneGeometry(4,4), material);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = ground - .0005;
  return floor;
}
