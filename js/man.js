// The hologram man. His body and both walks come from Blender (blender/man.py, packed into model/man.bin) and are drawn live,
// so he stays sharp however far a picture zooms in. Units are metres: x is right, y is up, z is the way he walks.
import { mix, glide } from './callout.js';

let loading = null;
export const getMan = () => loading ??= load().catch(e => { loading = null; throw e; });

async function load() {
  const res = await fetch(import.meta.resolve?.('../model/man.bin') ?? 'model/man.bin'); if (!res.ok) throw new Error(`man ${res.status}`);
  const raw = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), size = new DataView(raw).getUint32(0, true), info = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, size)));
  const bytes = new Uint8Array(raw); let at = 4 + size;
  // Numbers are stored as small steps from one to the next, low halves first.
  const steps = n => { const out = new Uint16Array(n); let v = 0; for (let i = 0; i < n; i++) { const z = bytes[at + i] | bytes[at + n + i] << 8; v = v + ((z >>> 1) ^ -(z & 1)) & 65535; out[i] = v; } at += n * 2; return out; };
  const flip = (n, k) => { const out = new Uint8Array(n * k); for (let j = 0; j < k; j++) for (let i = 0; i < n; i++) out[i * k + j] = bytes[at++]; return out; };
  const V = info.verts, Q = info.quads, B = info.bones.length, N = info.frames, axes = [steps(V), steps(V), steps(V)], ringRaw = steps(V), corner = [steps(Q), steps(Q), steps(Q), steps(Q)], joints = flip(V, 4), weights = flip(V, 4);
  const walks = Object.fromEntries(['goata', 'woata'].map(w => { const a = new Int16Array(steps(B * 12 * N).buffer), out = new Float32Array(N * B * 12); for (let c = 0; c < B * 12; c++) for (let f = 0; f < N; f++) out[f * B * 12 + c] = a[c * N + f] / (c % 4 === 3 ? 1e4 : 32000); return [w, out]; }));
  const pos = new Float32Array(V * 3), nor = new Float32Array(V * 3), ring = new Float32Array(V), tris = new Uint16Array(Q * 6);
  for (let i = 0; i < V; i++) { for (let k = 0; k < 3; k++) pos[i * 3 + k] = mix(info.lo[k], info.hi[k], axes[k][i] / 65535); ring[i] = mix(...info.ring, ringRaw[i] / 65535); }
  for (let q = 0; q < Q; q++) {
    const a = corner[0][q], [b, c, d] = [1, 2, 3].map(k => a + corner[k][q] & 65535); tris.set([a, b, c, a, c, d], q * 6);
    const e = [0, 1, 2].map(k => pos[c * 3 + k] - pos[a * 3 + k]), f = [0, 1, 2].map(k => pos[d * 3 + k] - pos[b * 3 + k]), n = [e[2] * f[1] - e[1] * f[2], e[0] * f[2] - e[2] * f[0], e[1] * f[0] - e[0] * f[1]];
    for (const v of [a, b, c, d]) for (let k = 0; k < 3; k++) nor[v * 3 + k] += n[k];
  }

  // Where every bone is at any moment of a walk, blended between the stored ones.
  function pose(walk, phase) {
    const m = new Float32Array(B * 12), t = ((phase % 1) + 1) % 1 * N, i = Math.floor(t) % N, k = t - Math.floor(t), all = walks[walk], a = i * B * 12, b = (i + 1) % N * B * 12; for (let c = 0; c < m.length; c++) m[c] = all[a + c] * (1 - k) + all[b + c] * k;
    const pts = {}; for (const [name, [bone, p]] of Object.entries(info.points)) { const o = info.bones.indexOf(bone) * 12; pts[name] = [0, 4, 8].map(r => m[o + r] * p[0] + m[o + r + 1] * p[1] + m[o + r + 2] * p[2] + m[o + r + 3]); }
    return { m, pts, phase };
  }
  // Pictures share one drawing surface. The first screen gets its own, because it moves at the same time as the example.
  const body = { pos, nor, ring, joints, weights, tris, B }; return { info, pose, draw: painter(body), painter: () => painter(body) };
}

