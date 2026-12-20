import * as T from 'three';
import {MeshBVH,MeshBVHUniformStruct,FloatVertexAttributeTexture,shaderStructs,shaderIntersectFunction} from 'three-mesh-bvh';

// One spatial index in world coordinates shared by the polished surfaces.
export function reflections(metal,sweep,phone){
  const tree=new MeshBVHUniformStruct(),normals=new FloatVertexAttributeTexture();
  const uniforms={sweep:{value:sweep},gold:{value:new T.Color(0xffd470)},whiteGold:{value:new T.Color(0xf2eee6)},product:{value:tree},surfaceData:{value:normals},traceMetal:{value:false}};
  if (phone) metal.defines.STUDIO_ONLY = 1;
  metal.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader=`
      precision highp usampler2D;
      precision highp isampler2D;
      ${shaderStructs}
      ${shaderIntersectFunction}
      uniform BVH product;
      uniform sampler2D surfaceData;
      uniform bool traceMetal;
      uniform vec4 sweep;
      uniform vec3 gold,whiteGold;
    `+shader.fragmentShader.replace('#include <color_fragment>',`
      float heightOnScreen=(gl_FragCoord.y-sweep.z)/sweep.w;
      float edge=heightOnScreen-mix(-.18,1.18,sweep.x);
      float amount=1.-smoothstep(-.105,.105,edge);
      diffuseColor.rgb=mix(gold,whiteGold,abs(sweep.y-amount));
      #include <color_fragment>
    `).replace('#include <opaque_fragment>',`
      #ifndef STUDIO_ONLY
      if(traceMetal){
        vec3 wn=inverseTransformDirection(normal,viewMatrix);
        vec3 wo=cameraPosition-inverseTransformDirection(vViewPosition,viewMatrix)*length(vViewPosition);
        vec3 rd=reflect(normalize(wo-cameraPosition),wn);
        vec3 origin=wo+wn*.00016;
        uvec4 face=uvec4(0);
        vec3 hitN=vec3(0.),bary=vec3(0.);
        float side=0.,travel=0.;
        if(bvhIntersectFirstHit(product,origin,rd,face,hitN,bary,side,travel)){
          vec4 info=textureSampleBarycoord(surfaceData,bary,face.xyz);
          vec3 n2=normalize(info.xyz);
          vec3 bounce=reflect(rd,n2);
          vec3 energy=textureCubeUV(envMap,bounce,.23).rgb;
          float closeHit=1.-smoothstep(.0,.21,travel);
          vec3 indirect=energy*diffuseColor.rgb*diffuseColor.rgb*(.82-.32*closeHit);
          if(info.w>.5)indirect=diffuseColor.rgb*(.14+.27*energy);
          outgoingLight=mix(outgoingLight,indirect,.72);
        }
      }
      #endif
      outgoingLight+=vec3(1.,.945,.84)*(.92*exp(-1900.*edge*edge)+.24*exp(-230.*edge*edge));
      #include <opaque_fragment>
    `);
  };
  const setup=root=>{
    const meshes=[];let count=0,total=0;
    root.updateMatrixWorld(true);
    root.traverseVisible(o=>{
      if(!o.isMesh)return;
      meshes.push(o);count+=o.geometry.attributes.position.count;
      total+=o.geometry.index?.count??o.geometry.attributes.position.count;
    });
    uniforms.traceMetal.value=false;
    if(!total||total>1800000||(phone && count>=105000))return;
    const pos=new Float32Array(count*3),data=new Float32Array(count*4),idx=new Uint32Array(total);
    const v=new T.Vector3(),nm=new T.Matrix3();
    let base=0,offset=0;
    for(const o of meshes){
      const g=o.geometry;
      if(!g.attributes.normal)g.computeVertexNormals();
      const p=g.attributes.position;
      nm.getNormalMatrix(o.matrixWorld);
      for(let i=0;i<p.count;i++){
        v.fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld).toArray(pos,3*(base+i));
        v.fromBufferAttribute(g.attributes.normal,i).applyNormalMatrix(nm).toArray(data,4*(base+i));
        data[4*(base+i)+3]=o.material===metal?0:1;
      }
      const n=g.index?.count??p.count;
      for(let i=0;i<n;i++)idx[offset++]=base+(g.index?g.index.getX(i):i);
      base+=p.count;
    }
    const geo=new T.BufferGeometry();
    geo.setIndex(new T.BufferAttribute(idx,1));geo.setAttribute('position',new T.BufferAttribute(pos,3));
    const index=new MeshBVH(geo,{maxLeafTris:6});
    if (!phone) tree.updateFrom(index);
    if(count<105000)bakeVisibility(meshes,metal,index,pos,data);
    if (!phone) normals.updateFrom(new T.BufferAttribute(data,4));
    geo.dispose();uniforms.traceMetal.value=!phone;
  };
  return setup;
}

// Short-range hemispherical visibility. Evaluate once on import, not per frame.
function bakeVisibility(meshes,metal,index,pos,data){
  const directions=Array.from({length:28},(_,i)=>{
    const y=1-2*(i+.5)/28,r=Math.sqrt(1-y*y),a=i*2.399963;
    return new T.Vector3(Math.cos(a)*r,y,Math.sin(a)*r);
  });
  const ray=new T.Ray(),n=new T.Vector3();
  let start=0;
  const shared=new Set();
  for(const mesh of meshes){
    const g=mesh.geometry,len=g.attributes.position.count;
    if(mesh.material===metal){
      if(shared.has(g))mesh.geometry=g.clone();
      shared.add(g);
      const colors=mesh.geometry.attributes.color;
      for(let i=0;i<len;i++){
        const k=i+start;
        n.fromArray(data,4*k);
        ray.origin.fromArray(pos,k*3).addScaledVector(n,.00022);
        let blocked=0,total=0;
        for(const d of directions){
          const weight=n.dot(d);
          if(weight<=0)continue;
          total+=weight;
          ray.direction.copy(d);
          const hit=index.raycastFirst(ray,T.DoubleSide,.00015,.155);
          if(hit)blocked+=weight*(1-T.MathUtils.smoothstep(hit.distance,0,.155));
        }
        const ao=1-.78*(1-Math.max(.18,1-blocked/(total||1))**1.18);
        colors.setXYZ(i,ao,ao,ao);
      }
      colors.needsUpdate=true;
    }
    start+=len;
  }
}

