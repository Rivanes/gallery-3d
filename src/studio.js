import * as T from 'three';
import { getBVHExtremes, MeshBVH, MeshBVHUniformStruct,shaderStructs,shaderIntersectFunction } from 'three-mesh-bvh';

// Luminaires in the reflection map, expressed as direction, angular spread and radiance.
export function studio(lite=false){
  const w=lite?512:1024,h=w/2,data=new Float32Array(w*h*4);
  const cards=[
    [-2,1.8,1,.63,.54,4.8],[2,1,-1,.44,.74,4.4],
    [.3,1,-2,.54,.19,4.2],[-1,.1,-2,.15,.65,1.5],
    [.2,.55,2,.69,.34,2.65],[-1,-.38,1,.14,.4,1.8],
    [1,-.32,1,.28,.32,1.5],[1,4,0,1.2,.47,3.2]
  ].map(([x,y,z,a,b,p])=>{
    const d=new T.Vector3(x,y,z).normalize(),u=new T.Vector3(-z,0,x).normalize();
    return {d,u,v:d.clone().cross(u),a,b,p}
  });
  const dir=new T.Vector3();
  for(let j=0;j<h;j++)for(let i=0;i<w;i++){
    const lat=Math.PI*((j+.5)/h-.5),lon=2*Math.PI*((i+.5)/w-.5);
    dir.set(Math.cos(lat)*Math.cos(lon),Math.sin(lat),Math.cos(lat)*Math.sin(lon));
    const floor=T.MathUtils.smoothstep(-dir.y,.03,.64);
    let lum=.029+floor*(.45+.53*(1-dir.x*dir.x)+.33*dir.z);
    const strip=Math.exp(-((dir.y+.52+.34*dir.x)**2)/.013);
    lum+=.88*strip*(.5+.5*dir.z);
    for(const {d,u,v,a,b,p} of cards){
      const dot=dir.dot(d);
      if(dot<=0)continue;
      const x=dir.dot(u)/dot/a,y=dir.dot(v)/dot/b;
      lum+=p/(1+(x*x)**4+(y*y)**4)*(.70+.30*Math.min(1,Math.abs(y)));
    }
    // Dark flags break up the large reflections along the shank.
    lum*=1-.83*Math.exp(-((dir.y-.18*dir.x+.29)**2)/.022);
    lum*=1-.73*Math.exp(-((dir.y+.08*dir.z-.06)**2)/.009);
    const idx=4*(j*w+i);
    data[idx]=data[idx+1]=data[idx+2]=lum;data[idx+3]=1;
  }
  const env=new T.DataTexture(data,w,h,T.RGBAFormat,T.FloatType);
  env.mapping=T.EquirectangularReflectionMapping;
  env.wrapS=T.RepeatWrapping;env.needsUpdate=true;
  return env;
}

