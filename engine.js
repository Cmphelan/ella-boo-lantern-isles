// Engine: per-pixel lit storybook renderer (shadow map, bump, rim light, bloom), solids, mesh builder, particles.
'use strict';
const V3 = THREE.Vector3;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const dampAng = (a, b, k, dt) => a + angDiff(b, a) * (1 - Math.exp(-k * dt));
const hyp = Math.hypot;
function rngFrom(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const rgb = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

// ---------- shared uniforms ----------
const NL = 4;
const U = {
  uSun: { value: new V3(.4, .8, .3).normalize() }, uSunC: { value: new V3(1, .9, .7) },
  uAmbT: { value: new V3(.5, .5, .6) }, uAmbB: { value: new V3(.3, .25, .3) },
  uFogC: { value: new V3(1, .7, .5) }, uFogR: { value: new THREE.Vector2(30, 90) },
  uTime: { value: 0 }, uHero: { value: new V3() },
  uLP: { value: Array.from({ length: NL }, () => new THREE.Vector4(0, -999, 0, 1)) }, uLC: { value: Array.from({ length: NL }, () => new V3()) },
  uShM: { value: new THREE.Matrix4() }, uShT: { value: null }, uShOn: { value: 1 },
};
const VS = `
uniform float uTime,uSway; uniform vec3 uHero;
attribute vec3 acol; varying vec3 vCol,vN,vW; varying vec2 vUv;
#ifdef USE_INSTANCING
attribute vec3 icol;
#endif
void main(){
  mat4 m=modelMatrix; vCol=acol;
  #ifdef USE_INSTANCING
  m=m*instanceMatrix; vCol*=icol;
  #endif
  vec4 wp=m*vec4(position,1.); vN=mat3(m)*normal;
  if(uSway>0.){ float h=uv.y*uv.y; wp.x+=uSway*h*(sin(uTime*1.9+wp.x*.35+wp.z*.2)*.6+sin(uTime*3.7+wp.z*.9)*.25); wp.z+=uSway*h*sin(uTime*1.5+wp.z*.4)*.4;
    #ifdef USE_INSTANCING
    vec2 q=wp.xz-uHero.xz; float d=length(q); if(abs(wp.y-uHero.y)<2.) wp.xz+=q/max(d,.1)*h*max(0.,1.1-d)*.8;
    #endif
  }
  vW=wp.xyz; vUv=uv; gl_Position=projectionMatrix*viewMatrix*wp;
}`;
const SHADOW_GLSL = `
uniform sampler2D uShT; uniform mat4 uShM; uniform float uShOn;
float shadowAt(vec3 w,vec3 n){ if(uShOn<.5) return 1.; vec3 p=(uShM*vec4(w+n*.07,1.)).xyz; vec2 e=abs(p.xy-.5); float edge=max(e.x,e.y); if(edge>.49||p.z>1.) return 1.;
  float s=0.,t=1./SHN; vec2 f=p.xy*SHN-.5; vec2 b=floor(f); f-=b; vec4 r0,r1,r2; 
  #define SM(x,y) step(p.z-.0012,texture2D(uShT,(b+vec2(x,y)+.5)*t).r)
  float a00=SM(0.,0.),a10=SM(1.,0.),a01=SM(0.,1.),a11=SM(1.,1.),am0=SM(-1.,0.),am1=SM(-1.,1.),a20=SM(2.,0.),a21=SM(2.,1.),b0=SM(0.,-1.),b1=SM(1.,-1.),c0=SM(0.,2.),c1=SM(1.,2.);
  float row0=mix(am0+a00,a10+a20,f.x)*.25+mix(a00,a10,f.x)*.5; float row1=mix(am1+a01,a11+a21,f.x)*.25+mix(a01,a11,f.x)*.5;
  float lo=mix(b0,b1,f.x),hi=mix(c0,c1,f.x); s=mix(row0,row1,f.y)*.6+mix(lo,row1,f.y)*.2+mix(row0,hi,f.y)*.2;
  return mix(s,1.,smoothstep(.42,.49,edge)); }`;
const FS = `
#define SHN 1536.
uniform vec3 uSun,uSunC,uAmbT,uAmbB,uTint,uFogC,uHero; uniform vec2 uFogR; uniform sampler2D map;
uniform float uGlow,uFlash,uAlpha,uBump,uSpec,uTrans,uFogK; uniform vec4 uLP[${NL}]; uniform vec3 uLC[${NL}];
varying vec3 vCol,vN,vW; varying vec2 vUv; ${SHADOW_GLSL}
void main(){
  vec4 t=texture2D(map,vUv); vec3 V=normalize(cameraPosition-vW); vec3 n=normalize(vN);
  #if defined(DOUBLE_SIDED) && !defined(BLADE)
  if(!gl_FrontFacing) n=-n;
  #endif
  #ifdef FADE
  vec3 sg=uHero+vec3(0.,1.,0.)-cameraPosition; float sl=length(sg); vec3 sd=sg/sl; float sk=dot(vW-cameraPosition,sd); float sr=length(vW-cameraPosition-sd*clamp(sk,0.,sl)); float hole=smoothstep(.5,1.7,sr+max(0.,sk-sl+1.5)*2.)*smoothstep(.8,2.6,length(vW-cameraPosition)); if(hole<fract(52.98*fract(dot(floor(gl_FragCoord.xy),vec2(.0671,.00584))))) discard;
  #endif
  vec3 g=n;
  #ifdef BUMP
  vec3 px=dFdx(vW),py=dFdy(vW); float h=dot(t.rgb,vec3(.333)); float hx=dFdx(h),hy=dFdy(h); vec3 r1=cross(py,n),r2=cross(n,px); float det=dot(px,r1);
  n=normalize(abs(det)*n-sign(det)*(hx*r1+hy*r2)*uBump*smoothstep(.8,7.,length(cameraPosition-vW)));
  #endif
  vec3 alb=t.rgb*vCol; alb*=alb*.35+.72;
  float nl=dot(n,uSun); float wrap=clamp((nl+.25)/1.25,0.,1.); float sh=nl>-.25?shadowAt(vW,g):0.;
  vec3 l=mix(uAmbB,uAmbT,n.y*.5+.5)*.92+uSunC*wrap*mix(.06,1.,sh)*1.02;
  l+=uSunC*uTrans*max(dot(-n,uSun),0.)*.8*mix(.3,1.,sh);
  for(int i=0;i<${NL};i++){ vec3 q=uLP[i].xyz-vW; float d=length(q); float a=max(0.,1.-d/uLP[i].w); l+=uLC[i]*a*a*(.35+.65*max(dot(n,q/max(d,.01)),0.)); }
  vec3 c=alb*mix(l,vec3(1.12),uGlow);
  float fr=pow(1.-max(dot(n,V),0.),3.); c+=(uAmbT*.55+uSunC*.25*sh)*fr*(.22+uSpec*.5)*(alb*.6+.4);
  vec3 H=normalize(V+uSun); c+=uSunC*uSpec*pow(max(dot(n,H),0.),mix(18.,90.,uSpec))*sh*(.35+uSpec);
  c=mix(c*uTint,vec3(1.,.96,.88)*1.3,uFlash);
  float d=length(cameraPosition-vW); float f=clamp((d-uFogR.x)/(uFogR.y-uFogR.x),0.,1.); f=f*f*(3.-2.*f); vec3 fc=uFogC+uSunC*.18*pow(max(dot(-V,uSun),0.),4.);
  gl_FragColor=vec4(mix(c,fc,f*uFogK*.92),uAlpha);
}`;
function psxMat(tex, o = {}) { // (name kept short: the game's one surface material)
  const m = new THREE.ShaderMaterial({
    vertexShader: VS, fragmentShader: FS, side: o.side ?? THREE.FrontSide, transparent: !!o.transparent, depthWrite: o.depthWrite ?? true, extensions: { derivatives: true },
    uniforms: Object.assign({ map: { value: tex }, uTint: { value: new V3(1, 1, 1) }, uGlow: { value: o.glow || 0 }, uFlash: { value: 0 }, uAlpha: { value: o.alpha ?? 1 }, uFogK: { value: 1 }, uBump: { value: o.bump || 0 }, uSpec: { value: o.spec || 0 }, uTrans: { value: o.trans || 0 }, uSway: { value: o.sway || 0 } }, U)
  });
  if (o.bump) m.defines.BUMP = 1; m.userData.o = o; return m;
}

// ---------- procedural 128px detail textures (light greys; vertex colours carry the hue) ----------
const TEX = {};
function noiseGrid(seed, cells, n) { const r = rngFrom(seed), g = Array.from({ length: cells * cells }, r), s = n / cells, f = t => t * t * (3 - 2 * t); return (x, y) => { const fx = x / s, fy = y / s, i = Math.floor(fx), j = Math.floor(fy), u = f(fx - i), v = f(fy - j), G = (a, b) => g[((b % cells + cells) % cells) * cells + (a % cells + cells) % cells]; return lerp(lerp(G(i, j), G(i + 1, j), u), lerp(G(i, j + 1), G(i + 1, j + 1), u), v); }; }
const TN = 128; const oct = [4, 8, 16, 32, 64].map((c, i) => noiseGrid(i + 11, c, TN));
const fbm = (x, y, a = 0, b = 5) => { let s = 0, w = 0, k = 1; for (let i = a; i < b; i++) { s += oct[i](x, y) * k; w += k; k *= .55; } return s / w; };
const ridge = (x, y, a, b) => 1 - Math.abs(fbm(x, y, a, b) * 2 - 1);
function makeTex(name, fn, n = TN) {
  const c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n), r = rngFrom(name.length * 971);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const v = fn(i, j, r), k = (j * n + i) * 4, a = Array.isArray(v) ? v : [v, v, v]; for (let q = 0; q < 3; q++) im.data[k + q] = clamp(a[q], 0, 1) * 255; im.data[k + 3] = 255; }
  x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return TEX[name] = t;
}
function initTextures() {
  makeTex('plain', () => 1, 2);
  makeTex('grass', (i, j) => { const v = .8 + .2 * fbm(i, j, 1), k = fbm(i + 40, j, 0, 3); return [v * (1 + .1 * (k - .5)), v, v * (.94 - .1 * (k - .5))]; });
  makeTex('leaf', (i, j) => .78 + .24 * fbm(i, j, 2));
  makeTex('rock', (i, j) => { const s = fbm(i, j), y = j + fbm(i, j, 0, 2) * 30, st = smooth(.0, .25, Math.abs((y % 32) / 32 - .5)), cr = smooth(.9, .985, ridge(i, j, 0, 3)); return .62 + .34 * s + .1 * st - .22 * cr; });
  makeTex('snow', (i, j) => { const v = .9 + .1 * fbm(i, j, 1); return [v * .985, v, v * 1.02]; });
  makeTex('ice', (i, j) => { const v = .8 + .14 * fbm(i, j, 0, 3) + .25 * smooth(.93, .995, ridge(i + 20, j, 0, 2)) + .12 * smooth(.95, 1, ridge(i, j + 60, 1, 3)); return [v * .93, v, v * 1.03]; });
  const cell = (i, j, w, h, off, g, rnd) => { const row = Math.floor(j / h), x = (i + (row % 2) * off) % TN, col = Math.floor(x / w), u = x % w, v = j % h, d = Math.min(u, w - u, v, h - v), e = smooth(0, g, d); return [e, ((row * 7 + col * 13 + rnd) % 5) / 5]; };
  makeTex('brick', (i, j) => { const [e, k] = cell(i, j, 32, 16, 16, 3.2, 1); return lerp(.6, .84 + .12 * k, e) + .14 * (fbm(i, j, 1) - .5); });
  makeTex('flag', (i, j) => { const [e, k] = cell(i, j, 64, 42.67, 32, 4, 2); return lerp(.58, .86 + .1 * k, e) + .16 * (fbm(i, j, 1) - .5); });
  makeTex('tile', (i, j) => { const row = Math.floor(j / 16), u = ((i + (row % 2) * 8) % 16) / 16, v = (j % 16) / 16, k = smooth(.02, .2, v - .28 * Math.pow(Math.abs(u - .5) * 2, 2.5)); return lerp(.5, .97 - .16 * v, k) + .1 * (fbm(i, j, 2) - .5); });
  const g1 = noiseGrid(91, 64, TN), g2 = noiseGrid(92, 8, TN); function noiseW(i, j) { return .6 * g1(i * 1, j * .12 + g2(i, j) * 5) + .4 * g2(i * 3 % TN, j); }
  makeTex('wood', (i, j) => { const u = i % 32, e = smooth(0, 2.4, Math.min(u, 32 - u)); return lerp(.5, .84, e) + .22 * (noiseW(i, j) - .5); });
  makeTex('metal', (i, j) => { const e = smooth(0, 3, Math.min(i % 64, 64 - i % 64, j % 64, 64 - j % 64)), rv = smooth(5, 3.4, hyp(i % 64 - 9, j % 64 - 9)); return lerp(.62, .86, e) + .12 * (fbm(i, j, 1) - .5) + .14 * rv; });
  makeTex('plaster', (i, j) => .88 + .13 * (fbm(i, j, 1) - .3));
}
const MATS = {};
function initMats() {
  const b = { grass: .1, rock: .55, snow: .12, ice: .15, brick: .3, flag: .28, tile: .3, wood: .18, metal: .15, plaster: .12 }, s = { ice: .75, metal: .55, tile: .18, snow: .14, flag: .08, plain: .12 };
  for (const k in TEX) MATS[k] = psxMat(TEX[k], { bump: b[k], spec: s[k] || .03, trans: k === 'leaf' ? .45 : 0, sway: k === 'leaf' ? .16 : 0, side: k === 'leaf' ? THREE.DoubleSide : THREE.FrontSide });
  for (const k of ['leaf', 'wood', 'plaster', 'tile']) MATS[k].defines.FADE = 1;
  MATS.glow = psxMat(TEX.plain, { glow: 1 }); MATS.glow.uniforms.uTint.value.set(1.35, 1.25, 1.1);
  MATS.blade = psxMat(TEX.plain, { trans: .5, sway: .3, side: THREE.DoubleSide }); MATS.blade.defines.BLADE = 1;
}

