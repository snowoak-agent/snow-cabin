// 雪夜的 3D 雪景（Three.js r160）。座標單位約為公尺；小屋在原點，正門朝 +z。
import * as T from 'three';
import { GREETING, SantaArt } from './santa.js';

let seed = 20261224;
const rnd = (a = 1, b) => { seed = (seed * 1664525 + 1013904223) >>> 0; const r = seed / 4294967296; return b === undefined ? r * a : a + r * (b - a); };
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const h2 = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
const vn = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = sm(0, 1, x - i), v = sm(0, 1, y - j); return mix(mix(h2(i, j), h2(i + 1, j), u), mix(h2(i, j + 1), h2(i + 1, j + 1), u), v); };

const NOISE = `
float h12(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h12(i),h12(i+vec2(1,0)),f.x),mix(h12(i+vec2(0,1)),h12(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}
`;
const fl = x => x.toFixed(4); // GLSL 的浮點數一定要有小數點
const OUT = `\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n`;

// 窗與火的位置
const WIN = { x: -1.5, y: 2.05, z: 2.5, w: 1.8, h: 1.25 }, SIDE = { x: 3.2, y: 2.05, z: -.2, w: 1.3, h: 1.1 };
const DOOR = { x: 1.3, y: 1.55, z: 2.5 };
const CITY = new T.Vector3(-410, 0, -490), HOR = new T.Color('#2b3f61');
const U = { t: { value: 0 }, fire: { value: 1 }, river: { value: 0 }, city: { value: 1 }, px: { value: 1 }, vh: { value: 800 }, door: { value: 0 }, stoke: { value: 0 }, stokeAt: { value: -99 }, marks: { value: Array.from({ length: 32 }, () => new T.Vector4(0, 0, -99, 1)) }, puffs: { value: Array.from({ length: 6 }, () => new T.Vector4(0, 0, 0, -99)) }, eye: { value: new T.Vector3() } };

function ground(x, z) {
  const d = Math.hypot(Math.max(Math.abs(x) - 3.2, 0), Math.max(Math.abs(z) - 2.6, 0));
  let h = (vn(x * .045 + 9, z * .045 + 3) - .45) * 3.2 + (vn(x * .16, z * .16) - .5) * .62;
  h *= sm(1.5, 13, d);
  h += .34 * Math.exp(-d * 1.3);
  h -= sm(-16, -120, z) * 15;
  h += sm(9, 42, x) * 4 * sm(-60, 0, z) + sm(-34, -80, x) * -4;
  return h;
}

/* 幾何收集器：把許多小零件併成一個帶頂點色的網格 */
class Parts {
  constructor() { this.p = []; this.n = []; this.c = []; }
  add(g, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, vary = 0) {
    g = g.index ? g.toNonIndexed() : g;
    g.applyMatrix4(new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), new T.Vector3(1, 1, 1)));
    const c = new T.Color(color); if (vary) c.multiplyScalar(1 + rnd(-vary, vary));
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i++) { this.p.push(P[i]); this.n.push(N[i]); }
    for (let i = 0; i < P.length / 3; i++) this.c.push(c.r, c.g, c.b);
    return this;
  }
  tri(a, b, c, col, up) { // 自由三角形；up 給定時法線偏向上方，讓雪面柔和
    const u = b.clone().sub(a), v = c.clone().sub(a), n = u.cross(v).normalize(); if (n.y < 0) { n.negate(); [b, c] = [c, b]; } // 頂點順序要和法線同側，雪面才不會被當成背面
    if (up) n.lerp(new T.Vector3(0, 1, 0), up).normalize();
    for (const q of [a, b, c]) { this.p.push(q.x, q.y, q.z); this.n.push(n.x, n.y, n.z); this.c.push(col.r, col.g, col.b); }
  }
  geo() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    return g;
  }
}
const box = (w, h, d) => new T.BoxGeometry(w, h, d);
const log = (r, l) => new T.CylinderGeometry(r, r, l, 9);

