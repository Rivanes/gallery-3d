import * as T from 'three';

// Filter high contrast transitions inside facets after tone mapping.
// The input already contains display colours and MSAA coverage.
export function edgeFilter(renderer) {
  const size = new T.Vector2();
  const texture = new T.FramebufferTexture(1, 1);
  const camera = new T.Camera();
  const scene = new T.Scene();
  const material = new T.ShaderMaterial({
    depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { frame: {value: texture} },
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D frame;
      float edgeLuma(vec3 c) { return dot(c, vec3(.2126,.7152,.0722)); }
      void main(){
        vec2 pixel = 1. / vec2(textureSize(frame,0));
        vec2 p = gl_FragCoord.xy * pixel;
        vec3 c = texture2D(frame,p).rgb;
        vec3 left = texture2D(frame,p-vec2(pixel.x,0.)).rgb;
        vec3 right = texture2D(frame,p+vec2(pixel.x,0.)).rgb;
        vec3 up = texture2D(frame,p+vec2(0.,pixel.y)).rgb;
        vec3 down = texture2D(frame,p-vec2(0.,pixel.y)).rgb;
        vec3 average = (left+right+up+down)*.25;
        float detail = abs(edgeLuma(c-average));
        float strength = .58 * smoothstep(.025,.19,detail);
        gl_FragColor = vec4(mix(c,average,strength),1.);
      }`
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled = false;
  scene.add(quad);
  return () => {
    renderer.getDrawingBufferSize(size);
    if (texture.image.width !== size.x || texture.image.height !== size.y) {
      texture.dispose();
      texture.image.width = size.x;
      texture.image.height = size.y;
      texture.needsUpdate = true;
    }
    renderer.copyFramebufferToTexture(texture);
    renderer.render(scene,camera);
  };
}