// ---------- mesh builder ----------
class Geo {
  constructor() { this.p = []; this.n = []; this.c = []; this.u = []; }
  v(x, y, z, nx, ny, nz, c, u, v) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0], c[1], c[2]); this.u.push(u, v); }
  tri(a, b, c, col, uv, n) {
    if (!n) { const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = hyp(x, y, z) || 1; n = [x / l, y / l, z / l]; n = [n, n, n]; }
    const C = Array.isArray(col[0]) ? col : [col, col, col], P = [a, b, c]; for (let i = 0; i < 3; i++) this.v(...P[i], ...n[i], C[i], uv ? uv[i][0] : 0, uv ? uv[i][1] : 0);
  }
  quad(a, b, c, d, col, uv, n) { const C = Array.isArray(col[0]) ? col : [col, col, col, col], T = uv || [[0, 0], [1, 0], [1, 1], [0, 1]]; this.tri(a, b, c, [C[0], C[1], C[2]], [T[0], T[1], T[2]], n && [n[0], n[1], n[2]]); this.tri(a, c, d, [C[0], C[2], C[3]], [T[0], T[2], T[3]], n && [n[0], n[2], n[3]]); }
  // smooth-shaded grid: P[i][j]=[x,y,z], C[i][j]=rgb, T[i][j]=uv
  grid(P, C, T, o = {}) {
    const a = P.length, b = P[0].length, N = P.map(r => r.map(() => [0, 0, 0])), W = o.wrap;
    const add = (q, n) => { q[0] += n[0]; q[1] += n[1]; q[2] += n[2]; };
    for (let i = 0; i < a - 1; i++) for (let j = 0; j < b - 1; j++) { const p = P[i][j], q = P[i + 1][j], r = P[i + 1][j + 1], s = P[i][j + 1], ux = r[0] - p[0], uy = r[1] - p[1], uz = r[2] - p[2], vx = s[0] - q[0], vy = s[1] - q[1], vz = s[2] - q[2], n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; for (const z of [N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1]]) add(z, n); }
    if (W) for (let j = 0; j < b; j++) { add(N[0][j], N[a - 1][j]); N[a - 1][j] = N[0][j]; }
    for (const r of N) for (const n of r) { const l = hyp(...n) || 1; if (!n.d) { n[0] /= l; n[1] /= l; n[2] /= l; n.d = 1; } }
    for (let i = 0; i < a - 1; i++) for (let j = 0; j < b - 1; j++) this.quad(P[i][j], P[i + 1][j], P[i + 1][j + 1], P[i][j + 1], [C[i][j], C[i + 1][j], C[i + 1][j + 1], C[i][j + 1]], [T[i][j], T[i + 1][j], T[i + 1][j + 1], T[i][j + 1]], [N[i][j], N[i + 1][j], N[i + 1][j + 1], N[i][j + 1]]);
  }
  add(g, col, o = {}) { // THREE geometry with a painted vertical gradient
    const c = typeof col === 'number' ? rgb(col) : col, c2 = o.c2 === undefined ? c.map((v, i) => v * [.74, .7, .78][i]) : rgb(o.c2);
    if (g.index) g = g.toNonIndexed(); g.computeBoundingBox(); const b = g.boundingBox, h = b.max.y - b.min.y || 1, P = g.attributes.position, T = g.attributes.uv, uvs = o.uv || 1, cols = [];
    for (let i = 0; i < P.count; i++) cols.push(mix3(c2, c, smooth(0, 1, (P.getY(i) - b.min.y) / h)));
    g.applyMatrix4(new THREE.Matrix4().compose(new V3(o.x || 0, o.y || 0, o.z || 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, o.ry || 0, o.rz || 0, 'YXZ')), new V3(o.sx || o.s || 1, o.sy || o.s || 1, o.sz || o.s || 1))); if (o.flat) g.computeVertexNormals();
    const N = g.attributes.normal; for (let i = 0; i < P.count; i++) this.v(P.getX(i), P.getY(i), P.getZ(i), N.getX(i), N.getY(i), N.getZ(i), cols[i], T ? T.getX(i) * uvs : 0, T ? T.getY(i) * uvs : 0); return this;
  }
  box(w, h, d, x, y, z, col, o = {}) { // softly bevelled
    const b = Math.min(w, h, d) * (o.bevel ?? .16), s = new THREE.Shape(), W = w / 2 - b, H = h / 2 - b; if (Math.min(w, h, d) < .09) return this.add(new THREE.BoxGeometry(w, h, d), col, { x, y, z, ...o });
    s.moveTo(-W, -H); s.lineTo(W, -H); s.lineTo(W, H); s.lineTo(-W, H); const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(.001, d - 2 * b), bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, curveSegments: 1 }); g.translate(0, 0, -(d / 2 - b)); return this.add(g, col, { x, y, z, ...o, uv: (o.uv || 1) * .35 });
  }
  cyl(rt, rb, h, x, y, z, col, o = {}) { return this.add(new THREE.CylinderGeometry(rt, rb, h, o.hex ? o.seg : Math.max(12, Math.round((o.seg || 8) * 1.8)), 1, !!o.open), col, { x, y, z, ...o }); }
  ball(r, x, y, z, col, o = {}) { const k = r < .12 ? 1.5 : 2.1; return this.add(new THREE.SphereGeometry(r, Math.round((o.seg || 8) * k), Math.round((o.hs || 6) * k)), col, { x, y, z, ...o }); }
  ico(r, x, y, z, col, o = {}) { return this.ball(r, x, y, z, col, { ...o, flat: 0, seg: 7, hs: 5 }); }
  torus(r, t, x, y, z, col, o = {}) { return this.add(new THREE.TorusGeometry(r, t, Math.max(8, (o.ts || 5) * 1.6 | 0), (o.seg || 10) * 2), col, { x, y, z, ...o }); }
  lathe(pts, x, y, z, col, o = {}) { let q = pts.map(p => new THREE.Vector2(p[0], p[1])); if (!o.sharp && q.length > 3) q = new THREE.SplineCurve(q).getPoints(q.length * 3).map(v => new THREE.Vector2(Math.max(0, v.x), v.y)); return this.add(new THREE.LatheGeometry(q, Math.round((o.seg || 10) * 2)), col, { x, y, z, ...o }); }
  // star-shaped sculpt: shrink-wraps a sphere onto a smooth-union distance field, then paints it
  sculpt(f, paint, o = {}) {
    const n = o.seg || 30, m = o.hs || 22, c = o.c || [0, 0, 0], R = o.R || 2, P = [], C = [], T = [], e = .004;
    const N = (p) => { const a = [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)], l = hyp(...a) || 1; return a.map(v => v / l); }, NN = [];
    for (let i = 0; i <= n; i++) { P.push([]); C.push([]); NN.push([]); for (let j = 0; j <= m; j++) { const a = i / n * 6.28318, b = j / m * Math.PI, d = [Math.sin(b) * Math.sin(a), -Math.cos(b), Math.sin(b) * Math.cos(a)]; let t = R; for (let k = 0; k < 40; k++) { const s = f(c[0] + d[0] * t, c[1] + d[1] * t, c[2] + d[2] * t); t -= s * .75; if (Math.abs(s) < .002 || t < .01) break; } const p = [c[0] + d[0] * t, c[1] + d[1] * t, c[2] + d[2] * t], nn = N(p); P[i].push(p); NN[i].push(nn); C[i].push(paint(p[0], p[1], p[2], nn)); } }
    for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]], g = A => q.map(([a, b]) => A[a][b]); this.quad(...g(P), g(C), undefined, g(NN)); } return this;
  }
  merge(g, m) { const v = new V3(), n = new V3(), nm = new THREE.Matrix3().getNormalMatrix(m); for (let i = 0; i < g.p.length; i += 3) { v.set(g.p[i], g.p[i + 1], g.p[i + 2]).applyMatrix4(m); n.set(g.n[i], g.n[i + 1], g.n[i + 2]).applyMatrix3(nm).normalize(); this.p.push(v.x, v.y, v.z); this.n.push(n.x, n.y, n.z); } for (const x of g.c) this.c.push(x); for (const x of g.u) this.u.push(x); return this; }
  geo() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('acol', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); return g; }
  mesh(mat, cast = true) { const m = new THREE.Mesh(this.geo(), mat || MATS.plain); if (cast) m.layers.enable(1); return m; }
}
// distance-field pieces for sculpt()
const SD = { ell: (x, y, z, cx, cy, cz, a, b, c) => { const k = hyp((x - cx) / a, (y - cy) / b, (z - cz) / c); return (k - 1) * Math.min(a, b, c) * (k > 1.6 ? 1 : 1); }, un: (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * .25; }, sub: (a, b, k) => { const h = Math.max(k - Math.abs(-b - a), 0) / k; return Math.max(a, -b) + h * h * k * .25; } };
const xf = (x, y, z, ry = 0, s = 1, sy) => new THREE.Matrix4().compose(new V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new V3(s, sy ?? s, s));