/* 室外材質：月光之外，再加窗光的暖色；雪地另有投在地上的窗影與細碎閃光 */
const WARM = `
uniform float uFire,uT,uDoor;
vec3 warmAt(vec3 p,vec3 n){
  vec3 c=vec3(0.);
  vec3 v=p-vec3(${fl(WIN.x)},${fl(WIN.y)},${fl(WIN.z)});float d2=dot(v,v);vec3 d=v/sqrt(d2+1e-4);
  c+=vec3(1.,.46,.15)*2.3*smoothstep(-.25,.9,d.z)*(max(dot(n,-d),0.)*.8+.2)/(1.+d2*.42);
  v=p-vec3(${fl(SIDE.x)},${fl(SIDE.y)},${fl(SIDE.z)});d2=dot(v,v);d=v/sqrt(d2+1e-4);
  c+=vec3(1.,.46,.15)*1.5*smoothstep(-.25,.9,d.x)*(max(dot(n,-d),0.)*.8+.2)/(1.+d2*.42);
  v=p-vec3(${fl(DOOR.x)},${fl(DOOR.y)},${fl(DOOR.z)});d2=dot(v,v);d=v/sqrt(d2+1e-4);
  c+=vec3(1.,.46,.15)*2.2*uDoor*smoothstep(-.25,.9,d.z)*(max(dot(n,-d),0.)*.8+.2)/(1.+d2*.42);
  return c*uFire;
}
`;
/* 撥雪：每棵樹記得最近三次被碰的位置（時間、高度、方位），那一帶的雪落下、枝條輕晃，之後慢慢再積回來 */
const TOUCH = `
attribute vec4 aT0,aT1,aT2;uniform float uT;
void touch1(vec4 a,inout vec3 p,inout float off){float t=uT-a.x;if(t<0.||t>150.)return;
  float dy=(position.y-a.y)*.85,c=.5+.5*cos(atan(position.z,position.x)-a.z);float near=exp(-dy*dy)*(.12+.88*c*sqrt(c));
  off=max(off,near*smoothstep(0.,.7,t)*exp(-max(t-12.,0.)*.03));
  float r=length(position.xz),k=exp(-t*1.7);p.x+=sin(t*13.+position.y)*k*.018*position.y*a.w;p.z+=cos(t*11.)*k*.012*position.y*a.w;
  p.y+=near*r*(sin(t*9.)*k*.16+.05*exp(-t*.05))*a.w;}
void touch(inout vec3 p,inout vec3 col){float off=0.;touch1(aT0,p,off);touch1(aT1,p,off);touch1(aT2,p,off);
  float n=fract(sin(dot(floor(position*3.4),vec3(12.98,78.23,37.7)))*43758.5453);
  off=smoothstep(n*.8+.06,n*.8+.24,off)*step(.5,color.r);col=mix(col,vec3(.042,.105,.070),off);p.y-=off*.035;}
`;
function outdoor(opts, snow, tree) {
  const m = new T.MeshStandardMaterial({ roughness: .95, metalness: 0, vertexColors: true, dithering: true, ...opts });
  m.onBeforeCompile = s => {
    s.uniforms.uFire = U.fire; s.uniforms.uT = U.t; s.uniforms.uDoor = U.door; if (snow) s.uniforms.uM = U.marks;
    if (tree) s.vertexShader = TOUCH + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n touch(transformed,vColor);');
    s.vertexShader = 'varying vec3 vW;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 wq=vec4(transformed,1.);
      #ifdef USE_INSTANCING
      wq=instanceMatrix*wq;
      #endif
      vW=(modelMatrix*wq).xyz;`);
    s.fragmentShader = 'varying vec3 vW;\n' + (snow ? 'uniform vec4 uM[32];float dent=0.;\n' : '') + NOISE + WARM + s.fragmentShader
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${snow ? `{float e=.12;vec2 q=vW.xz*vec2(1.1,1.5);float a=fbm(q),bx=fbm(q+vec2(e,0.)),by=fbm(q+vec2(0.,e));
          vec3 wn=inverseTransformDirection(normal,viewMatrix);wn=normalize(wn+vec3(a-bx,0.,a-by)*1.5);
          vec2 tilt=vec2(0.); // 指尖碰過的雪：中間凹、邊緣微微隆起，隨時間被新雪填平
          for(int i=0;i<32;i++){vec4 k=uM[i];float age=uT-k.z;if(age>18.)continue;vec2 o=(vW.xz-k.xy)/k.w;float r2=dot(o,o);if(r2>9.)continue;
            float r=sqrt(r2)*(.88+.24*vn(vW.xz/k.w*2.2+k.z)),f=smoothstep(0.,.35,age)*(1.-smoothstep(3.,18.,age));
            float g=exp(-r*r*1.6),rim=exp(-(r-1.35)*(r-1.35)*7.);tilt+=o/max(r,.05)*(3.2*r*g-14.*(r-1.35)*rim*.16)*f;dent=max(dent,(g-.25*rim)*f);}
          wn=normalize(wn-vec3(tilt.x,0.,tilt.y)*.42);normal=normalize((viewMatrix*vec4(wn,0.)).xyz);}` : ''}`)
      .replace('#include <opaque_fragment>', `
        vec3 wN=inverseTransformDirection(normal,viewMatrix);
        outgoingLight+=diffuseColor.rgb*warmAt(vW,wN);
        ${snow ? `
        outgoingLight*=1.-.34*max(dent,0.);
        { // 窗格投在雪上的光
          vec3 L=vec3(${fl(WIN.x)},2.75,-1.2);float k=(${fl(WIN.z)}-L.z)/max(vW.z-L.z,.01);vec3 q=mix(L,vW,k);
          vec2 w=(q.xy-vec2(${fl(WIN.x)},${fl(WIN.y)}))/vec2(${fl(WIN.w / 2)},${fl(WIN.h / 2)});float s=.05+.028*max(vW.z-${fl(WIN.z)},0.);
          float a=(1.-smoothstep(1.-s*2.,1.+s,abs(w.x)))*(1.-smoothstep(1.-s*2.,1.+s,abs(w.y)));
          a*=1.-.55*(1.-smoothstep(.0,s*1.4,abs(w.x)))*(1.-smoothstep(5.,11.,vW.z));
          a*=step(${fl(WIN.z)},vW.z)*exp(-(vW.z-${fl(WIN.z)})*.12);
          outgoingLight+=diffuseColor.rgb*vec3(1.,.43,.12)*a*.9*uFire;
        }
        if(uDoor>.01){ // 開著的門投在雪上的光
          vec3 L=vec3(${fl(DOOR.x - .25)},2.95,-1.4);float k=(${fl(DOOR.z)}-L.z)/max(vW.z-L.z,.01);vec3 q=mix(L,vW,k);
          vec2 w=(q.xy-vec2(${fl(DOOR.x)},${fl(DOOR.y)}))/vec2(.5*max(uDoor,.05),1.05);w.x+=1.-uDoor;float s=.05+.03*max(vW.z-${fl(DOOR.z)},0.);
          float a=(1.-smoothstep(1.-s*2.,1.+s,abs(w.x)))*(1.-smoothstep(1.-s*2.,1.+s,w.y))*step(${fl(DOOR.z)},vW.z)*exp(-(vW.z-${fl(DOOR.z)})*.15);
          outgoingLight+=diffuseColor.rgb*vec3(1.,.43,.12)*a*1.1*uDoor*uFire;
        }
        { // 雪的閃光
          float dist=length(vW-cameraPosition);vec2 g=vW.xz*34.;vec2 id=floor(g);float r=h12(id);
          float tw=.5+.5*sin(uT*(.6+r*1.6)+r*90.+dist*2.);vec2 f=fract(g)-.5;
          float sp=step(.988,h12(id+7.7))*smoothstep(.4,.05,length(f))*pow(tw,6.);
          outgoingLight+=vec3(.75,.86,1.)*sp*1.3*smoothstep(26.,5.,dist);
        }` : ''}
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => snow ? 'snow' : tree ? 'tree' : 'wood';
  return m;
}

/* 天空 */
const BAND = new T.Vector3(-.2, .52, -.83).normalize(), TAN = new T.Vector3(.62, .68, .28).normalize();
const POLE = BAND.clone().cross(TAN).normalize();
function sky(scene) {
  const m = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, uniforms: { uT: U.t, uRiver: U.river, uCity: U.city, uPole: { value: POLE }, uBand: { value: BAND }, uDir: { value: CITY.clone().setY(12).normalize() } },
    vertexShader: `varying vec3 vD;void main(){vD=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vD;uniform float uT,uRiver,uCity;uniform vec3 uPole,uBand,uDir;${NOISE}
    void main(){vec3 d=normalize(vD);float y=max(d.y,0.);
      vec3 c=mix(vec3(.024,.050,.120),vec3(.0030,.0062,.0200),smoothstep(0.,.62,pow(y,.8)));
      c=mix(vec3(${HOR.r.toFixed(4)},${HOR.g.toFixed(4)},${HOR.b.toFixed(4)}),c,smoothstep(-.02,.24,d.y));
      float b=dot(d,uPole);vec3 e2=cross(uPole,uBand);float a=atan(dot(d,e2),dot(d,uBand));
      vec2 q=vec2(a*3.2-uT*.004,b*5.);float n=fbm(q*1.3+fbm(q*2.1)*1.2);
      float w=exp(-b*b*26.),core=exp(-b*b*150.);
      float dust=smoothstep(.42,.72,fbm(q*vec2(1.5,2.6)+31.))*core;
      float flow=.75+.25*sin(a*9.-uT*.35+n*5.);
      vec3 mw=(vec3(.16,.22,.40)*w*n*n*1.4+vec3(.42,.38,.44)*core*n*n*.62)*(1.-dust*.75)*mix(1.,flow*1.9,uRiver);
      c+=mw*.27*smoothstep(.03,.34,d.y);
      float g=max(dot(d,uDir),0.);
      c+=(vec3(.060,.054,.056)*pow(g,500.)+vec3(.022,.026,.034)*pow(g,60.))*uCity*smoothstep(-.05,.02,d.y);
      c+=(h12(gl_FragCoord.xy+fract(uT))-.5)*.0016;
      gl_FragColor=vec4(c,1.);${OUT}}`
  });
  const s = new T.Mesh(new T.SphereGeometry(1000, 48, 32), m); s.renderOrder = -10; s.frustumCulled = false; scene.add(s);

  const N = 6200, P = [], A = [], C = [];
  for (let i = 0; i < N; i++) {
    let v;
    if (i < N * .5) { // 一半的星聚在銀河上
      const a = rnd(Math.PI * 2), o = (rnd() + rnd() + rnd() - 1.5) * .3;
      v = BAND.clone().multiplyScalar(Math.cos(a)).addScaledVector(POLE.clone().cross(BAND), Math.sin(a)).addScaledVector(POLE, o).normalize();
    } else { const y = rnd(), a = rnd(Math.PI * 2), r = Math.sqrt(1 - y * y); v = new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r); }
    if (v.y < .01) { i--; continue; }
    P.push(v.x * 900, v.y * 900, v.z * 900);
    const mag = Math.pow(rnd(), i < N * .5 ? 7 : 5);
    A.push(1.15 + mag * 3.1, .2 + mag * .95, rnd(100));
    const k = rnd(), c = k < .16 ? [1, .82, .62] : k < .4 ? [1, .95, .87] : k < .75 ? [.86, .92, 1] : [.7, .82, 1]; C.push(...c);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('a', new T.Float32BufferAttribute(A, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3));
  const st = new T.Points(g, new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, vertexColors: true, uniforms: { uT: U.t, uPx: U.px, uRiver: U.river, uPole: { value: POLE }, uBand: { value: BAND } },
    vertexShader: `attribute vec3 a;uniform float uT,uPx,uRiver;uniform vec3 uPole,uBand;varying vec3 vC;varying float vA;
    void main(){vec3 d=normalize(position);float alt=d.y;
      float tw=sin(uT*(.7+fract(a.z)*1.9)+a.z*6.)*.5+.5;tw=mix(tw,sin(uT*2.7+a.z*11.)*.5+.5,.3);
      float an=atan(dot(d,cross(uPole,uBand)),dot(d,uBand)),wave=pow(.5+.5*sin(an*7.-uT*.5+a.z*.02),3.)*exp(-pow(dot(d,uPole),2.)*22.);
      vA=a.y*mix(1.,tw,.55)*smoothstep(.02,.2,alt)*(1.+uRiver*(.35+wave*1.5));vC=color;
      gl_PointSize=a.x*uPx*(1.+.25*tw*step(.7,a.y)+.25*uRiver*wave)*1.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vC;varying float vA;void main(){float r=length(gl_PointCoord-.5)*2.;float g=exp(-r*r*5.)*smoothstep(1.,.6,r);gl_FragColor=vec4(vC*vA*g*1.5,1.);${OUT}}`
  })); st.frustumCulled = false; st.renderOrder = -9; scene.add(st);

  // 偶爾一道流星
  const mg = new T.BufferGeometry(); mg.setAttribute('position', new T.BufferAttribute(new Float32Array(9), 3)); mg.setAttribute('k', new T.Float32BufferAttribute([1, 1, 0], 1));
  const met = new T.Mesh(mg, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { uA: { value: 0 } },
    vertexShader: `attribute float k;varying float vK;void main(){vK=k;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying float vK;uniform float uA;void main(){gl_FragColor=vec4(vec3(.85,.92,1.)*vK*vK*uA,1.);}` }));
  met.frustumCulled = false; met.renderOrder = -8; scene.add(met);
  let born = -99, o, dir;
  const fly = t => {
    const cyc = 31, k = Math.floor(t / cyc);
    if (k !== born && t % cyc > 14) { born = k; o = new T.Vector3(-.45 + h2(k, 1) * .7, .5 + h2(k, 2) * .28, -.85).normalize(); dir = new T.Vector3(-.75, -.42 - h2(k, 3) * .3, 0).normalize(); born = k; met.userData.t = t; }
    const s = (t - (met.userData.t ?? -99)) / 1.5; met.visible = s >= 0 && s < 1; if (!met.visible) return;
    const head = o.clone().addScaledVector(dir, s * .3).multiplyScalar(850), tail = o.clone().addScaledVector(dir, s * .3 - .13 * Math.sin(Math.PI * s)).multiplyScalar(850);
    const side = head.clone().sub(tail).cross(head).normalize().multiplyScalar(.9), p = mg.attributes.position;
    p.setXYZ(0, head.x + side.x, head.y + side.y, head.z + side.z); p.setXYZ(1, head.x - side.x, head.y - side.y, head.z - side.z); p.setXYZ(2, tail.x, tail.y, tail.z); p.needsUpdate = true;
    met.material.uniforms.uA.value = Math.sin(Math.PI * s) * .9;
  };
  fly.wish = (d, t) => { if (met.visible) return false; dir = new T.Vector3(rnd() < .5 ? -.75 : .7, -rnd(.35, .6), 0).applyAxisAngle(V(0, 1, 0), Math.atan2(-d.x, -d.z)).normalize(); o = d.clone().addScaledVector(dir, -.12); born = Math.floor(t / 31); met.userData.t = t; return true; };
  return fly;
}

/* 遠山：一圈圈柔和的稜線，越遠越淡；城市方向留一道低谷 */
function hills(scene) {
  const az0 = Math.atan2(CITY.x, -CITY.z);
  const L = [[140, -1, 6, 1.6, '#1a2945', '#5672a0'], [185, 2, 9, 2.1, '#1d2d4b', '#5672a0'], [240, 5, 12, 2.5, '#20324f', '#52709c'], [310, 9, 17, 3, '#243755', '#4e6a94'], [390, 13, 23, 3.6, '#273b5a', '#486289'], [480, 18, 30, 4.4, '#2a3f5f', '#425a80']];
  L.forEach(([r, lo, amp, f, deep, lit], i) => {
    const S = 420, V = 10, P = [], H = [], I = [];
    for (let s = 0; s <= S; s++) {
      const a = s / S * Math.PI * 2 - Math.PI, cx = Math.cos(a) * f * 2.1 + i * 13.7, cy = Math.sin(a) * f * 2.1 + i * 5.1;
      let h = lo + amp * (.66 * vn(cx, cy) + .26 * vn(cx * 2.3 + 5, cy * 2.3) + .05 * vn(cx * 7, cy * 7));
      let da = Math.abs(a - az0); da = Math.min(da, Math.PI * 2 - da);
      h = mix(h, -3.4 + i * 1.75 + (3.4 - i * .3) * vn(cx * 2.2, cy * 2.2), 1 - sm(.12 + i * .01, .36, da));
      for (let v = 0; v <= V; v++) { const k = v / V; P.push(Math.sin(a) * r, mix(-26, h, k), -Math.cos(a) * r); H.push(h - mix(-26, h, k), a * r); }
      if (s < S) for (let v = 0; v < V; v++) { const q = s * (V + 1) + v; I.push(q, q + V + 1, q + 1, q + 1, q + V + 1, q + V + 2); }
    }
    const g = new T.BufferGeometry(); g.setIndex(I); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('h', new T.Float32BufferAttribute(H, 2));
    const m = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { uA: { value: new T.Color(deep) }, uB: { value: new T.Color(lit) }, uF: { value: HOR }, uK: { value: i } },
      vertexShader: `attribute vec2 h;varying vec2 vH;void main(){vH=h;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 vH;uniform vec3 uA,uB,uF;uniform float uK;${NOISE}
      void main(){float s=.05/(1.+uK*.3);vec2 q=vec2(vH.y+vH.x*.45,vH.x*1.7)*s*.8;float n=fbm(q),n2=fbm(q+vec2(.30,.16));
        float slope=smoothstep(.05,1.05,.5+(n-n2)*2.9),top=exp(-vH.x*(.11-uK*.012));
        float wood=smoothstep(.50,.60,fbm(vec2(vH.y*.045,vH.x*.12)+uK*9.))*smoothstep(1.5,6.,vH.x)*(.55+.45*vn(vec2(vH.y*1.6,vH.x*1.1)/(1.+uK*.4)));
        vec3 c=mix(uA,uB,(slope*.66+.12)*(.25+.75*top));c+=uB*.16*exp(-vH.x*1.6);
        c=mix(c,uA*.5,wood*.7*(1.-uK*.16));
        c=mix(c,uF*.95,smoothstep(3.,15.+uK*2.,vH.x)*(.62+uK*.05));
        c+=(h12(gl_FragCoord.xy)-.5)*.003;gl_FragColor=vec4(c,1.);${OUT}}` });
    const mesh = new T.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -7 + (L.length - i) * -.1 + .5; scene.add(mesh);
  });
}

/* 極遠處的城市：只畫輪廓、霧和幾點燈火，濃淡像呼吸一樣來去 */
function city(scene) {
  const W = 2048, H = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d'); c.fillStyle = '#000'; c.fillRect(0, 0, W, H); c.globalCompositeOperation = 'lighter';
  const env = x => Math.exp(-(((x / W) - .47) ** 2) * 13) * .72 + Math.exp(-(((x / W) - .7) ** 2) * 60) * .3;
  for (const [n, k, red] of [[120, 1, 82], [95, .78, 70]]) for (let i = 0; i < n; i++) {
    const x = rnd(W * .06, W * .94), w = rnd(12, 38), h = (26 + Math.pow(rnd(), 1.6) * 350) * env(x) * k + 14, y = H - h;
    c.fillStyle = `rgb(${red},0,0)`; c.fillRect(x, y, w, h);
    const r = rnd(); // 收分的樓頂、尖塔
    if (r < .4 && h > 80) c.fillRect(x + w * .2, y - h * .07, w * .6, h * .07);
    if (r < .16 && h > 120) { c.fillRect(x + w * .36, y - h * .14, w * .28, h * .08); c.fillRect(x + w * .48, y - h * .27, 2.5, h * .14); }
    for (let a = y + 9; a < H - 18; a += 11) for (let b = x + 4; b < x + w - 4; b += 8) if (rnd() < .085) { c.fillStyle = `rgb(0,${rnd(110, 255) | 0},${rnd(255) | 0})`; c.fillRect(b, a, 3.4, 3.4); }
  }
  const tex = new T.CanvasTexture(cv); tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter; tex.anisotropy = 4;
  const m = new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { map: { value: tex }, uT: U.t, uCity: U.city, uF: { value: HOR } },
    vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 v;uniform sampler2D map;uniform float uT,uCity;uniform vec3 uF;${NOISE}
    void main(){vec2 q=v;q.x+=(vn(vec2(v.y*22.,uT*.25))-.5)*.0016;
      vec4 s=texture2D(map,q);vec4 b=texture2D(map,q,2.6);
      float body=clamp(mix(s.r,b.r,.55)*2.5,0.,1.);
      float lit=smoothstep(1.05,1.65,uCity);float mist=fbm(vec2(v.x*5.-uT*.018,v.y*2.6+uT*.008))-lit*.22;
      float side=smoothstep(0.,.16,v.x)*smoothstep(1.,.84,v.x);
      float a=body*side*smoothstep(-.05,.5,v.y+.2)*(1.-smoothstep(.36,.78,mist)*.8)*uCity;
      vec3 c=vec3(.0125,.023,.052);
      float tw=.45+.55*sin(uT*(.35+b.b*1.3)+s.b*40.+v.x*70.);tw=mix(tw,.86+.14*tw,lit);
      vec3 glow=vec3(1.,.66,.36)*(s.g*1.15+b.g*1.5)*max(tw,.12)*side*(1.-smoothstep(.4,.8,mist)*.75)*uCity;
      gl_FragColor=vec4(c*a*.62+glow*.8,a*.62);${OUT}}`, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor });
  const p = new T.Mesh(new T.PlaneGeometry(250, 56), m); p.position.set(CITY.x, 30, CITY.z); p.lookAt(0, 30, 0); p.renderOrder = -7.9; scene.add(p);
}

/* 樹：一輪一輪下垂的枝條，上面托著雪 */
function pine(hgt, whorls, segs, dens, heavy) {
  const B = new Parts(), greens = ['#2b4a3b', '#213a2d', '#345440'].map(c => new T.Color(c)), whites = ['#e4ecfa', '#d3dff3'].map(c => new T.Color(c)), v = (x, y, z) => new T.Vector3(x, y, z);
  B.add(new T.CylinderGeometry(hgt * .001, hgt * .021, hgt * .97, 6), '#2f241c', 0, hgt * .485, 0);
  for (let k = 0; k < whorls; k++) {
    const u = k / (whorls - 1), y = hgt * (.08 + .885 * Math.pow(u, .95)), R = hgt * .245 * Math.pow(1 - u, .86) + hgt * .014, n = Math.max(5, Math.round(dens * (1 - u * .5))), a0 = rnd(6.28);
    for (let b = 0; b < n; b++) {
      const a = a0 + b / n * 6.283 + rnd(-.2, .2), L = R * rnd(.74, 1.14), dr = L * rnd(.3, .5) * (1.15 - u * .7) * heavy, ca = Math.cos(a), sa = Math.sin(a), wid = L * rnd(.17, .24) + hgt * .004, yy = y + rnd(-.018, .018) * hgt;
      const at = (s, side, lift, back = 0) => { const r = L * (s - back), w = side * wid * Math.pow(Math.sin(Math.PI * (s * .82 + .13)), .8); return v(ca * r - sa * w, yy + L * .12 * s - dr * Math.pow(s, 1.6) - side * side * wid * .55 + lift, sa * r + ca * w); };
      const end = L * .06 + .018, thick = i => (i === segs ? .012 : end) , bare = rnd() < .08;
      for (let i = 0; i < segs; i++) {
        const s0 = i / segs, s1 = (i + 1) / segs, m = (s0 + s1) / 2 + .5 / segs;
        for (const d of [1, -1]) {
          const g = greens[rnd(3) | 0], w = whites[rnd(2) | 0];
          // 針葉：每一節往外岔出尖角
          B.tri(at(s0, 0, 0), at(s0, d * .7, 0), at(s1, 0, 0), g, .2); B.tri(at(s1, 0, 0), at(s0, d * .7, 0), at(s1, d * .7, 0), g, .2); B.tri(at(s0, d * .62, 0), at(Math.min(m, 1.06), d * 1.3, -.02), at(s1, d * .62, 0), g, .2);
          if (bare) continue;
          const q = .8 + .14 * (i % 2);
          B.tri(at(s0, 0, thick(i)), at(s0, d * .8, .012), at(s1, 0, thick(i + 1)), w, .62); B.tri(at(s1, 0, thick(i + 1)), at(s0, d * .8, .012), at(s1, d * .8, .012), w, .62);
          if (segs > 3 && q > .9) B.tri(at(s0, d * .78, .014), at(m, d * 1.12, .006), at(s1, d * .78, .014), w, .62);
        }
      }
    }
  }
  return B.geo();
}
function forest(scene, mobile) {
  const mat = outdoor({ side: T.DoubleSide, roughness: 1 }, false, true), trees = [], cone = new T.ConeGeometry(1.95, 7.1, 9), near = [0, 1, 2].map(i => pine(7, mobile ? 15 : 19, mobile ? 4 : 5, (mobile ? 11 : 14) - i, [1.05, 1.3, .95][i])), big = [mobile ? pine(7, 21, 5, 14, 1.12) : pine(7, 28, 7, 21, 1.12)], far = [0, 1].map(i => pine(7, 11, 2, 9, 1.1 + i * .15));
  const spots = [], fixed = [ // x, z, 高度倍率
    [-9.8, 2.2, 1.15], [-16.5, .5, 1.45], [-5.2, -6, 1.2], [6.6, -3.8, 1.3], [9.6, -7.4, 1.65], [5.2, -8.2, 1.5], [-3.4, -8.8, 1.25], [13.4, -1.8, 1.35], [-19.5, 5, 1.3], [1.2, -11, 1.4], [15.8, 5.6, 1.5], [-20.5, -3, 1.6], [12.4, -12, 1.8], [8.9, 2.4, .42], [-12.8, 10.6, .85]];
  fixed.forEach((f, i) => spots.push([...f, i < 5 ? 2 : 1]));
  const want = mobile ? 210 : 360, EYES = [[6, 17.3, .12], [3.5, 24, .12], [-2, 7, .2]];
  for (let i = 0, g = 0; i < want && g < 9000; g++) {
    const a = rnd(6.283), r = 14 + Math.pow(rnd(), .72) * 104, x = Math.cos(a) * r, z = Math.sin(a) * r;
    if (z > 1 && x > -9 && x < 14 && z < 40) continue;                                 // 鏡頭前方留白
    if (EYES.some(([ex, ez, w]) => { const a = Math.atan2(x - ex, ez - z) - Math.atan2(CITY.x - ex, ez - CITY.z); return Math.abs(a) < w + 2.4 / Math.hypot(x - ex, z - ez); })) continue; // 望向城市的視線
    if (vn(x * .05 + 40, z * .05) < .4 && r > 22) continue;
    if (spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 2.6)) continue;
    spots.push([x, z, rnd(.8, 1.75), r < 24 ? 1 : 0]); i++;
  }
  const put = (geos, list, cast) => geos.forEach((g, k) => {
    const mine = list.filter((_, i) => i % geos.length === k), im = new T.InstancedMesh(g, mat, mine.length), o = new T.Object3D();
    mine.forEach(([x, z, s], i) => { o.position.set(x, ground(x, z) - .25, z); o.rotation.set(rnd(-.03, .03), rnd(6.28), rnd(-.03, .03)); o.scale.set(s * rnd(.92, 1.1), s, s * rnd(.92, 1.1)); o.updateMatrix(); im.setMatrixAt(i, o.matrix);
      const hit = new T.Mesh(cone); hit.matrixAutoUpdate = false; hit.matrix.copy(o.matrix).multiply(new T.Matrix4().makeTranslation(0, 3.7, 0)); hit.matrixWorld.copy(hit.matrix); hit.userData = { kind: 'tree', im, i, slot: 0, last: -9 }; trees.push(hit); });
    for (const a of ['aT0', 'aT1', 'aT2']) { const v = new Float32Array(mine.length * 4); for (let i = 0; i < v.length; i += 4) v[i] = -999; const q = new T.InstancedBufferAttribute(v, 4); q.setUsage(T.DynamicDrawUsage); g.setAttribute(a, q); }
    im.castShadow = cast; im.receiveShadow = cast; im.frustumCulled = false; scene.add(im);
  });
  put(big, spots.filter(s => s[3] === 2), true); put(near, spots.filter(s => s[3] === 1), true); put(far, spots.filter(s => !s[3]), false);
  return trees;
}

/* 小屋 */
function cabin(scene, mobile) {
  const B = new Parts(), wood = '#8a6245', dark = '#5b412f', snow = '#e6eefb', r = .165, P = .295;
  const inHole = (y, a, b, hs) => { let seg = [[a, b]]; for (const [x0, x1, y0, y1] of hs) if (y > y0 - .1 && y < y1 + .1) seg = seg.flatMap(([p, q]) => x1 <= p || x0 >= q ? [[p, q]] : [[p, x0], [x1, q]].filter(([m, n]) => n - m > .06)); return seg; };
  const wh = [WIN.x - WIN.w / 2, WIN.x + WIN.w / 2, WIN.y - WIN.h / 2, WIN.y + WIN.h / 2], door = [.75, 1.85, 0, 2.55];
  for (let i = 0; i < 10; i++) {
    const y = .45 + i * P;
    for (const [a, b] of inHole(y, -3.45, 3.45, [wh, door])) B.add(log(r, b - a), wood, (a + b) / 2, y, 2.5, 0, 0, Math.PI / 2, .16);
    B.add(log(r, 6.9), wood, 0, y, -2.5, 0, 0, Math.PI / 2, .16);
    for (const [a, b] of inHole(y + P / 2, -2.75, 2.75, [[SIDE.z - SIDE.w / 2, SIDE.z + SIDE.w / 2, SIDE.y - SIDE.h / 2, SIDE.y + SIDE.h / 2]])) B.add(log(r, b - a), wood, 3.2, y + P / 2, (a + b) / 2, Math.PI / 2, 0, 0, .16);
    B.add(log(r, 5.5), wood, -3.2, y + P / 2, 0, Math.PI / 2, 0, 0, .16);
  }
  const ridge = 5.5, slope = (ridge - 2.95) / 3.95;
  for (let i = 0; i < 8; i++) { const y = 3.4 + i * P, hw = (ridge - .12 - y) / slope; if (hw < .15) break; for (const z of [2.5, -2.5]) for (const [a, b] of inHole(y, -hw, hw, z > 0 ? [[-.33, .33, 3.72, 4.36]] : [])) B.add(log(r, b - a), wood, (a + b) / 2, y, z, 0, 0, Math.PI / 2, .16); }
  const trim = '#9a7251', frame = (cx, cy, z, w, h, nx, ny, t = .09) => { for (const s of [1, -1]) { B.add(box(t, h + t * 2, .2), trim, cx + s * (w + t) / 2, cy, z); B.add(box(w + t * 2, t, .2), trim, cx, cy + s * (h + t) / 2, z); } for (let i = 1; i < nx; i++) B.add(box(.045, h, .07), trim, cx - w / 2 + w * i / nx, cy, z); for (let i = 1; i < ny; i++) B.add(box(w, .045, .07), trim, cx, cy - h / 2 + h * i / ny, z); };
  frame(WIN.x, WIN.y, 2.6, WIN.w, WIN.h, 2, 2); B.add(box(WIN.w + .42, .09, .34), trim, WIN.x, WIN.y - WIN.h / 2 - .13, 2.72);
  for (const s of [1, -1]) { B.add(box(.05, WIN.h, .46), trim, WIN.x + s * (WIN.w / 2 - .02), WIN.y, 2.5); B.add(box(WIN.w, .05, .46), trim, WIN.x, WIN.y + s * (WIN.h / 2 - .01), 2.5); }
  frame(0, 4.04, 2.6, .5, .5, 2, 2, .07);
  // 側窗轉 90 度
  for (const s of [1, -1]) { B.add(box(.2, SIDE.h + .18, .09), trim, 3.3, SIDE.y, SIDE.z + s * (SIDE.w + .09) / 2); B.add(box(.2, .09, SIDE.w + .18), trim, 3.3, SIDE.y + s * (SIDE.h + .09) / 2, SIDE.z); }
  B.add(box(.07, SIDE.h, .045), trim, 3.3, SIDE.y, SIDE.z); B.add(box(.07, .045, SIDE.w), trim, 3.3, SIDE.y, SIDE.z);
  // 門與門階
  const D = new Parts(); // 門板自成一塊，鉸鏈在右側，往屋裡開
  for (let i = 0; i < 5; i++) D.add(box(.2, 2.22, .08), '#7d5236', -.9 + i * .2, 0, 0, 0, 0, 0, .14);
  for (const y of [.72, -.72]) for (const z of [.055, -.055]) D.add(box(.94, .13, .035), '#5b412f', -.5, y, z);
  for (const z of [.09, -.09]) D.add(new T.SphereGeometry(.05, 10, 8), '#c9a35c', -.9, -.1, z);
  for (const s of [.7, 1.9]) B.add(box(.12, 2.3, .22), trim, s, 1.5, 2.6); B.add(box(1.4, .13, .24), trim, 1.3, 2.62, 2.6);
  B.add(box(1.5, .2, .8), dark, 1.3, .3, 3); B.add(box(1.5, .2, .5), dark, 1.3, .12, 3.5);
  // 屋簷、屋椽、煙囪
  const ang = Math.atan(slope), len = Math.hypot(3.95, ridge - 2.95);
  for (const s of [1, -1]) { B.add(box(len, .1, 6.5), dark, s * 1.975, (ridge + 2.95) / 2 + .05, 0, 0, 0, -s * ang); for (const z of [3.24, -3.24]) B.add(box(len + .1, .2, .08), trim, s * 1.975, (ridge + 2.95) / 2 + .02, z, 0, 0, -s * ang); }
  for (let y = 3.6, k = 0; y < 6.5; y += .22, k++) for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) B.add(box(.42, .205, .4), ['#5b5d66', '#4b4c55', '#6a675f', '#55504c'][rnd(4) | 0], -1.71 + i * .43, y, -2.35 + j * .41, 0, 0, 0, .15);
  B.add(box(1.02, .12, .98), '#5b5d66', -1.5, 6.5, -2.15);
  // 柴堆
  for (let i = 0; i < 3; i++) for (let k = 0; k < 9 - i; k++) B.add(log(rnd(.09, .13), .62), '#94694a', 3.72, .5 + i * .21, .95 + k * .23 + i * .11, 0, 0, Math.PI / 2, .22);
  const outer = new T.Mesh(B.geo(), outdoor()); outer.castShadow = outer.receiveShadow = true; scene.add(outer);
  const leaf = new T.Mesh(D.geo(), outer.material); leaf.position.set(1.82, 1.5, 2.5); leaf.castShadow = leaf.receiveShadow = true; scene.add(leaf);

  // 雪：屋頂、煙囪、窗台、門階、柴堆
  const S = new Parts(), cs = new T.Color(snow);
  const NU = 40, NV = 56, pt = (i, j) => {
    const u = i / NU * 2 - 1, v = j / NV * 2 - 1, x = v * 4.12, z = u * 3.42, edge = Math.pow(Math.max(0, 1 - v ** 12), .45) * Math.pow(Math.max(0, 1 - u ** 14), .45);
    const base = ridge + .1 - Math.sqrt(x * x + .06) * slope, th = (.4 + .13 * vn(x * 1.1 + 3, z * 1.1) + .05 * vn(x * 4, z * 4)) * edge - (Math.abs(v) > .93 ? .1 * (1 - edge) : 0);
    return new T.Vector3(x + Math.sign(x) * .08 * edge * Math.abs(v), base + th, z + .05 * vn(x * 2, 1) * u);
  };
  const grid = []; for (let i = 0; i <= NU; i++) for (let j = 0; j <= NV; j++) grid.push(pt(i, j));
  const rg = new T.BufferGeometry().setFromPoints(grid), id = []; for (let i = 0; i < NU; i++) for (let j = 0; j < NV; j++) { const a = i * (NV + 1) + j; id.push(a, a + NV + 1, a + 1, a + 1, a + NV + 1, a + NV + 2); }
  rg.setIndex(id); rg.computeVertexNormals(); S.add(rg, snow);
  const pile = (w, h, d, x, y, z) => { const g = new T.SphereGeometry(.5, 18, 10); const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const f = q => Math.sign(q) * Math.pow(Math.abs(q * 2), .55) / 2; a.setXYZ(i, f(a.getX(i)) * w, Math.max(a.getY(i), -.12) * h, f(a.getZ(i)) * d); } g.computeVertexNormals(); S.add(g, snow, x, y, z); };
  pile(1.12, .42, 1.06, -1.5, 6.6, -2.15); pile(WIN.w + .44, .2, .36, WIN.x, WIN.y - WIN.h / 2 - .06, 2.75);
  pile(1.5, .26, .8, 1.3, .42, 3.02); pile(1.52, .24, .55, 1.3, .24, 3.52); pile(.72, .34, 2.2, 3.74, 1.05, 1.85); pile(1.44, .13, .26, 1.3, 2.71, 2.64);
  for (const s of [1, -1]) { pile(WIN.w / 2 - .06, .06, .07, WIN.x + s * WIN.w / 4, WIN.y + .03, 2.62); pile(WIN.w / 2 - .06, .11, .1, WIN.x + s * WIN.w / 4, WIN.y - WIN.h / 2 + .02, 2.63); }
  const caps = new T.Mesh(S.geo(), outdoor({ roughness: .9 })); caps.castShadow = caps.receiveShadow = true; scene.add(caps);

  // 雪埋住一半的籬笆
  const F = new Parts(), G = new Parts();
  const posts = [[-5.4, 7.2], [-3.9, 8.1], [-2.3, 8.7], [5.4, 7.7], [6.9, 6.7], [8.2, 5.4], [9.2, 3.9]];
  posts.forEach(([x, z], i) => { const y = ground(x, z); F.add(box(.13, 1.1, .13), '#7c6552', x, y + .36, z, rnd(-.06, .06), rnd(1), rnd(-.06, .06), .15); const g = new T.SphereGeometry(.13, 10, 8); g.scale(1, .75, 1); G.add(g, snow, x, y + .94, z);
    const q = posts[i + 1]; if (q && Math.hypot(q[0] - x, q[1] - z) < 2.4) { const y2 = ground(q[0], q[1]), l = Math.hypot(q[0] - x, q[1] - z), ry = -Math.atan2(q[1] - z, q[0] - x), rz = Math.atan2(y2 - y, l); F.add(box(l, .09, .05), '#7c6552', (x + q[0]) / 2, (y + y2) / 2 + .62, (z + q[1]) / 2, 0, ry, rz); G.add(box(l * .96, .05, .08), snow, (x + q[0]) / 2, (y + y2) / 2 + .69, (z + q[1]) / 2, 0, ry, rz); } });
  for (const [g, m] of [[F, outer.material], [G, caps.material]]) { const k = new T.Mesh(g.geo(), m); k.castShadow = k.receiveShadow = true; scene.add(k); }

  indoors(scene);
  return leaf;
}

