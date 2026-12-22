import {softwareView} from './software.js';
import {edgeFilter} from './edge-filter.js';
import {reflections} from './reflections.js';
import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {studio,brilliant} from './studio.js';
import {frame,vertices,contact} from './frames.js';


const $=q=>document.querySelector(q);
let timer;
function message(text,stay=false){
  clearTimeout(timer);$('#note').textContent=text;
  if(!stay)timer=setTimeout(()=>$('#note').textContent='',3800);
}
const pageURL = new URL(location.href);
const sessionKey = 'gallery-149:' + location.pathname + ':' + pageURL.searchParams.get('model');
const mode = pageURL.searchParams.get('lite') || '0';
document.body.dataset.mode = mode;
let stage = 'Start', details = '', pendingLoss = false;
if (pageURL.searchParams.has('lite')) {
  pageURL.searchParams.delete('lite');
  try { history.replaceState(null,'',pageURL.href); } catch {}
}
try {
  if (mode !== '0') details = sessionStorage.getItem(sessionKey) || '';
  sessionStorage.removeItem(sessionKey);
} catch {}
function diagnostic(){
  if ($('#diagnostic')) return;
  const btn = document.createElement('button');
  btn.id = 'diagnostic';
  btn.className = 'back';
  btn.textContent = 'Szczegóły 3D';
  btn.onclick = () => alert('Galeria 1.4.10 • ' + ['WebGL','WebGL uproszczony','CPU'][mode] + '\n' + details);
  $('header').append(btn);
}
if (mode !== '0' || pageURL.searchParams.has('debug')) diagnostic();
const software = mode === '2';
const lite = software || mode === '1';
let stopped = false;

function recover(reason) {
  if (stopped) return;
  stopped = true;
  console.warn(reason);
  const c = $('canvas');
  details += (lite ? software ? 'CPU' : 'WebGL uproszczony' : 'WebGL') +
    ' • ' + stage + ' • ' + c.width + '×' + c.height + '\n' + String(reason).slice(0,400) + '\n';
  if (!software) {
    const next = lite ? '2' : '1';
    try { sessionStorage.setItem(sessionKey, details); } catch {}
    pageURL.searchParams.set('lite',next);
    location.replace(pageURL.href);
    return;
  }
  diagnostic();
  document.body.classList.add('loading');
  const item = window.GALLERY_ASSETS?.find(entry => entry.model === pageURL.searchParams.get('model'));
  if (item?.thumbnail) {
    const preview = new Image();
    preview.alt = item.name;
    preview.src = item.thumbnail;
    $('main').replaceChildren(preview);
  }
  message('Podgląd 3D jest chwilowo niedostępny.', true);
  const retry = document.createElement('button');
  retry.textContent = 'Spróbuj ponownie';
  retry.onclick = () => {
    try { sessionStorage.removeItem(sessionKey); } catch {}
    pageURL.searchParams.delete('lite');
    location.replace(pageURL.href);
  };
  $('#note').append(retry);
}