// ---------- solids: footprint distance + top height function ----------
const vnoise = (x, z) => .5 + .25 * Math.sin(x * .9 + z * .4) + .25 * Math.sin(z * 1.1 - x * .6 + 1.7);
const wn = (x, y) => oct[1](x * 2.3 + 500, y * 2.3 + 500); // world-ish smooth noise 0..1
class Solid {
  constructor(o) { Object.assign(this, { yaw: 0, slope: 0, hill: 0, wob: 0, seed: 0, depth: 5, taper: .4, top: 'grass', side: 'rock', on: true, dx: 0, dy: 0, dz: 0, dyaw: 0 }, o); this.rad = this.kind === 'box' ? hyp(this.hx, this.hz) : this.R * (1 + this.wob); this.setYaw(this.yaw); }
  setYaw(a) { this.yaw = a; this.cs = Math.cos(a); this.sn = Math.sin(a); }
  lx(px, pz) { return (px - this.x) * this.cs - (pz - this.z) * this.sn; }
  lz(px, pz) { return (px - this.x) * this.sn + (pz - this.z) * this.cs; }
  wx(lx, lz) { return this.x + lx * this.cs + lz * this.sn; }
  wz(lx, lz) { return this.z - lx * this.sn + lz * this.cs; }
  edge(a) { const s = this.seed; return this.R * (1 + this.wob * (.5 * Math.sin(2 * a + s) + .3 * Math.sin(3 * a + 2 * s) + .2 * Math.sin(5 * a + 3 * s))); }
  sdf(px, pz) { const x = this.lx(px, pz), z = this.lz(px, pz); if (this.kind === 'box') { const qx = Math.abs(x) - this.hx, qz = Math.abs(z) - this.hz; return Math.min(Math.max(qx, qz), 0) + hyp(Math.max(qx, 0), Math.max(qz, 0)); } return hyp(x, z) - this.edge(Math.atan2(x, z)); }
  normal(px, pz) {
    const x = this.lx(px, pz), z = this.lz(px, pz); let nx, nz;
    if (this.kind === 'box') { const qx = Math.abs(x) - this.hx, qz = Math.abs(z) - this.hz; if (qx > 0 && qz > 0) { const l = hyp(qx, qz); nx = qx / l * Math.sign(x); nz = qz / l * Math.sign(z); } else if (qx > qz) { nx = Math.sign(x) || 1; nz = 0; } else { nx = 0; nz = Math.sign(z) || 1; } }
    else { const l = hyp(x, z) || 1; nx = x / l; nz = z / l; } return [nx * this.cs + nz * this.sn, -nx * this.sn + nz * this.cs];
  }
  hAt(x, z) { if (this.kind === 'box') return this.slope * clamp(z / this.hz, -1, 1); if (!this.hill) return 0; const k = 1 - hyp(x, z) / this.edge(Math.atan2(x, z)); return k <= 0 ? 0 : this.hill * Math.min(1, k * 2.2) * vnoise(x * .55 + this.seed, z * .55); }
  topAt(px, pz) { return this.y + this.hAt(this.lx(px, pz), this.lz(px, pz)); }
  build(bucket, baked, ao) { // ao(x,y,z) -> 0..1 baked occlusion
    const S = this, T = bucket(S.top), D = bucket(S.side), ct = rgb(S.tcol ?? 0xffffff), cs = rgb(S.scol ?? 0xffffff), cb = S.bcol ? rgb(S.bcol) : cs.map(v => v * .55), uvS = S.uv || .2;
    const W = p => baked ? [S.wx(p[0], p[2]), p[1], S.wz(p[0], p[2])] : [p[0], p[1] - S.y, p[2]], wu = (x, z) => baked ? [S.wx(x, z) * uvS, S.wz(x, z) * uvS] : [x * uvS, z * uvS];
    const shade = (x, y, z, c) => { const gx = S.wx(x, z), gz = S.wz(x, z), a = wn(gx, gz), b = oct[2](gx * 3 + 300, gz * 3 + 300), w = S.top === 'grass' ? [1.08, .98, .72] : [.97, .98, 1.02]; let q = c.map((v, i) => v * lerp(.84, 1.1, a) * lerp(1, w[i], smooth(.45, .8, b))); if (ao) { const k = ao(gx, y, gz, S); q = q.map((v, i) => v * lerp([.5, .48, .62][i], 1, k)); } return q; };
    if (S.kind === 'box') {
      const nx = Math.max(1, Math.round(S.hx * 1.3)), nz = Math.max(1, Math.round(S.hz * 1.3)), P = [], C = [], U2 = []; const bv = Math.min(.14, S.depth * .2);
      for (let i = 0; i <= nx; i++) { P.push([]); C.push([]); U2.push([]); for (let j = 0; j <= nz; j++) { const x = (-1 + 2 * i / nx) * S.hx, z = (-1 + 2 * j / nz) * S.hz, y = S.y + S.hAt(x, z); P[i].push(W([x, y, z])); C[i].push(shade(x, y, z, ct)); U2[i].push(wu(x, z)); } }
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) T.quad(P[i][j], P[i][j + 1], P[i + 1][j + 1], P[i + 1][j], [C[i][j], C[i][j + 1], C[i + 1][j + 1], C[i + 1][j]], [U2[i][j], U2[i][j + 1], U2[i + 1][j + 1], U2[i + 1][j]]);
      const wall = (x0, z0, x1, z1, n) => { const rows = Math.max(1, Math.round(S.depth / 2)), L = hyp(x1 - x0, z1 - z0); for (let i = 0; i < n; i++) for (let r = 0; r < rows; r++) { const k = [[i / n, (r + 1) / rows], [(i + 1) / n, (r + 1) / rows], [(i + 1) / n, r / rows], [i / n, r / rows]], q = k.map(([a, d]) => { const x = lerp(x0, x1, a), z = lerp(z0, z1, a); return W([x, S.y + S.hAt(x, z) - S.depth * d, z]); }); D.quad(...q, k.map(([a, d]) => mix3(cs, cb, d)), k.map(([a, d]) => [a * L * uvS, -d * S.depth * uvS])); } };
      wall(-S.hx, S.hz, S.hx, S.hz, nx); wall(S.hx, S.hz, S.hx, -S.hz, nz); wall(S.hx, -S.hz, -S.hx, -S.hz, nx); wall(-S.hx, -S.hz, -S.hx, S.hz, nz);
      const q = [[-S.hx, -S.hz], [S.hx, -S.hz], [S.hx, S.hz], [-S.hx, S.hz]]; D.quad(...q.map(p => W([p[0], S.y + S.hAt(...p) - S.depth, p[1]])), cb, q.map(p => [p[0] * uvS, p[1] * uvS]));
      const e = S.top === 'flag' ? cs.map(v => v * 1.08) : ct.map(v => v * .9); if (S.curb !== 0 && S.hz > 3) for (const s of [-1, 1]) { const nn = Math.ceil(S.hz / 1.4); for (let i = 0; i < nn; i++) { const z = (-1 + (2 * i + 1) / nn) * S.hz, x = s * (S.hx - .16), t = new Geo().box(.42, .36, 2 * S.hz / nn * .94, 0, 0, 0, e), m = new THREE.Matrix4().compose(new V3(...W([x, S.y + S.hAt(x, z) + .08, z])), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.atan2(S.slope, S.hz), baked ? S.yaw : 0, 0, 'YXZ')), new V3(1, 1, 1)); D.merge(t, m); } }
      return;
    }
    const n = clamp(Math.round(S.R * 4.2), 20, 84), rg = clamp(Math.round(S.R * .95), 3, 20), P = [], C = [], U2 = [];
    for (let i = 0; i <= n; i++) { const a = i / n * 6.283185, e = S.edge(a), si = Math.sin(a), co = Math.cos(a); P.push([]); C.push([]); U2.push([]); const push = (x, y, z, c) => { P[i].push(W([x, y, z])); C[i].push(c); U2[i].push(wu(x, z)); };
      if (S.lip !== 0) { const dr = (S.lip ?? .6) * (.55 + .9 * Math.pow(wn(si * S.R * 3 + S.x, co * S.R * 3 + S.z), 1.3) + .25 * Math.sin(Math.round(S.R * 2.2) * a) ), dk = ct.map((v, k) => v * [.7, .74, .72][k]); push(si * e * .995, S.y - dr - .06, co * e * .995, dk); push(si * e * 1.03, S.y - dr * .8, co * e * 1.03, mix3(dk, ct, .3)); push(si * e * 1.025, S.y - .14, co * e * 1.025, mix3(dk, ct, .85)); }
      for (let r = rg; r >= 0; r--) { const k = r / rg, x = si * e * k, z = co * e * k, y = S.y + S.hAt(x, z); push(x, y, z, shade(x, y, z, ct)); } }
    T.grid(P, C, U2, { wrap: 1 });
    const rows = clamp(Math.round(S.depth / .9), 3, 16), Q = [], K = [], V = [], sm = S.smooth || S.side === 'brick' && S.taper < .1;
    for (let i = 0; i <= n; i++) { const ii = i % n, a = ii / n * 6.283185, e = S.edge(a), si = Math.sin(a), co = Math.cos(a), px = si * S.R, pz = co * S.R; Q.push([]); K.push([]); V.push([]); const reps = Math.max(1, Math.round(S.R * 6.28 * uvS));
      for (let r = rows; r >= 0; r--) { const t = r / rows, y = S.depth * t, big = fbm(px * 3 + S.x * 5 + 400, pz * 3 + y * 5 + 400, 0, 3) - .5, fl = Math.abs(Math.sin(a * Math.round(S.R * .55) + S.seed + big * 2)), led = Math.sin(y * 1.9 + big * 5), k = r === 0 ? .985 : (1 - S.taper * Math.pow(t, 1.5)) + (sm ? 0 : Math.min(1, t * 5) * (big * 1.9 + (fl - .55) * .9 + led * .16) / Math.max(3, S.R) * (S.R > 5 ? 1 : .6));
        const q = W([si * e * k, S.y - y, co * e * k]); Q[i].push(q); const cv = .82 + .36 * (big + .5) + .08 * led - .16 * (1 - fl); K[i].push(mix3(cs, cb, smooth(.05, 1, t)).map(v => v * cv * (r === 0 ? .7 : 1))); V[i].push([i / n * reps, y * uvS]); } }
    D.grid(Q, K, V, { wrap: 1 });
  }
}