/* 室內：只由爐火照亮 */
function indoors(scene) {
  const B = new Parts(), wall = '#a47a52', FX = WIN.x, FZ = -2.02;
  B.add(box(6.2, .1, 4.8), '#7a4b2a', 0, .5, 0); for (let i = 0; i < 9; i++) B.add(box(6.2, .27, .05), wall, 0, .72 + i * .285, -2.32, 0, 0, 0, .13);
  for (let i = 0; i < 9; i++) for (const s of [1, -1]) B.add(box(.05, .27, 4.7), wall, s * 3.02, .72 + i * .285, 0, 0, 0, 0, .13);
  B.add(box(6.2, .08, 4.8), '#6b4326', 0, 3.2, 0); for (let i = -2; i < 3; i++) B.add(box(.16, .2, 4.8), '#5a3820', i * 1.25, 3.08, 0);
  // 石砌壁爐：爐口寬 1.0、高 .85
  const st = ['#8d8378', '#776d64', '#9b8f80', '#6c645e'];
  for (let y = .6, k = 0; y < 3.15; y += .19, k++) for (let x = -1.0 + (k % 2) * .11; x < 1.0; x += .245) {
    if (y > .78 && y < 1.72 && Math.abs(x + .1) < .5) continue;
    if (y > 1.95 && Math.abs(x + .1) > .72) continue;
    B.add(box(.232, .178, .42 + rnd(.05)), st[rnd(4) | 0], FX + x + .1, y, FZ - .02, 0, 0, 0, .16);
  }
  B.add(box(.42, 1.35, .3), '#4b4038', FX - .74, 1.25, FZ - .06); B.add(box(.42, 1.35, .3), '#4b4038', FX + .74, 1.25, FZ - .06); B.add(box(1.4, 1.4, .3), '#4b4038', FX, 2.5, FZ - .06);
  B.add(box(1.05, 1, .04), '#2a1a12', FX, 1.25, FZ - .24); B.add(box(2.3, .13, .56), '#6d4123', FX, 1.92, FZ + .06); B.add(box(2.1, .14, .8), '#8d8378', FX, .66, FZ + .2);
  // 壁爐上：蠟燭、書、小松枝；牆上一幅畫
  for (const [x, h] of [[-.85, .26], [-.68, .17]]) B.add(new T.CylinderGeometry(.035, .04, h, 8), '#f0e2c4', FX + x, 1.985 + h / 2, FZ + .12);
  [['#8d3b2c', .2], ['#3e5a4c', .24], ['#c39a55', .19]].forEach(([c, h], i) => B.add(box(.055, h, .16), c, FX + .58 + i * .065, 1.985 + h / 2, FZ + .1));
  for (let i = 0; i < 26; i++) B.add(new T.ConeGeometry(.05, .2, 4), '#3b5a38', FX - .45 + i * .035, 2.02 + rnd(.03), FZ + .2, rnd(-.8, .8), rnd(6), 1.57 + rnd(-.5, .5), .2);
  for (let i = 0; i < 6; i++) B.add(new T.SphereGeometry(.03, 7, 6), '#c0392b', FX - .36 + i * .15, 2.03, FZ + .29);
  B.add(box(.74, .54, .05), '#6d4123', FX, 2.55, FZ + .24); B.add(box(.62, .42, .05), '#40566f', FX, 2.55, FZ + .26); for (const [x, w, h, c] of [[-.12, .17, .24, '#7f95ab'], [.1, .2, .17, '#93a8bb']]) B.add(new T.ConeGeometry(w, h, 3), c, FX + x, 2.36 + h / 2, FZ + .265, 0, Math.PI, 0);
  // 扶手椅、毯子、地毯、小桌
  const cx = .1, cz = -.75, e = (g, sx, sy, sz) => { g.scale(sx, sy, sz); return g; };
  B.add(e(new T.SphereGeometry(.5, 16, 12), .95, .55, .9), '#7b3b2a', cx, .95, cz); B.add(e(new T.SphereGeometry(.5, 16, 12), .4, 1.35, .95), '#8a4431', cx + .38, 1.35, cz, 0, 0, -.12);
  for (const s of [1, -1]) B.add(e(new T.SphereGeometry(.5, 14, 10), .95, .5, .3), '#8a4431', cx, 1.18, cz + s * .4);
  B.add(e(new T.SphereGeometry(.5, 14, 10), .5, .3, .75), '#d9c7a4', cx + .12, 1.2, cz); B.add(new T.CylinderGeometry(1, 1, .03, 28), '#8c4a35', -1.2, .57, -.6); B.add(new T.CylinderGeometry(.8, .8, .035, 28), '#c9a678', -1.2, .572, -.6);
  // 窗台內側的茶杯
  const CX = WIN.x + .5, CY = WIN.y - WIN.h / 2 + .02; B.add(box(WIN.w + .1, .05, .36), '#8a5a34', WIN.x, CY - .05, 2.24);
  B.add(new T.CylinderGeometry(.075, .055, .13, 18), '#efe6d6', CX, CY + .04, 2.24); B.add(new T.CylinderGeometry(.066, .066, .01, 18), '#6b3a17', CX, CY + .102, 2.24); B.add(new T.TorusGeometry(.04, .011, 6, 14), '#efe6d6', CX + .085, CY + .045, 2.24); B.add(new T.CylinderGeometry(.12, .09, .015, 20), '#efe6d6', CX, CY - .018, 2.24);
  const F = `vec3(${fl(FX)},1.12,${fl(FZ + .16)})`;
  const room = new T.Mesh(B.geo(), new T.ShaderMaterial({ vertexColors: true, side: T.DoubleSide, uniforms: { uT: U.t, uFire: U.fire },
    vertexShader: `varying vec3 vP,vN,vC;void main(){vP=position;vN=normal;vC=color;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vP,vN,vC;uniform float uT,uFire;${NOISE}
    void main(){vec3 v=${F}-vP;float d2=dot(v,v);vec3 d=v/sqrt(d2);float l=max(dot(vN,d),0.);
      float sway=.72+.5*vn(vP.xy*1.3+vP.z*.7+vec2(uT*.5,-uT*.33)); // 牆上緩緩搖晃的影子
      vec3 lamp=vec3(-1.,2.9,.2)-vP;float ld=dot(lamp,lamp);
      vec3 c=vC*(vec3(1.,.42,.12)*(l*.85+.15)*8.5/(1.+d2*1.35)*sway*uFire+vec3(1.,.60,.30)*(.17+.40*max(dot(vN,normalize(lamp)),0.)/(1.+ld*.12)));
      float in_=step(abs(vP.x-(${fl(FX)})),.52)*step(vP.y,1.76)*step(vP.z,${fl(FZ + .02)});c=mix(c,vC*vec3(1.,.3,.07)*uFire*2.6*exp(-max(vP.y-.85,0.)*2.2),in_*.85);
      gl_FragColor=vec4(c,1.);${OUT}}` }));
  scene.add(room);

  // 柴木與餘燼
  const Lg = new Parts(); [[-.13, .84, .06, .12], [.15, .84, .0, -.18], [.0, .95, .03, .32]].forEach(([x, y, z, ry]) => Lg.add(new T.CylinderGeometry(.07, .078, .68, 10), '#fff', FX + x * .4, y, FZ + z, 0, ry, Math.PI / 2 + x * .3));
  scene.add(new T.Mesh(Lg.geo(), new T.ShaderMaterial({ uniforms: { uT: U.t }, vertexShader: `varying vec3 vP,vN;void main(){vP=position;vN=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec3 vP,vN;uniform float uT;${NOISE}void main(){float n=fbm(vP.xy*vec2(13.,26.)+vP.z*20.);float hot=smoothstep(.42,.72,n+.13*sin(uT*.7+vP.x*9.)+(.92-vP.y)*.7);
    gl_FragColor=vec4(vec3(.035,.018,.012)+vec3(1.9,.42,.06)*hot*(.55+.45*vn(vec2(uT*.9,vP.x*7.))),1.);${OUT}}` })));

  const add = (w, h, x, y, z, frag, o = {}) => { const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: o.blend ?? T.AdditiveBlending, uniforms: { uT: U.t, uFire: U.fire, uEye: U.eye, uStoke: U.stoke }, vertexShader: `varying vec2 v;varying vec3 vP;void main(){v=uv;vP=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.);}`, fragmentShader: `varying vec2 v;varying vec3 vP;uniform float uT,uFire,uStoke;uniform vec3 uEye;${NOISE}void main(){${frag}}` })); m.position.set(x, y, z); if (o.ry) m.rotation.y = o.ry; m.renderOrder = o.order ?? 1; scene.add(m); return m; };
  // 燒得很低的火
  for (let i = 0; i < 2; i++) add(.86, .72, FX + (i ? .05 : -.03), 1.2, FZ + .08 + i * .07, `
    vec2 p=vec2((v.x-.5)*2.,v.y);float s=float(${i}*7);float n=fbm(vec2(p.x*2.6+s,p.y*2.2-uT*${i ? '.95' : '.7'}+s));
    float h=(.36+.40*uStoke+.20*vn(vec2(p.x*2.4+s,uT*.6)))*(1.-p.x*p.x*1.05)*(.75+.3*uFire);float f=smoothstep(0.,.42,h-p.y+(n-.5)*.62)*smoothstep(0.,.05,p.y);
    f*=smoothstep(1.,.7,abs(p.x));vec3 c=mix(vec3(1.,.20,.02),vec3(1.,.72,.28),smoothstep(.25,1.,f)*(1.-p.y*.9));gl_FragColor=vec4(c*f*f*(1.-.3*uStoke)*${i ? '.8' : '1.0'},1.);${OUT}`);
  add(1.05, .34, FX, .87, FZ + .17, `vec2 p=(v-.5)*2.;float g=exp(-dot(p,p)*2.6);gl_FragColor=vec4(vec3(1.,.27,.05)*g*.8*uFire,1.);${OUT}`);
  // 火星：每隔幾秒躍起一小撮
  const sp = []; for (let i = 0; i < 16; i++) sp.push(rnd(), rnd(), rnd());
  const sg = new T.BufferGeometry(); sg.setAttribute('position', new T.Float32BufferAttribute(sp, 3));
  const spark = new T.Points(sg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uT: U.t, uVh: U.vh },
    vertexShader: `uniform float uT,uVh;varying float a;void main(){float c=5.5,k=fract(uT/c+floor(position.z*3.)/3.)*c;float l=.9+position.x*.9,s=clamp(k/l,0.,1.);
      vec3 p=vec3(${fl(FX)}+(position.x-.5)*.35+sin(s*7.+position.y*20.)*.07*s+(position.y-.5)*.3*s,.95+s*(.35+position.y*.42),${fl(FZ + .15)}+position.z*.1);
      a=(1.-s)*step(k,l)*smoothstep(0.,.05,s);vec4 q=modelViewMatrix*vec4(p,1.);gl_PointSize=.028*uVh/-q.z;gl_Position=projectionMatrix*q;}`,
    fragmentShader: `varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.55,.18)*a*2.*exp(-r*r*4.),1.);${OUT}}` })); spark.frustumCulled = false; spark.renderOrder = 2; scene.add(spark);
  // 添柴時竄起的一大把火星
  const bp = []; for (let i = 0; i < 70; i++) bp.push(rnd(), rnd(), rnd());
  const bg = new T.BufferGeometry(); bg.setAttribute('position', new T.Float32BufferAttribute(bp, 3));
  const burst = new T.Points(bg, new T.ShaderMaterial({ transparent: true, depthWrite: false, blending: T.AdditiveBlending, uniforms: { uT: U.t, uVh: U.vh, uAt: U.stokeAt },
    vertexShader: `uniform float uT,uVh,uAt;varying float a;void main(){float l=.7+position.x*1.3,s=clamp((uT-uAt-position.z*1.1)/l,0.,1.);
      vec3 p=vec3(${fl(FX)}+(position.x-.5)*.5+sin(s*9.+position.y*30.)*.09*s+(position.y-.5)*.35*s,.92+s*(.3+position.y*.5),${fl(FZ + .12)}+position.z*.14);
      a=(1.-s)*step(.001,s);vec4 q=modelViewMatrix*vec4(p,1.);gl_PointSize=(.02+.018*position.y)*uVh/-q.z;gl_Position=projectionMatrix*q;}`,
    fragmentShader: `varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(1.,.58,.2)*a*2.2*exp(-r*r*4.),1.);${OUT}}` })); burst.frustumCulled = false; burst.renderOrder = 2; scene.add(burst);
  // 燭火
  for (const [x, y] of [[-.85, 2.29], [-.68, 2.2]]) add(.09, .16, FX + x, y, FZ + .13, `vec2 p=vec2((v.x-.5)*2.,v.y);p.x+=sin(uT*2.+${(x * 9).toFixed(2)})*.12*p.y;float f=smoothstep(.45*sin(3.14*pow(p.y,.6))+.01,0.,abs(p.x));gl_FragColor=vec4(vec3(1.,.72,.36)*f*1.3,1.);${OUT}`);
  // 杯口的白煙
  add(.26, .62, CX, CY + .4, 2.24, `vec2 p=vec2((v.x-.5)*2.,v.y);p.x+=(vn(vec2(v.y*3.2-uT*.32,3.))-.5)*1.25*v.y;float w=.13+.3*v.y;
    float n=smoothstep(.35,.75,fbm(vec2(p.x*2.2,v.y*3.2-uT*.42)));float f=exp(-p.x*p.x/(w*w))*smoothstep(0.,.06,v.y)*pow(1.-v.y,1.3)*(.15+n);gl_FragColor=vec4(vec3(1.,.88,.76)*f*.2,1.);${OUT}`, { order: 3 });
  // 玻璃：四角結霜
  const frost = (w, h) => `vec2 p=abs(fract(v*2.)-.5)*2.;vec2 g=v*vec2(${w},${h});float e=max(p.x,p.y);float n=fbm(g*7.)*.6+fbm(g*23.)*.4;float low=1.-fract(v.y*2.);
    float f=smoothstep(.62,1.12,e*.72+p.x*p.y*.34+(n-.5)*.75+low*.06);float near=smoothstep(3.,9.,length(uEye-vP));
    vec3 c=mix(vec3(.62,.56,.56),vec3(1.,.62,.30),.35+near*.4)*(.5+.5*n);gl_FragColor=vec4(c*.8,f*.62);${OUT}`;
  add(WIN.w, WIN.h, WIN.x, WIN.y, 2.56, frost(WIN.w, WIN.h), { blend: T.NormalBlending, order: 4 });
  const amber = `vec2 p=(v-.5)*2.;float n=fbm(v*4.);gl_FragColor=vec4(vec3(1.,.52,.19)*(.62-.26*length(p*vec2(.8,1.))+.2*n)*(.82+.18*uFire),1.);${OUT}`;
  add(SIDE.w, SIDE.h, 3.2, SIDE.y, SIDE.z, amber, { blend: T.NoBlending, ry: Math.PI / 2 }); add(.56, .56, 0, 4.04, 2.5, amber, { blend: T.NoBlending });
  // 窗外的光暈，靠近時退去
  const halo = (w, h, x, y, z, ry, k) => add(w, h, x, y, z, `vec2 p=(v-.5)*2.;float g=pow(max(0.,1.-length(p)),2.6);gl_FragColor=vec4(vec3(1.,.44,.14)*g*${k}*uFire*smoothstep(4.,11.,length(uEye-vP)),1.);${OUT}`, { ry, order: 6 });
  halo(7.5, 6.4, WIN.x, WIN.y, 2.95, 0, '.40'); halo(5.5, 5, 3.62, SIDE.y, SIDE.z, Math.PI / 2, '.26');
}