// The studio is static. Sample the prefiltered atlas without floating-point render targets.
async function lighting(){
  const response = await fetch('./studio.bin?v=1');
  if (!response.ok) throw Error('HTTP '+response.status);
  const bytes = await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const red = new Uint16Array(bytes);
  if (red.length !== 768*1024) throw Error('Rozmiar mapy światła');
  const rgba = new Uint16Array(red.length*4);
  for (let i=0;i<red.length;i++) {
    rgba[4*i]=rgba[4*i+1]=rgba[4*i+2]=red[i];
    rgba[4*i+3]=0x3c00;
  }
  const map = new T.DataTexture(rgba,768,1024,T.RGBAFormat,T.HalfFloatType);
  map.mapping=T.CubeUVReflectionMapping;
  map.minFilter=map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

function start(){
  const canvas=$('canvas'),params=new URLSearchParams(location.search);
  if(params.has('embed'))document.body.classList.add('clean');
  stage = software ? 'Start CPU' : 'Start WebGL 2';
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    if (stopped) return;
    if (document.hidden) pendingLoss = true;
    else recover('Utrata kontekstu WebGL');
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && pendingLoss && !stopped) location.reload();
  });
  const cpu = software ? softwareView(canvas) : null;
  const renderer = software ? null : new T.WebGLRenderer({canvas, antialias: !lite, alpha: false});
  if (renderer) {
  renderer.debug.onShaderError = (gl,program,vs,fs) => {
    recover('Shader • ' + [gl.getShaderInfoLog(fs),gl.getShaderInfoLog(vs),gl.getProgramInfoLog(program)].filter(Boolean).join(' '));
  };
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=0.79;
  renderer.setClearColor(0xe3e3e3);
  }
  addEventListener('pagehide', () => {
    stopped = true;
    renderer?.dispose();
    renderer?.forceContextLoss();
  });
  addEventListener('pageshow', event => {
    if (event.persisted && stopped) location.reload();
  });
  stage = 'Oświetlenie';
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(26,1,.05,160);
  const controls=new OrbitControls(camera,canvas);
  controls.enablePan=false;controls.enableDamping=true;controls.dampingFactor=.12;
  controls.autoRotateSpeed=1.2;controls.minDistance=1.35;controls.maxDistance=30;
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height, innerWidth, innerHeight) <= 600;
  const filter = phone && !lite ? edgeFilter(renderer) : null;
  const atlas = phone && !lite ? lighting().catch(error => {
    console.warn('Oświetlenie lokalne',error);
    return null;
  }) : null;
  const env=software ? null : studio(lite);
  async function setupLight(){
    if (software) return;
    scene.environment = await atlas;
    if (scene.environment || stopped) return;
    if (lite && !renderer.extensions.has('EXT_color_buffer_float') && !renderer.extensions.has('EXT_color_buffer_half_float')) {
      scene.add(new T.HemisphereLight(0xffffff,0xddddff,2));
      const key = new T.DirectionalLight(0xffffff,3);
      key.position.set(1,2,3);
      scene.add(key);
      return;
    }
    const pmrem=new T.PMREMGenerator(renderer);
    try { scene.environment=pmrem.fromEquirectangular(env).texture; }
    finally { pmrem.dispose(); }
  }
  const metal=new T.MeshStandardMaterial({metalness:1,roughness:.145,envMapIntensity:.91,vertexColors:true});
  const sweep=new T.Vector4(0,0,0,1);
  const reflectScene=software ? null : reflections(metal,sweep,phone || lite);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const vp=new T.Matrix4();
  let wipe=null,flight=null;
  let shadow,points,shot,object,dirty=true,distance=6;
  const buttons=[...document.querySelectorAll('.metal')];
  function color(i){
    if(wipe?.to===i)return;
    const now=performance.now();
    if(software || reduced.matches){
      wipe=null;sweep.set(0,i,0,1);
    }else if(wipe){
      // Reverse from the current boundary on a second click.
      wipe={to:i,start:now,offset:wipe.progress,progress:wipe.progress};
    }else if(i!==sweep.y){
      wipe={to:i,start:now,offset:0,progress:0};
    }
    buttons.forEach((b,j)=>b.setAttribute('aria-pressed',j===i));dirty=true;
  }
  buttons.forEach((b,i)=>b.onclick=()=>color(i));color(0);
  function paint(t){
    const direction=wipe.to===sweep.y?-1:1;
    const u=wipe.offset+direction*Math.max(0,t-wipe.start)/1150;
    dirty=true;
    if(reduced.matches||(direction>0?u>=1:u<=0)){
      sweep.set(0,wipe.to,0,1);wipe=null;return;
    }
    wipe.progress=u;
    // Fit the sweep to the projected visible height, even in macro and top views.
    camera.updateMatrixWorld();
    const e=vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse).elements;
    let lo=1,hi=-1;
    const stride=3*Math.max(1,Math.ceil(points.length/180000));
    for(let i=0;i<points.length;i+=stride){
      const x=points[i],y=points[i+1],z=points[i+2];
      const w=e[3]*x+e[7]*y+e[11]*z+e[15];
      if(w<=0)continue;
      const h=(e[1]*x+e[5]*y+e[9]*z+e[13])/w;
      lo=Math.min(lo,h);hi=Math.max(hi,h);
    }
    const half=canvas.height*.5;
    sweep.set(T.MathUtils.smoothstep(u,0,1),sweep.y,(1+Math.max(-1,lo))*half,
      Math.max(1,(Math.min(1,hi)-Math.max(-1,lo))*half));
  }
  function release(root){
    root.traverse(o=>{
      if(!o.isMesh)return;
      o.geometry.dispose();
      for(const m of [].concat(o.material))if(m!==metal)m.dispose();
    });
  }
  function show(root){
    const bounds=new T.Box3().setFromObject(root,true),size=bounds.getSize(new T.Vector3());
    const scale=2/Math.max(...size);
    if(!(scale>0&&Number.isFinite(scale)))throw Error('Pusty model');
    const group=new T.Group();group.add(root);group.scale.setScalar(scale);
    group.position.copy(bounds.getCenter(new T.Vector3())).multiplyScalar(-scale);
    stage = 'Materiały i diamenty';
    const diamonds=new Map(),old=new Set();
    root.traverse(o=>{
      if(!o.isMesh)return;
      if(!o.geometry.attributes.color){
        const rgb=new Float32Array(o.geometry.attributes.position.count*3).fill(1);
        o.geometry.setAttribute('color',new T.BufferAttribute(rgb,3));
      }
      const map=m=>{
        old.add(m);
        const names=m.name+' '+o.name;
        if(!/diamond|diament|colorless|brilliant|brylant|gem|kamie[nń]|crystal|round|oval|marquise|pear|princess/i.test(names)||/gold|metal|złot|silver/i.test(m.name))return metal;
        if (!diamonds.has(o.geometry)) {
          const gem = lite
            ? new T.MeshStandardMaterial({color:0xf2f6ff, flatShading:true, metalness:.65, roughness:.14, envMapIntensity:1.55})
            : brilliant(o.geometry,env,phone);
          diamonds.set(o.geometry,gem);
        }
        return diamonds.get(o.geometry);
      };
      o.material=Array.isArray(o.material)?o.material.map(map):map(o.material);
    });
    for(const m of old){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose()}
    if(object){scene.remove(object);release(object)}
    scene.add(group);object=group;
    if(shadow){scene.remove(shadow);shadow.geometry.dispose();shadow.material.map.dispose();shadow.material.dispose()}
    stage = 'Odbicia i cień';
    if (!lite) reflectScene(group);
    points=vertices(group);
    if (software) cpu.prepare(group,metal);
    else { shadow=contact(points);scene.add(shadow); }
    move(null,false);
    stage = 'Pierwsza klatka';
  }
  function spin(value){
    if(value){shot=null;flight=null}
    controls.autoRotate=value;$('#spin').setAttribute('aria-pressed',value);dirty=true;
  }
  function move(name,animate=true){
    spin(false);shot=name;
    const dest=name?frame(name,points,camera):{
      position:new T.Vector3(-.87,.87,1).setLength(distance),target:new T.Vector3(),fov:26
    };
    const position=camera.position.clone(),target=controls.target.clone();
    controls.enableDamping=false;controls.update();controls.enableDamping=true;
    camera.position.copy(position);controls.target.copy(target);
    const a=new T.Spherical().setFromVector3(position.sub(target));
    const b=new T.Spherical().setFromVector3(dest.position.sub(dest.target));
    const turn=b.theta-a.theta;
    b.theta=a.theta+Math.atan2(Math.sin(turn),Math.cos(turn));
    const lens=f=>Math.log(Math.tan(f*Math.PI/360));
    flight={start:performance.now(),a,b,target,end:dest.target,lensA:lens(camera.fov),lensB:lens(dest.fov)};
    if(!animate||reduced.matches){fly(Infinity);controls.update()}
  }
  function fly(t){
    const {start,a,b,target,end,lensA,lensB}=flight;
    const u=reduced.matches?1:T.MathUtils.smootherstep(t-start,0,980);
    const mix=(x,y)=>T.MathUtils.lerp(x,y,u);
    controls.target.lerpVectors(target,end,u);
    camera.position.setFromSphericalCoords(u===1?b.radius:a.radius*(b.radius/a.radius)**u,mix(a.phi,b.phi),mix(a.theta,b.theta)).add(controls.target);
    camera.fov=Math.atan(Math.exp(mix(lensA,lensB)))*360/Math.PI;
    camera.updateProjectionMatrix();dirty=true;
    if(u===1)flight=null;
  }
  function resize(){
    if (stopped || !innerWidth || !innerHeight) return;
    const prev=distance;
    camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();
    distance=Math.max(6.48,4.35/camera.aspect);
    controls.maxDistance=distance*5;
    if(shot||flight)move(shot,!!flight);
    else camera.position.sub(controls.target).multiplyScalar(distance/prev).add(controls.target);
    // Keep a single render scale throughout orbit, zoom and idle.

    const scale = lite ? 1 : phone ? 1.4 : 1.8;
    if (software) { cpu.resize(); dirty=true; return; }
    renderer.setDrawingBufferSize(innerWidth,innerHeight,Math.min(scale, Math.sqrt(2600000 / (innerWidth * innerHeight))));
    dirty=true;
  }
  addEventListener('resize',resize);resize();
  controls.addEventListener('change',()=>{dirty=true});
  controls.addEventListener('start',()=>{flight=null;shot=null;spin(false);closeMenu()});
  $('#reset').onclick=()=>move(null);$('#spin').onclick=()=>spin(!controls.autoRotate);
  $('#full').onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen()}catch{message('Pełny ekran niedostępny w tej przeglądarce.')}};
  const menu=$('#shots'),photo=$('#photo');
  function closeMenu(){menu.hidden=true;photo.setAttribute('aria-expanded',false)}
  photo.onclick=()=>{
    menu.hidden=!menu.hidden;
    photo.setAttribute('aria-expanded',String(!menu.hidden));
  };
  document.addEventListener('click',e=>{if(!photo.contains(e.target))closeMenu()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')closeMenu()});
  for(const btn of menu.querySelectorAll('button'))btn.onclick=()=>{
    move(btn.dataset.view);
    closeMenu();photo.focus({preventScroll:true});
  };
  document.querySelectorAll('button[title]').forEach(b=>b.setAttribute('aria-label',b.title));
  let request=0;
  async function load(file){
    if(!file)return;
    const token=++request;
    message('Wczytuję model…',true);
    try{
      const data=await file.arrayBuffer();
      if(new DataView(data).getUint32(0,true)!==0x46546c67)throw Error('GLB');
      const manager=new T.LoadingManager();
      manager.setURLModifier(url=>{if(/^(blob:|data:)/.test(url))return url;throw Error('Zewnętrzne zasoby')});
      const glb=await new GLTFLoader(manager).parseAsync(data,'');
      if(token!==request){release(glb.scene);return}
      if (!stopped) {
        try {
          stage = 'Oświetlenie';
          await setupLight();
          if (!stopped) show(glb.scene);
        } catch (error) { recover(error); }
      }
    }catch(error){console.warn(error);message('Nie udało się otworzyć modelu. Wybierz samodzielny GLB bez kompresji Draco.')}
  }
  stage = 'Wczytywanie GLB';
  const model=params.get('model');
  if(model){
    const url=new URL(model,location.href);
    if(url.origin===location.origin && /\.glb$/i.test(url.pathname)){
      fetch(url).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.blob()})
        .then(load).catch(()=>message('Nie udało się pobrać modelu.',true));
    }else message('Nieprawidłowy adres modelu.',true);
  }else message('Wybierz model w galerii.',true);
  let prev=0;
  function tick(t){
    if (stopped || pendingLoss) return;
    try {
    if(flight)fly(t);
    controls.update(Math.min(.05,(t-prev)*.001));prev=t;
    if(wipe)paint(t);
    if (dirty && software && object) {
      cpu.render(camera, sweep.y);
      dirty = false;
    }
    if(dirty&&shadow){const elevation=(camera.position.y-controls.target.y)/controls.getDistance();
      shadow.material.opacity=.76*T.MathUtils.smoothstep(elevation,.035,.42)*(1-.8*T.MathUtils.smoothstep(elevation,.72,1));
      shadow.visible=shadow.material.opacity>0;renderer.render(scene,camera);
      if (stopped || pendingLoss) return;
      if (filter) filter();
      dirty=false}
    if (object && !stopped && !pendingLoss && stage === 'Pierwsza klatka') {
      if (renderer?.getContext().isContextLost()) return;
      document.body.classList.remove('loading');
      message('');
      stage = 'Wyświetlanie modelu';
    }
    } catch (error) { recover(error); return; }
    requestAnimationFrame(tick);
  }
  tick(0);
}
try { start(); } catch (error) { recover(error); }