// ---------- particles ----------
class Particles {
  constructor(scene, max, additive) {
    this.max = max; this.i = 0; this.d = Array.from({ length: max }, () => ({ l: 0 })); const g = this.g = new THREE.BufferGeometry(); this.P = new Float32Array(max * 3).fill(-9999); this.C = new Float32Array(max * 4); this.S = new Float32Array(max); this.R = new Float32Array(max).map(() => Math.random() * 6.28);
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); g.setAttribute('acol', new THREE.BufferAttribute(this.C, 4)); g.setAttribute('psize', new THREE.BufferAttribute(this.S, 1)); g.setAttribute('prot', new THREE.BufferAttribute(this.R, 1));
    const n = 64, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), im = x.createImageData(n, n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const d = hyp(i - 31.5, j - 31.5) / 32, w = fbm(i * 1.6, j * 1.6, 0, 4), a = additive ? Math.pow(clamp(1 - d, 0, 1), 1.3) * lerp(.55, 1.25, w) : smooth(1, .45, d + (w - .5) * .7); const k = (j * n + i) * 4; im.data[k] = im.data[k + 1] = im.data[k + 2] = 255; im.data[k + 3] = clamp(a, 0, 1) * 255 * (d < .97 ? 1 : 0); }
    x.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = false;
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { map: { value: t }, uH: Gfx.uH, uTime: U.uTime },
      vertexShader: `uniform float uH,uTime; attribute vec4 acol; attribute float psize,prot; varying vec4 vC; varying vec2 vR; void main(){ vec4 v=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(psize*projectionMatrix[1][1]*uH*.5/max(.3,gl_Position.w),0.,uH*.45); vC=acol; float a=prot+uTime*(fract(prot)-.5)*2.; vR=vec2(cos(a),sin(a)); }`,
      fragmentShader: `uniform sampler2D map; varying vec4 vC; varying vec2 vR; void main(){ vec2 p=gl_PointCoord-.5; p=vec2(p.x*vR.x-p.y*vR.y,p.x*vR.y+p.y*vR.x)+.5; gl_FragColor=vec4(vC.rgb,vC.a*texture2D(map,p).a); if(gl_FragColor.a<.01) discard; }` });
    this.mesh = new THREE.Points(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = additive ? 6 : 5; scene.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, life, size, c0, c1, o) { const p = this.d[this.i]; this.i = (this.i + 1) % this.max; p.x = x; p.y = y; p.z = z; p.vx = vx; p.vy = vy; p.vz = vz; p.l = p.m = life; p.s = size; p.c0 = c0; p.c1 = c1; p.g = o?.g || 0; p.gr = o?.grow || 0; p.a = o?.a ?? 1; p.dr = o?.drag || 0; }
  update(dt) {
    for (let i = 0; i < this.max; i++) { const p = this.d[i]; if (p.l <= 0) { if (this.S[i]) { this.S[i] = 0; this.P[i * 3 + 1] = -9999; } continue; }
      p.l -= dt; p.vy += p.g * dt; const k = Math.max(0, 1 - p.dr * dt); p.vx *= k; p.vy *= k; p.vz *= k; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; const t = clamp(1 - p.l / p.m, 0, 1), j = i * 3, q = i * 4; this.P[j] = p.x; this.P[j + 1] = p.y; this.P[j + 2] = p.z; this.S[i] = Math.max(.001, p.s * (1 + p.gr * t)); for (let c = 0; c < 3; c++) this.C[q + c] = lerp(p.c0[c], p.c1[c], t); this.C[q + 3] = p.a * Math.min(1, t * 9 + .3) * (t > .4 ? (1 - t) / .6 : 1); }
    for (const a of ['position', 'acol', 'psize']) this.g.attributes[a].needsUpdate = true;
  }
  clear() { for (const p of this.d) p.l = 0; }
}