/* 煙囪的煙 */
function smoke(scene) {
  const n = 26, p = []; for (let i = 0; i < n; i++) p.push(i / n, rnd(), rnd());
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: U.t, uVh: U.vh },
    vertexShader: `uniform float uT,uVh;varying float a,s;void main(){float k=fract(position.x+uT*.034);s=position.y;
      vec3 p=vec3(-1.5+k*k*3.4+sin(k*6.+position.z*6.+uT*.2)*.28*k,6.7+k*6.2,-2.15-k*1.2);a=smoothstep(0.,.07,k)*pow(1.-k,1.6);
      vec4 q=modelViewMatrix*vec4(p,1.);gl_PointSize=min((.55+k*3.4)*uVh/-q.z,420.);gl_Position=projectionMatrix*q;}`,
    fragmentShader: `varying float a,s;uniform float uT;${NOISE}void main(){vec2 p=(gl_PointCoord-.5)*2.;float n=fbm(p*1.5+s*30.+uT*.05);float f=smoothstep(1.,.1,length(p)+(n-.5)*.7);gl_FragColor=vec4(vec3(.105,.135,.205),f*a*.24);${OUT}}` }));
  m.frustumCulled = false; m.renderOrder = 5; scene.add(m);
}

/* 落雪：一個跟著鏡頭走的盒子，雪花在裡面循環 */
function snowfall(scene, count, slow) {
  const p = [], a = []; for (let i = 0; i < count; i++) { p.push(rnd(), rnd(), rnd()); a.push(rnd(), rnd(.55, 1.25), rnd(6.28)); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('a', new T.Float32BufferAttribute(a, 3));
  const layer = (box, size, alpha, share) => {
    const q = new T.BufferGeometry(); q.setAttribute('position', g.attributes.position); q.setAttribute('a', g.attributes.a); q.setDrawRange(0, count * share | 0);
    const m = new T.Points(q, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: U.t, uVh: U.vh, uFire: U.fire, uEye: U.eye, uB: { value: new T.Vector3(...box) } },
      vertexShader: `attribute vec3 a;uniform float uT,uVh;uniform vec3 uB,uEye;varying float vA,vWarm;void main(){
        float t=uT*${slow.toFixed(2)};vec3 w=position*uB;w.y-=t*(.42+a.x*.5);w.x+=t*.16+sin(t*(.35+a.x*.5)+a.z)*.42;w.z+=cos(t*(.28+a.x*.4)+a.z*1.7)*.36;
        vec3 o=uEye-uB*vec3(.5,.42,.5);vec3 q=mod(w-o,uB)+o;vec4 v=viewMatrix*vec4(q,1.);float d=-v.z;
        float inside=step(abs(q.x),4.)*step(abs(q.z),3.3)*step(q.y,6.);
        gl_PointSize=min(${size.toFixed(3)}*a.y*uVh/max(d,.1),uVh*.03);vA=${alpha.toFixed(2)}*smoothstep(.35,1.6,d)*smoothstep(uB.z*.5,uB.z*.3,length(q-uEye))*(1.-inside)*smoothstep(1.,.2,gl_PointSize/(uVh*.034));
        vec3 k=q-vec3(${fl(WIN.x)},${fl(WIN.y)},${fl(WIN.z)});vWarm=step(0.,k.z)/(1.+dot(k,k)*.22);gl_Position=projectionMatrix*v;}`,
      fragmentShader: `varying float vA,vWarm;uniform float uFire;void main(){float r=length(gl_PointCoord-.5)*2.;float f=smoothstep(1.,.15,r);
        gl_FragColor=vec4(mix(vec3(.42,.52,.72),vec3(1.,.62,.32),clamp(vWarm*1.1,0.,.85))*(1.+vWarm*uFire*.6),f*vA);${OUT}}` }));
    m.frustumCulled = false; m.renderOrder = 8; scene.add(m); return m;
  };
  return [layer([26, 16, 26], .034, .85, 1), layer([90, 40, 90], .075, .55, .9)];
}