// --- Camera -----------------------------------------------------------------------
// `turn` walks the camera around him in degrees: 0 is directly behind, 90 is his left side.
export function camera(f, ox, oy, { y = 1.45, back = 3.7, down = 0.19, turn = 0 } = {}) {
  const c = Math.cos(down), s = Math.sin(down), tc = Math.cos(turn * Math.PI / 180), ts = Math.sin(turn * Math.PI / 180);
  const cam = p => { const X = p[0] * tc - p[2] * ts, dz = p[0] * ts + p[2] * tc + back, dy = p[1] - y, deep = Math.max(0.1, dz * c - dy * s); return { x: cam.ox + cam.f * X / deep, y: cam.oy - cam.f * (dy * c + dz * s) / deep, k: cam.f / deep, deep }; };
  return Object.assign(cam, { f, ox, oy, eye: [y, back], down: [c, s], turn: [tc, ts], zoomed: (aim, to, z) => Object.assign(camera(f * z, to.x + (ox - aim.x) * z, to.y + (oy - aim.y) * z, { y, back, down, turn }), {}) });
}

// --- Drawing ----------------------------------------------------------------------
const VERT = B => `#version 300 es
precision highp float;layout(location=0)in vec3 p;layout(location=1)in vec3 n;layout(location=2)in float r;layout(location=3)in uvec4 j;layout(location=4)in vec4 w;
uniform vec4 bone[${B * 3}],view;uniform vec2 size,eye,down,turn;invariant gl_Position;out vec3 N,E;out float R,F;
void main(){vec4 a=vec4(0),b=a,c=a;for(int i=0;i<4;i++){int k=int(j[i])*3;a+=w[i]*bone[k];b+=w[i]*bone[k+1];c+=w[i]*bone[k+2];}
vec4 q=vec4(p,1);vec3 P=vec3(dot(a,q),dot(b,q),dot(c,q));N=vec3(dot(a.xyz,n),dot(b.xyz,n),dot(c.xyz,n));R=r;F=(1.-smoothstep(.05,.16,p.y))*step(abs(p.x),.4);
float X=P.x*turn.x-P.z*turn.y,Z=P.x*turn.y+P.z*turn.x+eye.y,Y=P.y-eye.x,deep=Z*down.x-Y*down.y,up=Y*down.x+Z*down.y;E=vec3(-eye.y*turn.y,eye.x,-eye.y*turn.x)-P;
gl_Position=vec4((2.*view.y/size.x-1.)*deep+2.*view.x*X/size.x,(1.-2.*view.z/size.y)*deep+2.*view.x*up/size.y,1.02*deep-.4,deep);}`;
const FRAG = `#version 300 es
precision highp float;in vec3 N,E;in float R,F;uniform vec2 rings;uniform float far,power;out vec4 o;
float mark(float d,float px){float w=max(.0013,px);return 1.-smoothstep(0.,w,d);}
void main(){vec3 n=normalize(N);float px=fwidth(R),x=R/rings.x,edge=1.-abs(dot(n,normalize(E))),busy=smoothstep(.22,.6,px/rings.x);
float line=max(mark(abs(fract(x+.5)-.5)*rings.x,px),rings.y*mark(abs(fract(x)-.5)*rings.x,px));line=mix(line,.3,busy);
float light=.62*pow(max(dot(n,normalize(vec3(-.8,.5,-.45))),0.),1.8)+.42*pow(max(dot(n,normalize(vec3(.95,.15,-.1))),0.),2.2)+.25*pow(max(dot(n,normalize(vec3(0.,.9,-.5))),0.),3.);
float v=far>.5?line*.34:light*.05+pow(edge,3.6)*1.25+.003+line*(light*.4+edge*.14+.03);vec3 c=v*(1.+.25*F)*vec3(.93,.97,1.);
c=mix(12.92*c,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));o=vec4((far>.5?.3:1.)*c*power,1);}`;
const FULL = `#version 300 es
out vec2 u;void main(){u=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(u*2.-1.,0,1);}`;
const SOFT = `#version 300 es
precision highp float;in vec2 u;uniform sampler2D t;uniform vec2 way;uniform float cut,lod;out vec4 o;
void main(){vec3 s=vec3(0);float k=0.;for(int i=-6;i<=6;i++){float g=exp(-float(i*i)/14.);s+=g*max(textureLod(t,u+way*float(i),lod).rgb-cut,0.);k+=g;}o=vec4(s/k,1);}`;
const LAST = `#version 300 es
precision highp float;in vec2 u;uniform sampler2D t,a,b,c;out vec4 o;void main(){vec3 x=texture(t,u).rgb+.45*texture(a,u).rgb+.65*texture(b,u).rgb+.6*texture(c,u).rgb;x=min(x,1.);o=vec4(x,max(x.r,max(x.g,x.b)));}`;