// ---------- renderer: shadow pass, HDR scene, bloom, grade ----------
const Gfx = {
  uH: { value: 480 }, scale: 1, SH: 1536, bloom: true,
  init(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }); r.setPixelRatio(1); r.autoClear = true; r.info.autoReset = false; this.gl2 = r.capabilities.isWebGL2;
    this.cam = new THREE.PerspectiveCamera(60, 1, .15, 480); const hf = this.gl2 && r.extensions.get('EXT_color_buffer_float') ? THREE.HalfFloatType : THREE.UnsignedByteType; this.hf = hf;
    const opt = { type: hf, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }; this.rt = this.gl2 ? new THREE.WebGLMultisampleRenderTarget(4, 4, opt) : new THREE.WebGLRenderTarget(4, 4, opt); if (this.gl2) this.rt.samples = 4;
    this.b = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(4, 4, { ...opt, depthBuffer: false }));
    this.sh = new THREE.WebGLRenderTarget(this.SH, this.SH, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); this.sh.depthTexture = new THREE.DepthTexture(this.SH, this.SH, THREE.UnsignedIntType); U.uShT.value = this.sh.depthTexture; if (!this.gl2 && !r.extensions.get('WEBGL_depth_texture')) U.uShOn.value = 0;
    this.sc = new THREE.OrthographicCamera(-34, 34, 34, -34, 1, 220); this.sc.layers.set(1);
    this.sm = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ mat4 m=modelMatrix;\n#ifdef USE_INSTANCING\nm=m*instanceMatrix;\n#endif\ngl_Position=projectionMatrix*viewMatrix*m*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' });
    const vs = 'varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }', fm = (u, f) => new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: u, vertexShader: vs, fragmentShader: f });
    this.mPre = fm({ t: { value: null } }, 'uniform sampler2D t; varying vec2 v; void main(){ vec3 c=min(texture2D(t,v).rgb,vec3(4.)); float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(.86,1.5,l),1.); }');
    this.mBlur = fm({ t: { value: null }, d: { value: new THREE.Vector2() } }, 'uniform sampler2D t; uniform vec2 d; varying vec2 v; void main(){ vec3 c=texture2D(t,v).rgb*.227; c+=(texture2D(t,v+d*1.385).rgb+texture2D(t,v-d*1.385).rgb)*.316; c+=(texture2D(t,v+d*3.231).rgb+texture2D(t,v-d*3.231).rgb)*.0703; gl_FragColor=vec4(c,1.); }');
    this.post = fm({ t: { value: null }, b1: { value: null }, b2: { value: null }, uFade: { value: 0 }, uHurt: { value: 0 }, uSpeed: { value: 0 }, uTime: U.uTime }, `uniform sampler2D t,b1,b2; uniform float uFade,uHurt,uSpeed,uTime; varying vec2 v;
      void main(){ vec2 q=v-.5; vec3 c; if(uSpeed>.01){ c=vec3(0.); for(int i=0;i<5;i++) c+=texture2D(t,v-q*float(i)*.012*uSpeed*dot(q,q)*4.).rgb; c*=.2; } else c=texture2D(t,v).rgb;
      c+=texture2D(b1,v).rgb*.45+texture2D(b2,v).rgb*.55; c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.06); c=c*(1.+c*.12)/(1.+c*.28)*1.1; c=clamp(c,0.,1.); c=mix(c,c*c*(3.-2.*c),.22);
      c*=1.-dot(q,q)*.38; c=mix(c,vec3(.95,.2,.1),uHurt*dot(q,q)*1.8); c=mix(c,vec3(.07,.04,.1),uFade); c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.5)-.5)/255.; gl_FragColor=vec4(c,1.); }`);
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.post); this.q.frustumCulled = false; this.ps = new THREE.Scene(); this.ps.add(this.q); this.pc = new THREE.Camera(); this.resize();
  },
  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), dpr = Math.min(window.devicePixelRatio || 1, 2), cap = Math.min(1, Math.sqrt(1.9e6 / (w * h * dpr * dpr))), k = dpr * cap * this.scale, rw = Math.max(2, Math.round(w * k)), rh = Math.max(2, Math.round(h * k));
    this.r.setSize(Math.round(w * dpr * cap), Math.round(h * dpr * cap), false); this.rt.setSize(rw, rh); this.uH.value = rh; this.b.forEach((b, i) => { const d = i < 2 ? 4 : 10; b.setSize(Math.max(2, rw / d | 0), Math.max(2, rh / d | 0)); }); this.cam.aspect = w / h; this.cam.fov = w > h ? 56 : 72; this.baseFov = this.cam.fov; this.cam.updateProjectionMatrix();
  },
  pass(m, t, out) { if (m.uniforms.t) m.uniforms.t.value = t; this.q.material = m; this.r.setRenderTarget(out); this.r.render(this.ps, this.pc); },
  render(scene, focus) {
    const r = this.r; r.info.reset();
    if (U.uShOn.value) { const s = this.sc, d = U.uSun.value, tx = 68 / this.SH; s.position.copy(focus).addScaledVector(d, 100); s.up.set(0, 0, 1); s.lookAt(focus); s.updateMatrixWorld(); const inv = s.matrixWorldInverse.copy(s.matrixWorld).invert(), o = new V3(0, 0, 0).applyMatrix4(inv); s.left = -34 + o.x % tx; s.right = 34 + o.x % tx; s.top = 34 + o.y % tx; s.bottom = -34 + o.y % tx; s.updateProjectionMatrix(); U.uShM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(s.projectionMatrix).multiply(inv); scene.overrideMaterial = this.sm; U.uShT.value = null; r.setRenderTarget(this.sh); r.render(scene, s); scene.overrideMaterial = null; U.uShT.value = this.sh.depthTexture; }
    r.setRenderTarget(this.rt); r.render(scene, this.cam); const [a, b, c, d] = this.b, B = this.mBlur, D = B.uniforms.d.value;
    this.pass(this.mPre, this.rt.texture, a); D.set(1 / a.width, 0); this.pass(B, a.texture, b); D.set(0, 1 / a.height); this.pass(B, b.texture, a); D.set(1 / c.width, 0); this.pass(B, a.texture, d); D.set(0, 1 / c.height); this.pass(B, d.texture, c); D.set(2 / c.width, 0); this.pass(B, c.texture, d); D.set(0, 2 / c.height); this.pass(B, d.texture, c);
    this.post.uniforms.b1.value = a.texture; this.post.uniforms.b2.value = c.texture; this.pass(this.post, this.rt.texture, null);
  }
};