/* 枝頭滑落的雪：最多同時六捧，uP 是每一捧的位置與開始時間 */
function slides(scene) {
  const p = [], k = []; for (let j = 0; j < 6; j++) for (let i = 0; i < 150; i++) { p.push(rnd(-1, 1), rnd(), rnd(-1, 1)); k.push(j, rnd()); }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('k', new T.Float32BufferAttribute(k, 2));
  const m = new T.Points(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: U.t, uVh: U.vh, uP: U.puffs },
    vertexShader: `attribute vec2 k;uniform float uT,uVh;uniform vec4 uP[6];varying float a;void main(){vec4 o=uP[int(k.x+.5)];float t=uT-o.w-position.y*.6;float s=clamp(t/2.6,0.,1.),big=step(.72,k.y);
      vec3 p=o.xyz+vec3(position.x*(.5+s*.45),(k.y-.6)*.9-(.7*t+(.7+big*.9)*t*t)*(.75+.25*position.y),position.z*(.5+s*.45));a=step(0.,t)*(1.-smoothstep(.45,1.,s))*mix(.42,.8,big);
      vec4 q=modelViewMatrix*vec4(p,1.);gl_PointSize=min(mix(.05+.24*s,.07+.03*k.y,big)*uVh/-q.z,160.)*step(0.,t)*step(s,.999);gl_Position=projectionMatrix*q;}`,
    fragmentShader: `varying float a;void main(){float r=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(vec3(.46,.56,.76),smoothstep(1.,0.,r)*a);${OUT}}` }));
  m.frustumCulled = false; m.renderOrder = 7; scene.add(m);
}