function painter({ pos, nor, ring, joints, weights, tris, B }) {
  const canvas = document.createElement('canvas'), g = canvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false }); if (!g) throw new Error('webgl2');
  let kit = null, frame = null; canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); kit = frame = null; });
  const program = (vs, fs) => { const p = g.createProgram(); for (const [t, s] of [[g.VERTEX_SHADER, vs], [g.FRAGMENT_SHADER, fs]]) { const o = g.createShader(t); g.shaderSource(o, s); g.compileShader(o); g.attachShader(p, o); } g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS) && !g.isContextLost()) throw new Error(g.getProgramInfoLog(p) || 'shader'); const at = {}; return Object.assign(name => at[name] ??= g.getUniformLocation(p, name), { p }); };
  function build() {
    const vao = g.createVertexArray(); g.bindVertexArray(vao);
    const put = (i, data, n, type, norm, whole) => { g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, data, g.STATIC_DRAW); g.enableVertexAttribArray(i); whole ? g.vertexAttribIPointer(i, n, type, 0, 0) : g.vertexAttribPointer(i, n, type, norm, 0, 0); };
    put(0, pos, 3, g.FLOAT); put(1, nor, 3, g.FLOAT); put(2, ring, 1, g.FLOAT); put(3, joints, 4, g.UNSIGNED_BYTE, false, true); put(4, weights, 4, g.UNSIGNED_BYTE, true);
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ELEMENT_ARRAY_BUFFER, tris, g.STATIC_DRAW); g.bindVertexArray(null);
    return { vao, none: g.createVertexArray(), body: program(VERT(B), FRAG), soft: program(FULL, SOFT), last: program(FULL, LAST) };
  }
  // Somewhere to draw: the figure itself, then three softer copies for the glow.
  function room(w, h) {
    if (frame) { for (const x of [frame.main, ...frame.soft.flat()]) { g.deleteTexture(x.t); g.deleteFramebuffer(x.f); } g.deleteFramebuffer(frame.ms); frame.rb.forEach(r => g.deleteRenderbuffer(r)); }
    const tex = (w, h, mips) => { const t = g.createTexture(), f = g.createFramebuffer(); g.bindTexture(g.TEXTURE_2D, t); g.texStorage2D(g.TEXTURE_2D, mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, g.RGBA8, w, h); g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, mips ? g.LINEAR_MIPMAP_LINEAR : g.LINEAR); for (const k of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(g.TEXTURE_2D, k, g.CLAMP_TO_EDGE); g.bindFramebuffer(g.FRAMEBUFFER, f); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t, 0); return { t, f, w, h }; };
    const ms = g.createFramebuffer(), rb = [g.createRenderbuffer(), g.createRenderbuffer()], many = Math.min(4, g.getParameter(g.MAX_SAMPLES)); g.bindFramebuffer(g.FRAMEBUFFER, ms);
    [[g.RGBA8, g.COLOR_ATTACHMENT0], [g.DEPTH_COMPONENT24, g.DEPTH_ATTACHMENT]].forEach(([kind, spot], i) => { g.bindRenderbuffer(g.RENDERBUFFER, rb[i]); g.renderbufferStorageMultisample(g.RENDERBUFFER, many, kind, w, h); g.framebufferRenderbuffer(g.FRAMEBUFFER, spot, g.RENDERBUFFER, rb[i]); });
    frame = { w, h, ms, rb, main: tex(w, h, true), soft: [2, 6, 14].map(k => [0, 1].map(() => tex(Math.max(8, Math.round(w / k)), Math.max(8, Math.round(h / k))))) };
  }
  // Draws him and hands back a canvas to copy from. The camera is in page pixels, `dpr` makes it sharp.
  return function draw(pose, cam, W, H, dpr = 1, power = 1) {
    if (g.isContextLost()) return null;
    const w = Math.max(2, Math.round(W * dpr)), h = Math.max(2, Math.round(H * dpr)); kit ??= build(); if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; } if (frame?.w !== w || frame.h !== h) room(w, h);
    // Rings sit a comfortable distance apart on screen: the finer ones fade in as the picture gets closer.
    const S = 0.0105, n = Math.log2(4.4 / (cam.f / cam.eye[1] * dpr * S)), k = Math.max(0, Math.ceil(n)), { body, soft, last } = kit;
    g.bindFramebuffer(g.FRAMEBUFFER, frame.ms); g.viewport(0, 0, w, h); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT); g.useProgram(body.p); g.bindVertexArray(kit.vao);
    g.uniform4fv(body('bone'), pose.m); g.uniform4f(body('view'), cam.f, cam.ox, cam.oy, 0); g.uniform2f(body('size'), W, H); g.uniform2fv(body('eye'), cam.eye); g.uniform2fv(body('down'), cam.down); g.uniform2fv(body('turn'), cam.turn); g.uniform2f(body('rings'), S * 2 ** k, k ? k - n : 0); g.uniform1f(body('power'), power);
    const go = () => g.drawElements(g.TRIANGLES, tris.length, g.UNSIGNED_SHORT, 0); g.enable(g.DEPTH_TEST); g.enable(g.CULL_FACE);
    g.depthFunc(g.LESS); g.cullFace(g.FRONT); g.uniform1f(body('far'), 1); go();                                                 // the far side of the rings, faint
    g.clear(g.DEPTH_BUFFER_BIT); g.cullFace(g.BACK); g.colorMask(false, false, false, false); g.uniform1f(body('far'), 0); go(); g.colorMask(true, true, true, true); // find the nearest skin
    g.depthFunc(g.LEQUAL); g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); go(); g.disable(g.BLEND); g.disable(g.DEPTH_TEST); g.disable(g.CULL_FACE);                  // and light it
    g.bindFramebuffer(g.READ_FRAMEBUFFER, frame.ms); g.bindFramebuffer(g.DRAW_FRAMEBUFFER, frame.main.f); g.blitFramebuffer(0, 0, w, h, 0, 0, w, h, g.COLOR_BUFFER_BIT, g.NEAREST); g.bindTexture(g.TEXTURE_2D, frame.main.t); g.activeTexture(g.TEXTURE0); g.generateMipmap(g.TEXTURE_2D);
    g.bindVertexArray(kit.none); g.useProgram(soft.p); const base = h / 1000;
    frame.soft.forEach(([a, b], i) => { const far = [1.3, 6.5, 17][i] * base / 1.6; for (const [from, to, x, y, cut, lod] of [[frame.main, a, 1, 0, 0.36, [1, 2.6, 3.8][i]], [a, b, 0, 1, 0, 0]]) { g.bindFramebuffer(g.FRAMEBUFFER, to.f); g.viewport(0, 0, to.w, to.h); g.bindTexture(g.TEXTURE_2D, from.t); g.uniform2f(soft('way'), x * far / w, y * far / h); g.uniform1f(soft('cut'), cut); g.uniform1f(soft('lod'), lod); g.drawArrays(g.TRIANGLES, 0, 3); } });
    g.bindFramebuffer(g.FRAMEBUFFER, null); g.viewport(0, 0, w, h); g.useProgram(last.p); [frame.main, ...frame.soft.map(s => s[1])].forEach((x, i) => { g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, x.t); g.uniform1i(last('tabc'[i]), i); }); g.drawArrays(g.TRIANGLES, 0, 3); g.activeTexture(g.TEXTURE0);
    return canvas;
  };
}

// Faint lines on the floor that slide back under his feet at walking speed.
export function drawFloor(g, cam, moved, power = 1, { gap = 0.34, wide = 0.75, from = -0.95, to = 2.8 } = {}) {
  g.save(); g.globalCompositeOperation = 'lighter'; g.lineWidth = 1;
  for (let z = Math.ceil((from + moved) / gap) * gap - moved; z < to; z += gap) {
    const a = cam([-wide, 0, z]), b = cam([wide, 0, z]), k = 0.4 * power * glide((z - from) / 0.8) * (1 - glide((z - 0.7) / (to - 0.7))), fill = g.createLinearGradient(a.x, a.y, b.x, b.y);
    for (const [t, v] of [[0, 0], [0.35, k], [0.65, k], [1, 0]]) fill.addColorStop(t, `rgb(235 238 245 / ${v})`); g.strokeStyle = fill; g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
  }
  g.restore();
}