export function brilliant(geometry,env,phone){
  const copy=geometry.clone();copy.clearGroups();
  copy.computeBoundingSphere();
  const bvh=new MeshBVHUniformStruct();
  const tree = new MeshBVH(copy);
  bvh.updateFrom(tree);
  // One deferred sibling per level and one current node.
  const depth = Math.max(...getBVHExtremes(tree).map(root => root.depth.max));
  const capacity = Math.ceil((depth+1)/8)*8;
  const mat=new T.ShaderMaterial({
    defines: phone ? { SHARED_PATH: 1, BVH_STACK_DEPTH: capacity } : {},
    uniforms:{tree:{value:bvh},studioMap:{value:env},eps:{value:copy.boundingSphere.radius*.000025}},
    vertexShader:`
      varying vec3 localPos, worldPos;
      varying mat3 localToWorld;
      void main(){
        localPos=position;
        localToWorld=mat3(modelMatrix);
        worldPos=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);
      }`,
    fragmentShader:`
      precision highp isampler2D;
      precision highp usampler2D;
      ${shaderStructs}
      ${shaderIntersectFunction}
      uniform BVH tree;
      uniform sampler2D studioMap;
      uniform float eps;
      varying vec3 localPos, worldPos;
      varying mat3 localToWorld;
      float lookup(vec3 d){
        vec2 uv=vec2(atan(d.z,d.x)*0.15915494,asin(clamp(d.y,-1.,1.))*0.31830989)+0.5;
        float light=texture2D(studioMap,uv).r;
        // Small studio spots resolve into moving spectral flashes on the facets.
        vec2 grid=uv*vec2(24.,12.);
        vec2 f=fract(grid)-.5;
        float key=fract(sin(dot(floor(grid),vec2(41.3,17.1)))*311.73);
        float flash=step(.51,key)*exp(-dot(f,f)*74.);
        float card=smoothstep(.04,.28,abs(f.x))*smoothstep(.0,.19,abs(f.y));
        float flag=smoothstep(.02,.20,abs(sin(9.*d.x+6.*d.z)+.38*cos(14.*d.y)));
        float field=light*(.11+.66*card)*(.06+.94*flag);
        float lens=smoothstep(.958,.998,abs(d.y));
        #ifdef SHARED_PATH
        return .038 + (1.-.70*lens)*field + flash*4.2;
        #else
        return .008+(1.-.77*lens)*field+flash*6.4;
        #endif
      }
      #ifdef SHARED_PATH
      // Trace a single path and split the wavelengths at the exit facet.
      vec3 traceRay(vec3 incident, vec3 norm, float ior, mat3 inv){
        vec3 sum = vec3(0.);
      #else
      float traceRay(vec3 incident, vec3 norm, float ior, mat3 inv){
        float sum = 0.;
      #endif
        vec3 dir=refract(incident,norm,1./ior);
        vec3 p=localPos;
        float weight=1.;
        for(int i=0;i<10;i++){
          vec3 ray=normalize(inv*dir);
          vec3 orig=p+ray*eps;
          uvec4 face=uvec4(0);vec3 n=vec3(0.),bary=vec3(0.);
          float side=0.,dist=0.;
          if(!bvhIntersectFirstHit(tree,orig,ray,face,n,bary,side,dist))break;
          p=orig+dist*ray;
          n=normalize(transpose(inv)*n);
          vec3 exitDir=refract(dir,n,ior);
          if(dot(exitDir,exitDir)>.1){
            float cosT=clamp(dot(exitDir,-n),0.,1.);
            float fresnel=.172+.828*pow(1.-cosT,5.);
            #ifdef SHARED_PATH
            float green = lookup(exitDir);
            vec3 blueDir = refract(dir,n,2.437);
            float blue = dot(blueDir,blueDir) > .1 ? lookup(blueDir) : green;
            vec3 spectrum = vec3(lookup(refract(dir,n,2.403)), green, blue);
            sum += weight * (1.-fresnel) * mix(vec3(green), spectrum, .41);
            #else
            sum+=weight*(1.-fresnel)*lookup(exitDir);
            #endif
            weight*=fresnel;
            if(weight<.04)return sum;
          }
          dir=reflect(dir,n);
        }
        return sum+weight*lookup(dir)*.31;
      }
      void main(){
        vec3 I=normalize(worldPos-cameraPosition);
        vec3 N=normalize(cross(dFdx(worldPos),dFdy(worldPos)));
        mat3 inv=inverse(localToWorld);
        #ifdef SHARED_PATH
        vec3 body = pow(traceRay(I,N,2.417,inv), vec3(.90));
        #else
        float g=traceRay(I,N,2.417,inv);
        vec3 body=mix(vec3(g),vec3(traceRay(I,N,2.403,inv),g,traceRay(I,N,2.437,inv)),.41);
        #endif
        float f=.115+.885*pow(1.-clamp(dot(-I,N),0.,1.),5.);
        gl_FragColor=vec4(mix(pow(body,vec3(1.13))*vec3(.96,.99,1.06),vec3(lookup(reflect(I,N))),f),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  mat.addEventListener('dispose',()=>{bvh.dispose();copy.dispose()});
  return mat;
}