/* 第五幕：耶誕老人的雪橇從右側飛向天頂，拉出賀詞。飛過一次之後，再回到這一幕只留下賀詞。
   路徑先在畫面上以像素計算，再投到遠方的夜空，所以會跟著星空一起緩緩移動，也會被樹和山遮住 */
function greeting(scene) {
  const strip = (n, frag, uni) => {
    const g = new T.BufferGeometry(), uv = [], I = [];
    for (let i = 0; i <= n; i++) { uv.push(i / n, 1, i / n, 0); if (i < n) { const a = i * 2; I.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
    g.setAttribute('position', new T.BufferAttribute(new Float32Array((n + 1) * 6), 3).setUsage(T.DynamicDrawUsage)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(I);
    const m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { map: { value: null }, uA: { value: 0 }, uT: U.t, ...uni },
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform sampler2D map;uniform float uA,uT;${uni.uStep ? 'uniform float uStep;' : ''}${NOISE}void main(){${frag}${OUT}}`,
      blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }));
    m.frustumCulled = false; m.visible = false; m.renderOrder = -7.5; m.userData.n = n; scene.add(m); return m;
  };
  // 剪影是黑的，背後襯一圈微微的月白，才能從夜空裡浮出來
  const rig = strip(8, `vec4 s=texture2D(map,vec2(v.x,v.y*.5+uStep));float edge=smoothstep(0.,.06,v.x)*smoothstep(1.,.94,v.x)*smoothstep(0.,.12,v.y)*smoothstep(1.,.88,v.y);
    float k=smoothstep(.25,.75,s.r);gl_FragColor=vec4(vec3(.125,.165,.255)*s.g*edge*(1.-k)*uA+vec3(.0008,.0012,.003)*k*uA,max(k,.35*s.g*edge)*uA);`, { uStep: { value: 0 } });
  const text = strip(90, `vec4 s=texture2D(map,v);float n=fbm(vec2(v.x*16.-uT*.10,v.y*2.4+uT*.05));
    float a=(s.r*(.55+.6*n)+s.g*.20)*uA;gl_FragColor=vec4(vec3(.50,.57,.72)*a*.25,a*.12);`, {});
  const tex = c => { const t = new T.CanvasTexture(c); t.minFilter = T.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; return t; };
  let ratio = 6;
  const load = () => { const c = SantaArt.words(...GREETING); ratio = c.width / c.height; text.material.uniforms.map.value?.dispose(); text.material.uniforms.map.value = tex(c); };
  rig.material.uniforms.map.value = tex(SantaArt.sleigh()); load();
  document.fonts?.load && Promise.all([document.fonts.load('104px "Cabin Script"', GREETING[0]), document.fonts.load('400 83px "LXGW WenKai TC"', GREETING[1])]).then(load, () => { }); // 字型到了再重畫一次

  let P = null; const q = new T.Vector3();
  const lay = (ref, W, H, wide) => { // ref：第五幕的參考鏡頭。先往左平飛，再轉向天頂
    const [a, m, b] = wide ? [[1, .36], [-.06, .55], [-.20, 1.12]] : [[1, .52], [-.55, .62], [-.92, 1.08]], px = v => [v[0] * W / 2, v[1] * H / 2], [A, M, B] = [px(a), px(m), px(b)], N = 160, tab = [[...A, 0]];
    for (let i = 1; i <= N; i++) { const u = i / N, p = [0, 1].map(k => (1 - u) ** 2 * A[k] + 2 * u * (1 - u) * M[k] + u * u * B[k]), r = tab[i - 1]; tab.push([...p, r[2] + Math.hypot(p[0] - r[0], p[1] - r[1])]); }
    const len = tab[N][2];
    const at = d => { // 以弧長取點，兩端沿切線延伸
      let k = 0; if (d >= len) k = N - 1; else if (d > 0) { let lo = 0, hi = N; while (hi - lo > 1) { const c = lo + hi >> 1; tab[c][2] <= d ? lo = c : hi = c; } k = lo; }
      const p = tab[k], r = tab[k + 1], f = (d - p[2]) / (r[2] - p[2]); return [mix(p[0], r[0], f), mix(p[1], r[1], f)];
    };
    const tw = wide ? clamp(W * .40, 300, H * .80) : W * .80;
    P = { at, len, ref, W, H, tw, rw: wide ? clamp(H * .165, 88, 190) : clamp(W * .27, 84, 150), end: tw + (wide ? W * .045 : W * .06) };
  };
  const place = (mesh, u0, wpx, hpx, wave) => { // u0：左端（前端）的位置
    const n = mesh.userData.n, arr = mesh.geometry.attributes.position;
    for (let i = 0; i <= n; i++) {
      const u = u0 - i / n * wpx, p = P.at(u), r = P.at(u + 3), dx = r[0] - p[0], dy = r[1] - p[1], l = Math.hypot(dx, dy), nx = dy / l, ny = -dx / l, w = wave(i / n);
      for (const s of [1, -1]) { const o = w + s * hpx / 2; q.set((p[0] + nx * o) / (P.W / 2), (p[1] + ny * o) / (P.H / 2), .5).unproject(P.ref).sub(P.ref.position).normalize().multiplyScalar(760).add(P.ref.position); arr.setXYZ(i * 2 + (s < 0 ? 1 : 0), q.x, q.y, q.z); }
    }
    arr.needsUpdate = true;
  };
  let flown = false, wasOn = false;
  const run = (t, s, on, calm, dt) => { // s：進入第五幕後的秒數
    const uT = text.material.uniforms.uA, uR = rig.material.uniforms.uA;
    if (wasOn && !on && s0 > 18) flown = true;
    wasOn = on; s0 = on ? s : 0;
    if (!on || !P) { uT.value = Math.max(0, uT.value - dt / 1.6); uR.value = Math.max(0, uR.value - dt / 1); text.visible = uT.value > 0 && text.visible; rig.visible = uR.value > 0 && rig.visible; return; }
    const { tw, len } = P, th = tw / ratio / .86, ripple = x => Math.sin(x * 9 - t * .7) * P.H * .0032;
    if (flown || calm) { place(text, P.end, tw, th, ripple); uT.value = sm(4, 9, s); rig.visible = false; text.visible = true; if (calm) flown = true; return; }
    // 琴聲一拍 60/71 秒，步伐踩在八分音符上，起伏一小節一次
    const beat = 60 / 71, h = -P.rw * .6 + len * .046 * Math.max(0, s - 3.5), size = 1 - .42 * sm(.45, 1.1, h / len), rw = P.rw * size, gap = rw * .5 + P.H * .004;
    place(rig, h + rw / 2, rw, rw * SantaArt.H / SantaArt.W, () => Math.sin(t * Math.PI * 2 / (beat * 3)) * P.H * .004);
    rig.material.uniforms.uStep.value = Math.floor(t / beat * 2) % 2 ? .5 : 0; uR.value = 1 - sm(.98, 1.12, h / len); rig.visible = uR.value > 0;
    const c = 26 / len, lead = P.end - Math.log(1 + Math.exp((P.end - h + gap) * c)) / c; // 賀詞被拉到定點後柔柔停住
    place(text, lead, tw, th, x => ripple(x) + Math.sin(x * 12 - t * 1.6) * P.H * .004 * (1 - sm(.7, 1, h / len))); uT.value = 1; text.visible = true;
  };
  let s0 = 0;
  return { lay, run, first: () => !flown };
}

function land(scene) {
  const N = 230, P = [], I = [], C = [], f = q => Math.sign(q) * (Math.abs(q) * 26 + Math.pow(Math.abs(q), 2.6) * 124);
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) { const x = f(i / N * 2 - 1), z = f(j / N * 2 - 1); P.push(x, ground(x, z), z); C.push(.82, .885, .98); }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j; I.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1); }
  const g = new T.BufferGeometry(); g.setIndex(I); g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3)); g.computeVertexNormals();
  const m = new T.Mesh(g, outdoor({}, true)); m.receiveShadow = true; scene.add(m);
}

/* 六段詩、六個鏡頭：[起點, 終點, 起始視點, 結束視點, 視角, 主體偏移] */
const V = (x, y, z) => new T.Vector3(x, y, z);
const SHOTS = [
  { p: [V(7.0, 3.2, 18.6), V(5.6, 2.9, 16.4)], l: [V(-1.5, 2.6, 0), V(-1.3, 2.6, 0)], f: 36, s: .15, up: .12 },
  { p: [V(-.75, 2.42, 7.3), V(-1.2, 2.36, 6.2)], l: [V(-1.5, 1.86, 1.5), V(-1.5, 1.78, .5)], f: 33, s: .17, up: .14 },
  { p: [V(-3.4, 2.4, 10.2), V(-4.5, 2.8, 9.4)], l: [V(-9.4, 3.9, 2.2), V(-9.6, 4.3, 2.2)], f: 40, s: .13, up: .1 },
  { p: [V(-1.4, 10.2, 9), V(-2.6, 11.2, 5.5)], l: [V(-43.4, 10.4, -41), V(-42.6, 12.2, -44)], f: 24, s: .12, up: .1 },
  { p: [V(1.6, 2.4, 19.4), V(.6, 2.8, 18.2)], l: [V(-4.4, 19.6, -26), V(-5.6, 23.5, -26)], f: 56, s: .08, up: .06 },
  { p: [V(3.0, 2.5, 21.5), V(4.0, 3.2, 25)], l: [V(-1.4, 5.2, 0), V(-1.2, 6.4, 0)], f: 44, s: .13, up: .08 }
];

export function SnowNight(host, { calm, blink, on = () => {} }) {
  const mobile = Math.min(innerWidth, innerHeight) < 600 || /Android|iPhone|iPad/.test(navigator.userAgent);
  const R = new T.WebGLRenderer({ antialias: !mobile || devicePixelRatio < 2, powerPreference: 'high-performance' });
  R.toneMapping = T.ACESFilmicToneMapping; R.toneMappingExposure = 1.25; R.shadowMap.enabled = true; R.shadowMap.type = T.PCFSoftShadowMap; R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = true;
  host.append(R.domElement);
  const scene = new T.Scene(); scene.fog = new T.FogExp2(HOR, .0085);
  const cam = new T.PerspectiveCamera(36, 1, .1, 1400);
  scene.add(new T.HemisphereLight('#6d8bbd', '#39496b', 1.0));
  const moon = new T.DirectionalLight('#a9c4f5', 1.35); moon.position.set(-16, 21, 9); moon.castShadow = true;
  Object.assign(moon.shadow.camera, { left: -22, right: 22, top: 24, bottom: -18, near: 1, far: 70 }); moon.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048); moon.shadow.bias = -.0006; moon.shadow.normalBias = .05; moon.shadow.radius = 5; scene.add(moon);

  const meteor = sky(scene); hills(scene); city(scene); land(scene);
  const trees = forest(scene, mobile), leaf = cabin(scene, mobile); smoke(scene);
  const flakes = snowfall(scene, mobile ? 3200 : 7000, calm ? .4 : 1); slides(scene); const wish = greeting(scene), refCam = new T.PerspectiveCamera(56, 1, .1, 1400);

  let ratio = Math.min(devicePixelRatio || 1, mobile ? 1.75 : 2), W = 1, H = 1, wide = true;
  const size = () => { W = host.clientWidth || 1; H = host.clientHeight || 1; ratio = Math.min(ratio, Math.max(.7, Math.sqrt(4e6 / (W * H)))); wide = W / H >= 1.1 && W >= 760; R.setPixelRatio(ratio); R.setSize(W, H, false); U.px.value = ratio * clamp(H / 850, .8, 1.5); cam.aspect = W / H; layWish?.(); };
  let layWish = null; size(); new ResizeObserver(size).observe(host);

  let cur = -1, prev = null, at = 0, ease = 1, offs = 0; const mouse = { x: 0, y: 0, sx: 0, sy: 0 };
  if (!calm) addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.x = e.clientX / innerWidth - .5; mouse.y = e.clientY / innerHeight - .5; } });
  const t0 = performance.now() - 40000, now = () => (performance.now() - t0) / 1000;
  const pose = (i, s) => { // 段內緩慢推移
    const S = SHOTS[Math.max(i, 0)], k = calm ? .5 : i < 0 ? .5 - .5 * Math.cos(s * .05) : sm(-6, 34, s) , p = S.p[0].clone().lerp(S.p[1], k), l = S.l[0].clone().lerp(S.l[1], k);
    return { p, d: l.sub(p).normalize(), f: S.f, s: S.s, up: S.up };
  };
  const lens = (c, f, s, up) => { const tan = Math.tan(f * Math.PI / 360), need = wide ? tan : Math.max(tan, tan * .86 / c.aspect); c.fov = Math.min(78, Math.atan(need) * 360 / Math.PI); c.setViewOffset(W, H, wide ? -s * W : 0, wide ? 0 : up * H, W, H); };
  layWish = () => { const p = pose(4, 22); refCam.aspect = W / H; refCam.position.copy(p.p); refCam.lookAt(p.p.clone().add(p.d)); lens(refCam, p.f, p.s, p.up); refCam.updateMatrixWorld(); wish.lay(refCam, W, H, wide); }; layWish();
  const blend = (a, b, k) => ({ p: a.p.clone().lerp(b.p, k), d: a.d.clone().lerp(b.d, k).normalize(), f: mix(a.f, b.f, k), s: mix(a.s, b.s, k), up: mix(a.up, b.up, k) });
  let last = pose(-1, 0), shown = last, slowN = 0, frames = 0, sum = 0, tick0 = performance.now(), raf = 0;

  /* 點擊互動：看不見的簡單形狀負責判斷點到什麼 */
  const block = new T.MeshBasicMaterial({ side: T.DoubleSide }), solid = (g, x, y, z, kind) => { const m = new T.Mesh(g, block); m.position.set(x, y, z); m.updateMatrixWorld(); m.userData.kind = kind; return m; };
  const gable = new T.Shape(); gable.moveTo(-4.1, 2.95); gable.lineTo(4.1, 2.95); gable.lineTo(0, 5.95);
  const house = [solid(box(6.9, 3.1, 5.3), 0, 1.6, -.05, 'wall'), solid(new T.ExtrudeGeometry(gable, { depth: 6.8, bevelEnabled: false }), 0, 0, -3.4, 'wall'), solid(box(1.2, 2.4, .3), DOOR.x, 1.5, 2.66, 'door'), solid(box(WIN.w, WIN.h, .3), WIN.x, WIN.y, 2.66, 'window')];
  const hearth = solid(box(1.7, 1.35, .8), WIN.x, 1.25, -1.9, 'fire'), far = solid(new T.PlaneGeometry(250, 62), CITY.x, 30, CITY.z, 'city'); far.lookAt(0, 30, 0); far.updateMatrixWorld();
  const ray = new T.Raycaster(), targets = [...trees, ...house, far]; ray.far = 1200;
  let doorOpen = false, doorK = 0, stoke = 0, cityAt = Infinity, autoPuff = -99, puffN = 0, markN = 0;
  function hitSnow(r, max) { // 沿著視線找第一個碰到雪地的點
    if (r.direction.y > .12) return null;
    const p = new T.Vector3(); let a = .8;
    for (let b = a; b < Math.min(max, 70); b += .25 + b * .035) { r.at(b, p); if (p.y < ground(p.x, p.z)) { for (let i = 0; i < 8; i++) { const c = (a + b) / 2; r.at(c, p); p.y < ground(p.x, p.z) ? b = c : a = c; } r.at(b, p); return Math.max(Math.abs(p.x) - 3.3, Math.abs(p.z) - 2.7) < 0 ? null : p.clone(); } a = b; }
    return null;
  }
  function pick(x, y) { // 回傳 { kind, obj, point }，沒點到東西就是 null
    ray.setFromCamera(new T.Vector2(x / W * 2 - 1, 1 - y / H * 2), cam);
    const h = ray.intersectObjects(targets, false)[0], d = ray.ray.direction;
    const land = hitSnow(ray.ray, h ? h.distance : 70); if (land) return { kind: 'snow', point: land };
    if (!h) return d.y > .07 ? { kind: 'sky', d: d.clone() } : null;
    let kind = h.object.userData.kind;
    if (kind === 'wall') return null;
    if (kind === 'window') { if (cam.position.distanceTo(h.point) < 7 && !ray.intersectObject(hearth, false).length) return null; kind = 'fire'; }
    if (kind === 'tree' && h.distance > 75) return null;
    return { kind, obj: h.object, point: h.point };
  }
  function brush(tree, point, quiet) {
    const u = tree.userData, t = now(); if (t - u.last < .35) return false; u.last = t;
    const l = point.clone().applyMatrix4(new T.Matrix4().fromArray(u.im.instanceMatrix.array, u.i * 16).invert());
    const a = u.im.geometry.attributes['aT' + u.slot]; u.slot = (u.slot + 1) % 3;
    a.setXYZW(u.i, t, l.y, Math.atan2(l.z, l.x), calm ? .25 : 1); a.needsUpdate = true;
    U.puffs.value[puffN].set(point.x, point.y, point.z, t); puffN = (puffN + 1) % 6;
    if (!quiet) on('tree'); return true;
  }
  function act(x, y, brushing) {
    const h = pick(x, y); if (!h || brushing && h.kind !== 'tree' && h.kind !== 'snow') return null;
    if (h.kind === 'tree') brush(h.obj, h.point);
    else if (h.kind === 'snow') { const far = cam.position.distanceTo(h.point); U.marks.value[markN].set(h.point.x, h.point.z, now(), clamp(far * (brushing ? .018 : .026) * cam.fov / 40, .1, 1.1)); markN = (markN + 1) % 32; if (!brushing) on('snow'); }
    else if (h.kind === 'door') { doorOpen = !doorOpen; on('door', doorOpen); }
    else if (h.kind === 'fire') { const t = now(); stoke = 1; U.stokeAt.value = t - Math.min(.5, U.stoke.value * .9); on('fire'); }
    else if (h.kind === 'city') { if (cityAt === Infinity) cityAt = now(); on('city'); }
    else if (h.kind === 'sky') { if (meteor.wish(h.d, now())) on('sky'); }
    return h.kind;
  }

  function frame() {
    raf = requestAnimationFrame(frame);
    const n = performance.now(), dt = Math.min((n - tick0) / 1000, .5), t = now(), s = t - at; tick0 = n;
    U.t.value = t;
    U.fire.value = .84 + .13 * Math.sin(t * 2.3) * Math.sin(t * 1.27 + 1) + .12 * (vn(t * 3.1, 2) - .5) + .1 * (vn(t * 7.7, 5) - .5);
    U.city.value = .62 + .38 * Math.sin(t * .21 - 1.2) * (cur === 3 ? .55 : 1) + (cur === 3 ? .12 : 0);
    U.river.value += ((cur === 4 ? 1 : cur === 5 ? .45 : .12) - U.river.value) * Math.min(1, dt * .5);
    if (cur === 2 && s > 9 && autoPuff < at) { autoPuff = t; brush(trees[0], V(-8.75, 4.2, 3.35), true); }
    // 門、爐火、城市燈光慢慢回到該有的樣子
    const open = doorOpen ? 1 : 0; if (doorK !== open) { doorK = calm ? open : clamp(doorK + Math.sign(open - doorK) * dt / 1.5); if (Math.abs(doorK - open) < 1e-3) { doorK = open; R.shadowMap.needsUpdate = true; } const e = sm(0, 1, doorK); leaf.rotation.y = -1.75 * e; U.door.value = e; }
    const st = t - U.stokeAt.value; U.stoke.value = stoke * sm(0, .9, st) * (1 - sm(5, 17, st)); if (st > 17) stoke = 0;
    U.fire.value *= 1 + U.stoke.value * .55;
    U.city.value = mix(U.city.value, 1.7, sm(0, 2.2, t - cityAt)); // 點亮後就一直亮著
    // 鏡頭
    const k = calm || !prev ? 1 : sm(0, 1, sm(0, 1, clamp(s / 7.5))), c = pose(cur, s); if (cur < 0) { c.s = wide ? .15 : 0; c.up = wide ? 0 : .2; }
    shown = k < 1 ? blend(prev, c, k) : c;
    if (k < 1) shown.p.y += Math.sin(Math.PI * k) * .5;
    mouse.sx += (mouse.x - mouse.sx) * Math.min(1, dt * 1.6); mouse.sy += (mouse.y - mouse.sy) * Math.min(1, dt * 1.6);
    cam.position.copy(shown.p); cam.position.y = Math.max(cam.position.y, ground(cam.position.x, cam.position.z) + 1.1);
    if (!calm) { cam.position.x += Math.sin(t * .23) * .05; cam.position.y += Math.sin(t * .31) * .035; }
    const look = shown.d.clone().applyAxisAngle(V(0, 1, 0), -mouse.sx * .05); look.y -= mouse.sy * .035; cam.lookAt(cam.position.clone().add(look));
    lens(cam, shown.f, shown.s, shown.up); // 視角，並讓出詩句的位置
    U.eye.value.copy(cam.position); U.vh.value = H * ratio / (2 * Math.tan(cam.fov * Math.PI / 360));
    meteor(t); wish.run(t, s, cur === 4, calm, dt); R.render(scene, cam);
    // 跑不動時降低解析度與雪量
    if (!document.hidden && dt < .4) { sum += dt; if (++frames === 50) { const a = sum / 50; frames = sum = 0; if (a > .027 && slowN < 5) { slowN++; ratio = Math.max(.7, ratio * .82); if (slowN > 2) flakes.forEach(f => f.geometry.setDrawRange(0, f.geometry.drawRange.count * .7 | 0)); size(); } } }
  }
  R.compile(scene, cam); frame();
  R.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); });
  R.domElement.addEventListener('webglcontextrestored', () => { R.shadowMap.needsUpdate = true; frame(); });
  return {
    first: wish.first,
    pick: (x, y) => { const h = pick(x, y); return h && (h.kind === 'door' ? doorOpen ? 'close' : 'door' : h.kind); }, act,
    shot(i) {
      const go = () => { prev = shown; cur = i; at = now(); };
      if (calm) { blink.style.opacity = 1; setTimeout(() => { go(); blink.style.opacity = 0; }, 720); } else go();
    }
  };
}