// ---------- sky and sea ----------
const NOISE_GLSL = `float h2(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y); } float fb(vec2 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*n2(p); p=p*2.03+17.; a*=.5; } return s; }`;
function makeSky(k) {
  const c = h => new V3(...rgb(h)), m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: c(k.top) }, b: { value: c(k.mid) }, c: { value: c(k.low) }, s: { value: c(k.sun) }, cl: { value: c(k.clouds) }, sd: { value: new V3(...k.sunAt).normalize() }, uTime: U.uTime, au: { value: k.aurora || 0 }, st: { value: k.stars || 0 } },
    vertexShader: 'varying vec3 d; void main(){ d=position; vec4 p=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.); gl_Position=p.xyww; }',
    fragmentShader: `uniform vec3 a,b,c,s,cl,sd; uniform float uTime,au,st; varying vec3 d; ${NOISE_GLSL}
    void main(){ vec3 n=normalize(d); float h=n.y; vec3 k=mix(c,b,smoothstep(-.02,.24,h)); k=mix(k,a,smoothstep(.16,.85,h)); float g=max(dot(n,sd),0.); k+=s*(pow(g,6.)*.22+pow(g,40.)*.35); k=mix(k,s*1.9,smoothstep(.9985,.9992,g));
    if(st>0.){ vec2 q=n.xz/(h+.35)*34.; vec2 i=floor(q); float r=h2(i); vec2 o=fract(q)-.5-(vec2(h2(i+3.),h2(i+7.))-.5)*.6; k+=step(.9,r)*smoothstep(.1,.0,length(o))*smoothstep(.15,.5,h)*(1.1+.5*sin(uTime*2.+r*90.)); }
    if(au>0.){ float x=atan(n.x,n.z); for(int j=0;j<2;j++){ float f=float(j); float w=.36+f*.16+.09*sin(x*3.+uTime*.15+f*2.)+.05*sin(x*7.-uTime*.2); float e=h-w; float v=smoothstep(-.015,.02,e)*exp(-max(e,0.)*7.); v*=.55+.45*n2(vec2(x*16.+uTime*.25,f*9.)); k+=mix(vec3(.15,1.,.65),vec3(.7,.3,1.),clamp(e*4.,0.,1.))*v*.62; } }
    if(h>.0){ vec2 q=n.xz/(h+.16)*1.25; q+=uTime*.006; float f=fb(q*1.1); float w=smoothstep(.47,.74,f)*smoothstep(.02,.2,h); float l=fb(q*1.1+sd.xz*.14); float lit=clamp((f-l)*3.2+.62,0.,1.); vec3 cc=mix(mix(b,a,.35)*.92,cl*1.04,lit)+s*pow(g,8.)*.3; k=mix(k,cc,w*.86); }
    gl_FragColor=vec4(k,1.); }` });
  const me = new THREE.Mesh(new THREE.SphereGeometry(200, 32, 20), m); me.frustumCulled = false; me.renderOrder = 1; return me;
}
function makeSea(def, solids) { // shoreline distance is baked to a texture for foam and shallows
  const N = 192, S = 320, cx = 0, cz = 60, data = new Uint8Array(N * N * 4), low = solids.filter(s => !s.move && !s.prop && s.y - s.depth < (def.sea.y || 0) + .5);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = cx + (i / N - .5) * S, z = cz + (j / N - .5) * S; let d = 99; for (const s of low) { if (Math.abs(x - s.x) > s.rad + 16 || Math.abs(z - s.z) > s.rad + 16) continue; const t = clamp(s.y / s.depth, 0, 1); d = Math.min(d, s.sdf(x, z) + s.rad * s.taper * Math.pow(t, 1.5) * (s.kind === 'box' ? 0 : 1)); } data[(j * N + i) * 4] = clamp(d / 14, 0, 1) * 255; data[(j * N + i) * 4 + 3] = 255; }
  const tx = new THREE.DataTexture(data, N, N, THREE.RGBAFormat); tx.magFilter = tx.minFilter = THREE.LinearFilter; tx.needsUpdate = true; const cloud = def.sea.tex === 'cloud', c = new V3(...rgb(def.sea.c));
  const m = new THREE.ShaderMaterial({ uniforms: Object.assign({ col: { value: c }, sk: { value: new V3(...rgb(def.sky.mid)) }, sh: { value: tx } }, U), vertexShader: 'varying vec3 w; void main(){ vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: `#define SHN 1536.\nuniform vec3 col,sk,uSun,uSunC,uFogC,uAmbT; uniform vec2 uFogR; uniform float uTime; uniform sampler2D sh; varying vec3 w; ${NOISE_GLSL} ${SHADOW_GLSL}
    void main(){ vec3 V=normalize(cameraPosition-w); float d=length(cameraPosition-w); vec2 p=w.xz; vec3 c;` + (cloud ? `
      vec2 q=p*.028+uTime*.012; float f=fb(q+fb(q*1.7)*.8), g=fb(q+uSun.xz*.25+fb(q*1.7)*.8); float lit=clamp((f-g)*2.6+.55,0.,1.); c=mix(mix(col,sk,.55)*.8,col*1.06,lit)*(uAmbT*.5+uSunC*.62); c=mix(c,uSunC*1.1,pow(max(dot(-V,uSun),0.),5.)*.3);` : `
      float far=exp(-d*.012); vec2 e=vec2(.22,0.); vec2 o1=p*.33+uTime*vec2(.22,.13),o2=p*.9-uTime*vec2(.2,.32); 
      #define HH(q) (fb(o1+(q)*.33)*.9+n2(o2+(q)*.9)*.22)
      float h0=HH(vec2(0.)); vec3 n=normalize(vec3(h0-HH(e.xy),e.x*(1.5+d*.03),h0-HH(e.yx)));
      float s=texture2D(sh,(p-vec2(${cx.toFixed(1)},${cz.toFixed(1)}))/${S}.+.5).r*14.; float fr=.04+.9*pow(1.-max(dot(n,V),0.),4.); float sha=shadowAt(w,vec3(0.,1.,0.));
      vec3 deep=col*vec3(.42,.66,.82), shal=mix(col,vec3(.72,1.,.9),.45); c=mix(shal,deep,smoothstep(.3,9.,s)); c*=uAmbT*.75+uSunC*.5*mix(.45,1.,sha); c+=col*max(h0-.5,0.)*.35; 
      c=mix(c,mix(sk,uFogC,.35),fr*.75); vec3 H=normalize(V+uSun); c+=uSunC*pow(max(dot(n,H),0.),220.)*2.2*sha; c+=uSunC*smoothstep(.8,1.05,n2(p*1.6+uTime*.5)*n2(p*1.2-uTime*.4)*1.3)*exp(-d*.035)*.6;
      float fo=s+n2(p*1.1+uTime*.25)*1.1-.35; float ln=smoothstep(.75,.35,fo)+smoothstep(.22,.05,abs(fo-1.55-.45*sin(uTime*.8+s)))*.55; c=mix(c,vec3(1.)*(uAmbT*.7+uSunC*.5),clamp(ln,0.,1.)*.85);`) + `
      float f2=clamp((d-uFogR.x)/(uFogR.y-uFogR.x),0.,1.); c=mix(c,uFogC,f2*f2*(3.-2.*f2)*.94); gl_FragColor=vec4(c,1.); }` });
  const me = new THREE.Mesh(new THREE.PlaneGeometry(900, 900, 1, 1).rotateX(-Math.PI / 2), m); me.position.set(0, def.sea.y || 0, 60); return me;
}
