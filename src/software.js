import * as T from 'three';

// Emergency rasterizer for static jewelry when the browser cannot create WebGL.
export function softwareView(canvas) {
  const ctx = canvas.getContext('2d', {alpha:false});
  if (!ctx) throw Error('Canvas 2D');
  let image, depth, width, height;
  const transform = new T.Matrix4();
  const normalMatrix = new T.Matrix3();
  const normal = new T.Vector3();
  const point = new T.Vector4();
  const position = new T.Vector3();
  const meshes = [];

  function resize() {
    const scale = Math.min(1.25, Math.sqrt(420000 / (innerWidth * innerHeight)));
    width = canvas.width = Math.round(innerWidth * scale);
    height = canvas.height = Math.round(innerHeight * scale);
    image = ctx.createImageData(width,height);
    depth = new Float32Array(width*height);
  }

  function prepare(root,metal) {
    root.updateMatrixWorld(true);
    root.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      const geometry = mesh.geometry;
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      const {position:vertices,normal:normals} = geometry.attributes;
      const world = new Float32Array(vertices.count*3);
      const directions = new Float32Array(world.length);
      normalMatrix.getNormalMatrix(mesh.matrixWorld);
      for (let i=0;i<vertices.count;i++) {
        position.fromBufferAttribute(vertices,i).applyMatrix4(mesh.matrixWorld).toArray(world,3*i);
        normal.fromBufferAttribute(normals,i).applyNormalMatrix(normalMatrix).toArray(directions,3*i);
      }
      const index = geometry.index?.array;
      const groups = Array.isArray(mesh.material) ? geometry.groups :
        [{start:0,count:index?.length ?? vertices.count,materialIndex:0}];
      const materials = [].concat(mesh.material);
      const screen = new Float32Array(world.length);
      const light = new Float32Array(vertices.count);
      for (const group of groups) {
        meshes.push({world,directions,index,screen,light,start:group.start,
          end:group.start+group.count,gem:materials[group.materialIndex]!==metal});
      }
    });
  }

  function render(camera,white) {
    camera.updateMatrixWorld();
    transform.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const pixels = image.data;
    const words = new Uint32Array(pixels.buffer);
    words.fill(0xffe3e3e3);
    depth.fill(Infinity);
    for(const {world,directions,index,screen,light,start,end,gem} of meshes) {
      for(let i=0;i<world.length;i+=3) {
        point.set(world[i],world[i+1],world[i+2],1).applyMatrix4(transform);
        screen[i]=(1+point.x/point.w)*width*.5;
        screen[i+1]=(1-point.y/point.w)*height*.5;
        screen[i+2]=point.z/point.w;
        normal.fromArray(directions,i);
        position.fromArray(world,i).sub(camera.position).normalize().reflect(normal);
        const band = position.y + .28*position.x;
        const key = Math.exp(-12*(band-.46)**2);
        const flag = Math.exp(-36*(band+.26)**2);
        const strip = Math.exp(-42*(position.x+.48)**2);
        light[i/3]=gem ? 100+135*Math.abs(Math.sin(11*band+7*position.z)) :
          192+74*key-138*flag+64*strip;
      }
      for(let i=start;i<end;i+=3) {
        const a=3*(index?index[i]:i), b=3*(index?index[i+1]:i+1), c=3*(index?index[i+2]:i+2);
        const ax=screen[a], ay=screen[a+1], bx=screen[b], by=screen[b+1], cx=screen[c], cy=screen[c+1];
        const area=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
        if(Math.abs(area)<1e-6) continue;
        const x0=Math.max(0,Math.ceil(Math.min(ax,bx,cx)-.5));
        const x1=Math.min(width-1,Math.floor(Math.max(ax,bx,cx)-.5));
        const y0=Math.max(0,Math.ceil(Math.min(ay,by,cy)-.5));
        const y1=Math.min(height-1,Math.floor(Math.max(ay,by,cy)-.5));
        if(x1<x0 || y1<y0) continue;
        const ux=(cy-ay)/area, uy=(ax-cx)/area, vx=(ay-by)/area, vy=(bx-ax)/area;
        for(let y=y0;y<=y1;y++) {
          let u=(x0+.5-ax)*ux+(y+.5-ay)*uy;
          let v=(x0+.5-ax)*vx+(y+.5-ay)*vy;
          for(let x=x0;x<=x1;x++,u+=ux,v+=vx) {
            const w=1-u-v;
            if(u<0 || v<0 || w<0) continue;
            const z=w*screen[a+2]+u*screen[b+2]+v*screen[c+2];
            const pixel=y*width+x;
            if(z>=depth[pixel] || z< -1 || z>1) continue;
            depth[pixel]=z;
            const value=w*light[a/3]+u*light[b/3]+v*light[c/3];
            const offset=4*pixel;
            pixels[offset]=gem?value*.98:value*1.12;
            pixels[offset+1]=gem?value:value*(white?1.09:.94);
            pixels[offset+2]=gem?value*1.06:value*(white?1.05:.56)+Math.max(0,value-210);
          }
        }
      }
    }
    ctx.putImageData(image,0,0);
  }
  return {prepare,render,resize};
}
