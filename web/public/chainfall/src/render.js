// 畫面：先把世界畫在低解析的像素畫布上，再用 WebGL 疊光照、泛光、衝擊波扭曲放大到螢幕。
// 沒有 WebGL 的環境會退回純 2D 合成，一樣能玩。
import { G, clamp, lerp } from "./ctx.js";
import { T, Q } from "./tuning.js";
import { canvas, crackTex, lightTex, pieceTex, PAL } from "./art.js";
const BACK = {}; // 背在敵人身上的小一號武器
function backTex(t) { if (BACK[t]) return BACK[t]; const s = pieceTex(t, t === "shield" ? 60 : t === "axe" ? 92 : 84, t === "shield" ? 60 : 124, 0), c = canvas(Math.round(s.width * .66), Math.round(s.height * .66)), g = c.getContext("2d"); g.imageSmoothingEnabled = false; g.drawImage(s, 0, 0, c.width, c.height); return BACK[t] = c; }
import { Background, foreground, terrain } from "./bg.js";
import * as L from "./level.js";
import { at } from "./interp.js";
import { ARMS } from "./arms.js";

const VS = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const FS = `precision highp float;varying vec2 v;uniform sampler2D uS,uG,uB,uL;uniform vec2 uBuf,uView,uOff;uniform vec4 uW[4];uniform float uScale,uBloom,uCA,uWhite,uShade,uTaps;
vec2 snap(vec2 p){vec2 f=floor(p),s=fract(p)-.5;float r=.5-.5/uScale;return(f+clamp((s-clamp(s,-r,r))*uScale,-.5,.5)+.5)/uBuf;}
void main(){vec2 q=v*uView+uOff;
for(int i=0;i<4;i++){if(uW[i].w!=0.){vec2 d=q-uW[i].xy;float l=length(d)+.001,e=(l-uW[i].z)/9.;q-=d/l*exp(-e*e)*uW[i].w;}}
vec2 u=snap(q),n=q/uBuf;vec3 s=texture2D(uS,u).rgb,g=texture2D(uG,u).rgb;
if(uCA>.01){vec2 c=(v-.5)*uCA/uBuf;s.r=texture2D(uS,snap(q+(v-.5)*uCA)).r;s.b=texture2D(uS,snap(q-(v-.5)*uCA)).b;}
vec3 li=texture2D(uL,n).rgb*2.;s*=mix(vec3(1.),li,uShade);
vec3 b=vec3(0.);vec2 t=4./uBuf;
b+=texture2D(uB,n).rgb*.22;
b+=(texture2D(uB,n+t*vec2(1.5,0.)).rgb+texture2D(uB,n-t*vec2(1.5,0.)).rgb+texture2D(uB,n+t*vec2(0.,1.5)).rgb+texture2D(uB,n-t*vec2(0.,1.5)).rgb)*.12;
if(uTaps>.5)b+=(texture2D(uB,n+t*vec2(3.,3.)).rgb+texture2D(uB,n+t*vec2(-3.,3.)).rgb+texture2D(uB,n+t*vec2(3.,-3.)).rgb+texture2D(uB,n-t*vec2(3.,3.)).rgb)*.085;
vec3 c=s+g+b*uBloom;vec2 w=v-.5;c*=1.-dot(w,w)*.62;c=mix(c,vec3(1.,.945,.77),uWhite);c=c*(1.+.06*c);gl_FragColor=vec4(c,1.);}`;

export class Renderer {
  constructor(cv) {
    this.cv = cv; this.bg = new Background(); this.land = terrain(); this.t = 0;
    this.S = canvas(8, 8); this.Gl = canvas(8, 8); this.B = canvas(8, 8); this.L = canvas(8, 8);
    try { this.initGL(); } catch { this.gl = null; }
    if (!this.gl) this.c2 = cv.getContext("2d");
    cv.addEventListener("webglcontextlost", e => { e.preventDefault(); this.lost = true; });
    cv.addEventListener("webglcontextrestored", () => { this.lost = false; this.initGL(); this.resize(); });
    this.resize(); addEventListener("resize", () => this.resize());
  }
  initGL() {
    const gl = this.gl = this.cv.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" }); if (!gl) return;
    const pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(pr, o); }
    gl.linkProgram(pr); gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ["uS", "uG", "uB", "uL", "uBuf", "uView", "uOff", "uW", "uScale", "uBloom", "uCA", "uWhite", "uShade", "uTaps"]) this.u[n] = gl.getUniformLocation(pr, n);
    this.tex = ["uS", "uG", "uB", "uL"].map((n, i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.uniform1i(this.u[n], i); return t; });
  }
  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), dpr = Math.min(devicePixelRatio || 1, Q().fx ? 2 : 1.25), k = Math.min(1, 1920 / (Math.max(w, h) * dpr)) * dpr;
    this.cv.width = Math.round(w * k); this.cv.height = Math.round(h * k); this.sw = w; this.sh = h;
    let vh = 720, vw = 720 * w / h; if (vw < 960) { vw = 960; vh = 960 * h / w; } if (vw > 1700) { vw = 1700; vh = 1700 * h / w; }
    G.cam.vw = vw; G.cam.vh = vh;
    const zm = Q().zoomMin, bw = Math.ceil(vw / 2 / zm) + 4, bh = Math.ceil(vh / 2 / zm) + 4;
    for (const [c, d] of [[this.S, 1], [this.Gl, 1], [this.B, 4], [this.L, 4]]) { c.width = Math.ceil(bw / d); c.height = Math.ceil(bh / d); }
    this.bw = bw; this.bh = bh; this.g = this.S.getContext("2d", { alpha: false }); this.e = this.Gl.getContext("2d", { alpha: false }); this.b = this.B.getContext("2d", { alpha: false }); this.l = this.L.getContext("2d", { alpha: false });
  }
  toWorld(sx, sy) { const c = G.cam; return { x: c.x + (sx / this.sw - .5) * c.vw / c.z, y: c.y + (sy / this.sh - .5) * c.vh / c.z }; }

  // ── 像素畫筆（座標都是世界座標）──
  X(x) { return (x / 2 - this.ix) | 0; } Y(y) { return (y / 2 - this.iy) | 0; }
  limb(g, x0, y0, x1, y1, w0, w1) {
    const ax = x0 / 2 - this.ix, ay = y0 / 2 - this.iy, dx = x1 / 2 - this.ix - ax, dy = y1 / 2 - this.iy - ay, n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(1, Math.min(w0, w1) * .5)));
    for (let i = 0; i <= n; i++) { const k = i / n, w = Math.round(w0 + (w1 - w0) * k); g.fillRect(Math.round(ax + dx * k - w / 2), Math.round(ay + dy * k - w / 2), w, w); }
  }
  dot(g, x, y, r) { const cx = Math.round(x / 2 - this.ix), cy = Math.round(y / 2 - this.iy); for (let j = -Math.ceil(r); j <= r; j++) { const w = Math.round(Math.sqrt(Math.max(0, r * r - j * j))); if (w) g.fillRect(cx - w, cy + j, w * 2, 1); } }
  vis(x, y, m = 120) { const a = x / 2 - this.ix, b = y / 2 - this.iy; m /= 2; return a > -m && b > -m && a < this.w + m && b < this.h + m; }
  light(x, y, r, col, a = 1) { const X = (x / 2 - this.ix) / 4, Y = (y / 2 - this.iy) / 4, s = r / 8; if (X < -s || Y < -s || X > this.w / 4 + s || Y > this.h / 4 + s) return; this.l.globalAlpha = Math.min(1, a); this.l.drawImage(lightTex(col), X - s, Y - s, s * 2, s * 2); }
  glow(x, y, r, col, a = 1) { this.e.globalAlpha = Math.min(1, a); this.e.drawImage(lightTex(col), this.X(x) - r / 2, this.Y(y) - r / 2, r, r); this.e.globalAlpha = 1; }
  box(img, x, y, a, w, h, sx, sy) { const g = this.g; if (Math.abs(a) < .003) { const X = Math.round(x / 2 - this.ix - w / 2), Y = Math.round(y / 2 - this.iy - h / 2); sx === undefined ? g.drawImage(img, X, Y) : g.drawImage(img, sx, sy, w, h, X, Y, w, h); return; } g.setTransform(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), x / 2 - this.ix, y / 2 - this.iy); sx === undefined ? g.drawImage(img, -w / 2, -h / 2) : g.drawImage(img, sx, sy, w, h, -w / 2, -h / 2, w, h); g.setTransform(1, 0, 0, 1, 0, 0); }

  figure(P, s, c, o = {}) { // 先描邊再填色，剪影才讀得出來
    const g = o.g || this.g, W = o.w || 1, a = 4.2 * s * W, l = 4.8 * s * W, ex = o.flat ? 0 : 2;
    for (let pass = o.flat ? 1 : 0; pass < 2; pass++) {
      const k = pass ? 0 : ex; g.fillStyle = pass ? c.fill : c.rim;
      this.limb(g, P[0], P[1], P[10], P[11], a * .9 + k, a * .8 + k); this.limb(g, P[10], P[11], P[12], P[13], a * .8 + k, a * .8 + k);
      this.limb(g, P[2], P[3], P[18], P[19], l + k, l * .85 + k); this.limb(g, P[18], P[19], P[20], P[21], l * .85 + k, l * .8 + k);
      this.limb(g, P[0], P[1], P[2], P[3], (o.fat || 1) * 8 * s + k, (o.fat || 1) * 6 * s + k);
      this.limb(g, P[2], P[3], P[14], P[15], l + k, l * .85 + k); this.limb(g, P[14], P[15], P[16], P[17], l * .85 + k, l * .8 + k);
      this.dot(g, P[4], P[5], 5.2 * s + k / 2);
      if (o.hood) this.limb(g, P[4], P[5] - 6 * s, P[4] - o.f * 12 * s, P[5] - 13 * s, 5 * s + k, 1 + k);
      this.limb(g, P[0], P[1], P[6], P[7], a * .9 + k, a * .8 + k); this.limb(g, P[6], P[7], P[8], P[9], a * .8 + k, a * .85 + k);
    }
  }
  drawEnemy(e) {
    if (!this.vis(e.x, e.y, 160)) return;
    const P = e.pts, s = e.s, g = this.g, E = this.e, hit = e.flash > 0, col = hit ? { fill: "#fff1c5", rim: "#ffffff" } : e.dead ? { fill: "#150c1a", rim: "#5d2142" } : e.heavy ? { fill: "#26101c", rim: "#ff5a3c" } : { fill: "#200b18", rim: "#d62d52" };
    if (e.trail.length > 2) { E.fillStyle = "#EF3154"; for (let i = 2; i < e.trail.length; i += 2) { const k = i / e.trail.length; E.globalAlpha = .3 * k * Math.min(1, T.trail); this.limb(E, e.trail[i - 2], e.trail[i - 1], e.trail[i], e.trail[i + 1], 10 * s * k, 12 * s * k); } E.globalAlpha = 1; }
    if (e.fade < 1) g.globalAlpha = Math.max(0, e.fade);
    if (e.gear && !e.dead) { const mx = (P[0] + P[2]) / 2, my = (P[1] + P[3]) / 2, a = e.rag ? Math.atan2(P[0] - P[2], P[3] - P[1]) + .5 : -.55 * e.f, t = backTex(e.gear), col2 = ARMS[e.gear].col; this.box(t, mx - Math.cos(a) * 7 * e.f, my - 6, a, t.width, t.height); this.glow(mx, my - 14, 30, col2, .34); this.light(mx, my, 150, col2, .4); } // 背著武器的，勾他就能搶過來
    if (!e.dead && e.state !== "grab") { // 刀
      const hx = P[12], hy = P[13], a = Math.atan2(P[13] - P[11], P[12] - P[10]) - .5 * e.f, len = 30 * s; g.fillStyle = "#0c0a14"; this.limb(g, hx, hy, hx + Math.cos(a) * len, hy + Math.sin(a) * len, 5 * s, 4 * s); g.fillStyle = hit ? "#fff" : "#a9657a"; this.limb(g, hx, hy, hx + Math.cos(a) * len, hy + Math.sin(a) * len, 2, 2);
      if (e.atk > .4) { E.fillStyle = "#EF3154"; E.globalAlpha = .8; this.limb(E, hx, hy, hx + Math.cos(a) * len, hy + Math.sin(a) * len, 2, 3); E.globalAlpha = 1; }
    }
    this.figure(P, s, col, { hood: !e.heavy, f: e.f, fat: e.heavy ? 1.75 : 1.05 });
    if (e.heavy) { g.fillStyle = col.rim; for (const d of [-1, 1]) this.limb(g, P[4] + d * 8 * s, P[5] - 4 * s, P[4] + d * 15 * s, P[5] - 14 * s, 4, 1); const mx = (P[0] + P[2]) / 2, my = (P[1] + P[3]) / 2; g.fillStyle = "#FF702E"; this.dot(g, mx, my, 4); E.fillStyle = "#ff702e"; this.dot(E, mx, my, 3); this.light(mx, my, 150, "#ff702e", .4); }
    g.globalAlpha = 1;
    if (!e.dead) { const d = e.rag ? 0 : e.f * 3 * s; E.fillStyle = e.atk > 0 ? "#fff1c5" : "#ff5a6e"; const X = this.X(P[4] + d), Y = this.Y(P[5]); E.fillRect(X - 2, Y, 2, 2); E.fillRect(X + 1, Y, 2, 2); }
    if (e.state === "getup" && !T.reduced && (G.time * 14 | 0) % 2) { E.fillStyle = "#5d2142"; this.dot(E, P[4], P[5], 3); }
  }
  ribbon(g, a, b, w0, w1) { for (let i = 0; i < Math.min(a.n, b.n); i++) this.limb(g, a.p[i * 2], a.p[i * 2 + 1], b.p[i * 2], b.p[i * 2 + 1], w0 + (w1 - w0) * i / a.n, w0 + (w1 - w0) * i / a.n); }
  strand(g, r, w0, w1) { for (let i = 1; i < r.n; i++) { const k = i / r.n; this.limb(g, r.p[i * 2 - 2], r.p[i * 2 - 1], r.p[i * 2], r.p[i * 2 + 1], w0 + (w1 - w0) * k, w0 + (w1 - w0) * k); } }
  drawPlayer(p) {
    const g = this.g, E = this.e, P = p.pts, rh = G.chain.held ? G.chain.charge : 0, hit = p.hitF > 0;
    for (const o of p.ghosts) { E.globalAlpha = Math.max(0, o.a) * .15; this.figure(o.p, 1, { fill: "#1f8f8a" }, { flat: true, g: E }); } E.globalAlpha = 1;
    // 圍巾、披風
    g.fillStyle = "#0a2a33"; for (const s of p.scarf) this.strand(g, s, 5, 2); g.fillStyle = "#2fb3ab"; for (const s of p.scarf) this.strand(g, s, 3, 1);
    g.fillStyle = "#2b8b8e"; for (const c of p.cape) this.strand(g, c, 8, 4); this.ribbon(g, p.cape[0], p.cape[2], 8, 5);
    g.fillStyle = "#10283a"; for (const c of p.cape) this.strand(g, c, 6, 2); this.ribbon(g, p.cape[0], p.cape[2], 6, 3); g.fillStyle = "#1c4a58"; this.strand(g, p.cape[1], 2, 1);
    this.figure(P, 1, hit ? { fill: "#EF3154", rim: "#fff" } : { fill: "#06070d", rim: "#3fd9c6" }, { f: p.f });
    // 兜帽尖角、面甲、胸口核心（頭跟著上半身轉）
    const uf = p.uf; g.fillStyle = "#3fd9c6"; this.limb(g, P[4] - uf * 5, P[5] - 9, P[4] - uf * 17, P[5] - 16, 5, 2); g.fillStyle = "#06070d"; this.limb(g, P[4] - uf * 4, P[5] - 7, P[4] - uf * 14, P[5] - 14, 4, 1);
    const hx = this.X(P[4] + uf * 4), hy = this.Y(P[5]); E.fillStyle = "#c9fff6"; E.fillRect(hx - 2, hy, 5, 1); E.fillStyle = "#49FFE1"; E.fillRect(hx - 2, hy + 1, 4, 1);
    const cx = lerp(P[0], P[2], .36), cy = lerp(P[1], P[3], .36), pu = .75 + Math.sin(this.t * 5) * .15 + rh * .3; E.fillStyle = "#49FFE1"; this.dot(E, cx, cy, 2.2); E.fillStyle = "#fff"; E.fillRect(this.X(cx) - 1, this.Y(cy) - 1, 2, 2); this.glow(cx, cy, 26, "#49FFE1", .5 * pu); this.light(p.x, p.y, 300 + rh * 120, "#49FFE1", .34 * pu);
  }
  drawChain() {
    const K = G.chain, g = this.g, E = this.e; if (K.state === "idle" || K.nodes.length < 2) return;
    const N = K.nodes.map(q => ({ x: lerp(q.x0 ?? q.x, q.x, G.alpha), y: lerp(q.y0 ?? q.y, q.y, G.alpha) })), ch = K.held ? K.charge : 0, gk = K.gripK, slip = gk < .3 && (this.t * 12 | 0) % 2, hot = slip ? "#EF3154" : ch > .66 ? "#FF702E" : ch > .3 ? "#FFF1C5" : "#49FFE1", cleave = K.att?.specialEffect === "cleave", wide = K.att?.gear ? 1.7 : 1, mv = G.combo.mv;
    this.drawPath(K);
    if (gk < 1 && K.att?.alive) { // 掙脫倒數：抓著的人頭上一條，快斷時變紅閃爍
      const c = K.att.pos(), w = 26, X = this.X(c.x) - w / 2 | 0, Y = this.Y(c.y - 46 * (K.tgt.s || 1)) | 0; g.fillStyle = "#08101c"; g.fillRect(X - 1, Y - 1, w + 2, 5); g.fillStyle = "#2b3859"; g.fillRect(X, Y, w, 3); E.fillStyle = gk < .3 ? slip ? "#fff1c5" : "#EF3154" : "#49FFE1"; E.globalAlpha = 1; E.fillRect(X, Y, Math.max(1, Math.round(w * gk)), 3);
    }
    if ((K.held || K.state === "whip") && K.trail.length > 8 && T.trail > 0) { // 掃過的弧光：動能越滿越長越熱
      const R = K.trail, h = G.player.hand, n = R.length; for (let i = 4; i < n; i += 4) {
        const k = i / n, v = clamp((R[i + 2] - 600) / 2200, 0, 1); if (!v) continue;
        E.fillStyle = cleave ? (v > .6 ? "#ffd0d6" : "#EF3154") : v > .75 && !ch ? "#FFF1C5" : hot; E.globalAlpha = (mv ? mv.aim ? .07 : .16 : .13 + ch * .1) * k * v * Math.min(1, T.trail); const w = (10 + ch * 5) * k * wide; this.limb(E, R[i - 4], R[i - 3], R[i], R[i + 1], w, w + 1);
        if (cleave) { E.globalAlpha = .5 * k * v; E.fillStyle = "#fff1f2"; const o = 34, a = R[i - 1], b = R[i + 3]; this.limb(E, R[i - 4] + Math.cos(a) * o, R[i - 3] + Math.sin(a) * o, R[i] + Math.cos(b) * o, R[i + 1] + Math.sin(b) * o, 2 * k + 1, 3 * k + 1); }
        if (v > .3) { E.globalAlpha = (.05 + ch * .05) * k * v; E.fillStyle = cleave ? "#EF3154" : hot; E.beginPath(); E.moveTo(this.X(h.x), this.Y(h.y)); E.lineTo(this.X(R[i - 4]), this.Y(R[i - 3])); E.lineTo(this.X(R[i]), this.Y(R[i + 1])); E.fill(); }
      } E.globalAlpha = 1;
    }
    const tn = K.state === "grapple" ? .8 : K.tension, flow = this.t * (34 + ch * 60); let acc = 0, idx = 0;
    for (let i = 1; i < N.length; i++) {
      const a = N[i - 1], b = N[i], dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || .01; let d = 9 - acc;
      while (d <= l) { const x = this.X(a.x + dx * d / l), y = this.Y(a.y + dy * d / l), odd = idx++ & 1; g.fillStyle = "#08101c"; g.fillRect(x - 3, y - 3, 6, 6); g.fillStyle = odd ? "#7fb6c4" : "#3d6b82"; g.fillRect(x - 2, y - 2, 4, 4); if (odd) { g.fillStyle = "#08101c"; g.fillRect(x - 1, y - 1, 2, 2); } const q = (idx * 9 - flow * 9) % 90; E.globalAlpha = Math.min(1, .18 + tn * .5 + ch * .3 + (q > -14 && q < 0 || q > 76 ? .5 : 0)); E.fillStyle = hot; E.fillRect(x - 1, y - 1, 2, 2); d += 9; }
      acc = l - (d - 9);
    }
    E.globalAlpha = 1; const t = N[N.length - 1], u = N[N.length - 2], a = Math.atan2(t.y - u.y, t.x - u.x); g.fillStyle = "#c9f3ee"; for (const s of [-.7, .7]) this.limb(g, t.x, t.y, t.x - Math.cos(a + s) * -13, t.y + Math.sin(a + s) * 13, 3, 2); this.glow(t.x, t.y, 20 + ch * 16, hot, .28 + tn * .2 + ch * .12); this.light(t.x, t.y, 220 + ch * 160, hot, .25 + tn * .35);
  }
  drawHint() { // 勾點準星：四個角框住現在按右鍵會勾到的東西
    const q = G.chain.hint; if (!q || !T.reticle) return; const c = q.body ? q.body.getPosition() : q, E = this.e, an = q.anchor, col = an ? "#49FFE1" : q.tough ? "#FF702E" : q.kind === "enemy" ? "#fff1c5" : q.gear ? ARMS[q.type].col : "#fff1c5", r = (an ? 9 : q.kind === "enemy" ? 17 * q.s : 15) + Math.sin(this.t * 7) * 1.2 | 0, X = this.X(c.x), Y = this.Y(c.y); E.fillStyle = col;
    for (const a of [-1, 1]) for (const b of [-1, 1]) { E.globalAlpha = .95; E.fillRect(X + a * r - (a > 0 ? 3 : 0), Y + b * r, 4, 1); E.fillRect(X + a * r, Y + b * r - (b > 0 ? 3 : 0), 1, 4); } if (an) { E.fillRect(X - 1, Y - 1, 2, 2); this.glow(c.x, c.y, 26, col, .4); } if (q.tough) for (let i = -3; i <= 3; i++) { E.fillRect(X + i, Y - r - 9 + i, 2, 1); E.fillRect(X + i, Y - r - 9 - i, 2, 1); } E.globalAlpha = 1; // 橘色打叉＝太重，先打倒
  }
  drawPath(K) { // 投擲軌跡：半透明虛線
    const P = K.predict(); if (P.length < 4) return; const E = this.e; let acc = -this.t * 90 % 26; if (acc < 0) acc += 26; E.fillStyle = "#c9fff6"; let run = 0;
    for (let i = 2; i < P.length; i += 2) { const dx = P[i] - P[i - 2], dy = P[i + 1] - P[i - 1], l = Math.hypot(dx, dy) || 1; for (let d = acc; d < l; d += 26) { const f = clamp(1 - (run + d) / 780, 0, 1); E.globalAlpha = .62 * f; const x = P[i - 2] + dx * d / l, y = P[i - 1] + dy * d / l; this.limb(E, x, y, x + dx / l * 11, y + dy / l * 11, 2, 2); } acc = ((acc - l) % 26 + 26) % 26; run += l; }
    E.globalAlpha = 1;
  }
  drawWorld() {
    const g = this.g, E = this.e, t = this.t, D = G.destr, pre = (p, w, h) => this.vis(p.x, p.y, Math.max(w, h) + 40);
    for (const n of D.panels) if (n.on && this.vis(n.x, n.y, 260)) this.box(n.tex, n.x, n.y, 0, n.tex.width, n.tex.height);
    g.drawImage(this.land, -this.ix, -this.iy);
    // 熔岩
    const lx = this.X(L.LAVA.x), ly = this.Y(L.LAVA.y), lw = L.LAVA.w / 2; if (lx < this.w && lx + lw > 0) { for (let i = 0; i < lw; i++) { const y = Math.sin(i * .11 + t * 1.7) * 1.6 + Math.sin(i * .05 - t) * 1.4 | 0; g.fillStyle = "#c2352e"; g.fillRect(lx + i, ly + y, 1, 48 - y); g.fillStyle = Math.sin(i * .23 + t * 1.1) > .4 ? "#ffb14d" : "#ff702e"; g.fillRect(lx + i, ly + y, 1, 3 + (Math.sin(i * .31 - t * 2) * 2 | 0)); E.fillStyle = "#ff702e"; E.fillRect(lx + i, ly + y, 1, 2); } E.fillStyle = "#7a2418"; E.fillRect(lx, ly + 4, lw, 40); }
    for (let i = 0; i < 4; i++) this.light(L.LAVA.x + 40 + i * 88, L.LAVA.y - 20, 420, "#ff702e", .55 + Math.sin(t * 3 + i) * .06);
    for (const [x, y] of L.LAMPS) { const f = .8 + Math.sin(t * 9 + x) * .05 + Math.sin(t * 23 + x) * .04; this.light(x, y + 20, 520, "#ffb45e", .62 * f); if (this.vis(x, y)) this.glow(x, y + 4, 40, "#ffb45e", .5 * f); }
    for (const [x, y] of L.RINGS) if (this.vis(x, y)) { const near = G.chain.state === "grapple" && Math.hypot(G.chain.hx - x, G.chain.hy - y) < 30, X = this.X(x), Y = this.Y(y); g.fillStyle = "#0a1220"; this.dot(g, x, y, 7); g.fillStyle = "#4d8f9c"; this.dot(g, x, y, 6); g.fillStyle = "#0a1220"; this.dot(g, x, y, 3); E.fillStyle = "#49FFE1"; E.globalAlpha = near ? 1 : .45 + Math.sin(t * 3 + x) * .15; E.fillRect(X - 1, Y - 1, 2, 2); E.fillRect(X - 5, Y, 1, 1); E.fillRect(X + 4, Y, 1, 1); E.globalAlpha = 1; this.light(x, y, 130, "#49FFE1", .3); }
    for (const m of G.fx.marks) if (this.vis(m.x, m.y)) { g.globalAlpha = clamp(4 - m.t * .3, 0, 1) * .85; const c = crackTex(110, 110, 3, m.seed); g.drawImage(c, 0, 0, c.width, c.height, this.X(m.x) - 27, this.Y(m.y) - 27, 55, 55); g.globalAlpha = 1; }
    for (const p of D.pieces) {
      if (p.dead) continue; const c = at(p), a = c.a; if (!pre(c, p.w, p.h)) continue;
      const k = p.shake * 4, sx = k ? (Math.random() - .5) * k : 0, st = p.stage; this.box(p.tex, c.x + sx, c.y, a, p.tex.width, p.tex.height); if (st) this.box(crackTex(p.w, p.h, st, p.id), c.x + sx, c.y, a, p.tex.width, p.tex.height);
    }
    for (const p of D.props) {
      if (p.dead) continue; const c = at(p); if (p.rope) { g.fillStyle = "#3d5570"; for (let y = p.top.y; y < c.y - 26; y += 12) { const k = (y - p.top.y) / (c.y - p.top.y), X = this.X(lerp(p.top.x, c.x, k)), Y = this.Y(y), o = (y - p.top.y) / 12 & 1; g.fillRect(X - (o ? 2 : 1), Y, o ? 4 : 2, 6); if (o) { g.fillStyle = "#0a0f1c"; g.fillRect(X - 1, Y + 1, 2, 4); g.fillStyle = "#3d5570"; } } }
      if (!pre(c, 90, 90)) continue; this.box(p.tex, c.x, c.y, c.a, p.tex.width, p.tex.height); if (p.gear) this.gearGlow(p, c);
      if (p.type === "barrel") { this.glow(c.x, c.y, 20 + (p.fuse ? 20 : 0), "#ff702e", .28 + Math.sin(t * 6 + c.x) * .1 + (p.fuse ? .5 : 0)); this.light(c.x, c.y, 130, "#ff702e", .3); }
      if (p.flash > 0 && !p.gear) { E.globalAlpha = .6; E.fillStyle = "#fff1c5"; this.dot(E, c.x, c.y, p.w / 4); E.globalAlpha = 1; }
    }
    for (const d of D.debris) { const c = at(d); if (!pre(c, d.w, d.h)) continue; if (d.life < 1) g.globalAlpha = clamp(d.life, 0, 1); this.box(d.tex, c.x, c.y, c.a, Math.max(2, Math.round(d.w / 2)), Math.max(2, Math.round(d.h / 2)), Math.max(0, d.sx | 0), Math.max(0, d.sy | 0)); g.globalAlpha = 1; }
  }
  gearGlow(p, c) { // 武器放在地上也看得到、認得出來
    const E = this.e, held = G.chain.tgt === p || G.chain.bag?.o === p, low = p.dur / p.max, bad = p.broken ? .5 + .5 * Math.sin(this.t * 22) : 0, u = Math.sin(c.a), v = -Math.cos(c.a), k = (held ? .5 + G.chain.charge * .45 : .3 + Math.sin(this.t * 3 + p.home[0]) * .1) + bad * .5, col = p.broken ? "#ff3a1e" : ARMS[p.type].col, o = p.type === "shield" ? 0 : 36;
    this.glow(c.x + u * o, c.y + v * o, p.type === "shield" ? 34 : 46, col, k); this.light(c.x + u * o, c.y + v * o, 170, col, k * .7);
    if (low < .67) this.box(crackTex(p.type === "shield" ? 52 : 74, p.type === "shield" ? 52 : 46, low <= 0 ? 3 : low < .34 ? 2 : 1, p.id2 ??= Math.random() * 99 | 0), c.x + u * o, c.y + v * o, c.a, p.type === "shield" ? 26 : 37, p.type === "shield" ? 26 : 23); // 越用越多裂痕
    if (!held && !p.final && !(p.flying > 0) && Math.abs(c.y - L.GROUND) < 220) { const X = this.X(c.x), Y = this.Y(c.y) - 14; E.fillStyle = col; for (let i = 0; i < 7; i++) { E.globalAlpha = (.2 - i * .026) * (.8 + Math.sin(this.t * 4 + p.home[0]) * .2); E.fillRect(X - 3 + (i >> 1), Y - 10 - i * 8, 6 - (i >> 1) * 2 || 1, 8); } E.globalAlpha = 1; } // 光柱：遠遠就看到哪裡有武器可以拿
    if (p.flash > 0) { E.globalAlpha = .4; E.fillStyle = "#fff1c5"; this.dot(E, c.x + u * o, c.y + v * o, 12); E.globalAlpha = 1; }
  }
  drawFx() {
    const g = this.g, E = this.e, F = G.fx;
    for (const q of F.p) {
      const x = q.x / 2 - this.ix, y = q.y / 2 - this.iy; if (x < -10 || y < -10 || x > this.w + 10 || y > this.h + 10) continue; const k = 1 - q.t / q.life;
      if (q.k === 0) { const s = Math.max(1, q.size / 2 * (1.5 - k * .7)) | 0; g.globalAlpha = k * .55; g.fillStyle = q.col; g.fillRect(x - s / 2 | 0, y - s / 2 | 0, s, s); if (s > 4) g.fillRect((x - s / 2 | 0) + 1, (y - s / 2 | 0) - 1, s - 2, s + 2); }
      else if (q.k === 2) { const s = Math.max(1, q.size / 2 | 0); g.globalAlpha = Math.min(1, k * 3); g.fillStyle = q.col; g.fillRect(x | 0, (y | 0) - s, s, s); }
      else if (q.k === 1 || q.k === 4) { E.globalAlpha = Math.min(1, k * 1.6); E.fillStyle = q.col; this.limb(E, q.x, q.y, q.x - q.vx * .024, q.y - q.vy * .024, Math.max(1, q.size), 1); }
      else { const s = Math.max(1, q.size / 2 * (.35 + k * .65)) | 0; E.globalAlpha = Math.min(1, k * 1.5); E.fillStyle = q.col; E.fillRect(x | 0, y | 0, s, s); }
    }
    g.globalAlpha = 1;
    for (const r of F.rings) { const k = r.t / r.life, R = r.r / 2 * (1 - Math.pow(1 - k, 3)), X = this.X(r.x), Y = this.Y(r.y), w = Math.max(1, (1 - k) * 4) | 0; E.globalAlpha = (1 - k) * .85; E.fillStyle = r.col; const n = Math.max(12, R * 2.2) | 0; for (let i = 0; i < n; i++) { const a = i / n * 6.283; E.fillRect(X + Math.cos(a) * R | 0, Y + Math.sin(a) * R * .92 | 0, w, w); } }
    for (const s of F.slashes) { const k = s.t / s.life; E.globalAlpha = 1 - k; E.fillStyle = s.col; if (s.arc) { for (let i = 0; i < 14; i++) { const a = -1.5 + i / 13 * 2.4, R = 52 * s.s; const x = s.x - s.arc * 18 + Math.cos(a) * R * s.arc, y = s.y + Math.sin(a) * R; this.limb(E, x, y, x, y, 1 + 4 * Math.sin(i / 13 * 3.1) * (1 - k), 1); } } else { const c = Math.cos(s.a + .9), q = Math.sin(s.a + .9), l = s.len * (.5 + k); this.limb(E, s.x - c * l, s.y - q * l, s.x, s.y, 1, 4 * (1 - k) + 1); this.limb(E, s.x, s.y, s.x + c * l, s.y + q * l, 4 * (1 - k) + 1, 1); } }
    E.globalAlpha = 1;
    for (const f of F.flashes) { const k = 1 - f.t / f.life; this.light(f.x, f.y, f.r * (1.3 - k * .3), f.col, k * .4); this.glow(f.x, f.y, f.r * .28, f.col, k * (T.reduced ? .1 : .26)); } // 只亮一下，不蓋住人和鎖鏈
    if (F.lines > 0 && !T.reduced) { E.globalAlpha = clamp(F.lines * 4, 0, .55); E.fillStyle = "#fff1c5"; const c = Math.cos(F.lineA), s = Math.sin(F.lineA); for (let i = 0; i < 26; i++) { const o = (i / 26 - .5) * 1.5 * this.h, d = (Math.random() - .5) * this.w, x = this.w / 2 + c * d - s * o, y = this.h / 2 + s * d + c * o; if (Math.abs(o) < 46) continue; const l = 40 + Math.random() * 80; const X = (x + this.ix) * 2, Y = (y + this.iy) * 2; this.limb(E, X, Y, X + c * l * 2, Y + s * l * 2, 1, 1); } E.globalAlpha = 1; }
  }
  drawPhys() { // 物理框：除錯用
    const g = this.e; g.lineWidth = 1;
    for (let b = G.phys.w.getBodyList(); b; b = b.getNext()) { if (!b.isActive()) continue; const p = b.getPosition(); if (!this.vis(p.x, p.y, 400)) continue; g.strokeStyle = !b.isDynamic() ? "#3a5a8a" : b.isAwake() ? "#7dff7a" : "#6a6a7a"; g.setTransform(Math.cos(b.getAngle()) / 2, Math.sin(b.getAngle()) / 2, -Math.sin(b.getAngle()) / 2, Math.cos(b.getAngle()) / 2, p.x / 2 - this.ix, p.y / 2 - this.iy); for (let f = b.getFixtureList(); f; f = f.getNext()) { const s = f.getShape(); g.beginPath(); if (s.getType() === "circle") { const c = s.getCenter(); g.arc(c.x, c.y, s.getRadius(), 0, 7); } else if (s.m_vertices) s.m_vertices.forEach((v, i) => i ? g.lineTo(v.x, v.y) : g.moveTo(v.x, v.y)); g.closePath(); g.stroke(); } }
    g.setTransform(1, 0, 0, 1, 0, 0);
  }
  frame(dt) {
    if (this.lost) return; this.t = G.time;
    const c = G.cam, z = c.z, vw = c.vw / 2 / z, vh = c.vh / 2 / z, ox = (c.x + (c.ox || 0)) / 2 - vw / 2, oy = (c.y + (c.oy || 0)) / 2 - vh / 2;
    this.ix = Math.floor(ox); this.iy = Math.floor(oy); this.w = Math.min(this.bw, Math.ceil(vw) + 2); this.h = Math.min(this.bh, Math.ceil(vh) + 2);
    const g = this.g, E = this.e, l = this.l; g.imageSmoothingEnabled = false;
    E.globalCompositeOperation = "source-over"; E.globalAlpha = 1; E.fillStyle = "#000"; E.fillRect(0, 0, this.w, this.h); E.globalCompositeOperation = "lighter";
    l.globalCompositeOperation = "source-over"; l.globalAlpha = 1; l.fillStyle = "#5a5f7c"; l.fillRect(0, 0, this.w, this.h); l.globalCompositeOperation = "lighter";
    this.bg.draw(g, E, this.ix, this.iy, this.w, this.h, this.t, T.bgDetail);
    this.drawWorld();
    for (const e of G.enemies.list) if (!e.gone && e.dead) this.drawEnemy(e);
    for (const e of G.enemies.list) if (!e.gone && !e.dead) this.drawEnemy(e);
    this.drawPlayer(G.player); this.drawChain(); this.drawHint(); this.drawFx(); foreground(g, this.ix, this.w, this.h, this.t);
    if (T.phys) this.drawPhys();
    this.b.globalCompositeOperation = "source-over"; this.b.imageSmoothingEnabled = true; this.b.drawImage(this.Gl, 0, 0, this.bw, this.bh, 0, 0, this.B.width, this.B.height);
    this.gl ? this.post(ox - this.ix, oy - this.iy, vw, vh) : this.flat(ox - this.ix, oy - this.iy, vw, vh);
  }
  post(fx, fy, vw, vh) {
    const gl = this.gl, u = this.u; gl.viewport(0, 0, this.cv.width, this.cv.height);
    [this.S, this.Gl, this.B, this.L].forEach((c, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, this.tex[i]); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); });
    gl.uniform2f(u.uBuf, this.bw, this.bh); gl.uniform2f(u.uView, vw, vh); gl.uniform2f(u.uOff, fx, fy); gl.uniform1f(u.uScale, Math.max(1, this.cv.width / vw)); gl.uniform1f(u.uBloom, T.bloom * 1.5); gl.uniform1f(u.uShade, T.shadow); gl.uniform1f(u.uTaps, Q().fx); gl.uniform1f(u.uWhite, T.reduced ? 0 : G.fx.white); gl.uniform1f(u.uCA, T.reduced || !Q().fx ? 0 : G.fb.ca * 4);
    const W = new Float32Array(16); if (Q().fx) G.fx.waves.forEach((w, i) => { const k = w.t / w.life; W.set([w.x / 2 - this.ix, w.y / 2 - this.iy, w.r / 2 * (1 - Math.pow(1 - k, 2)), 7 * (1 - k) * T.distort], i * 4); }); gl.uniform4fv(u.uW, W);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  flat(fx, fy, vw, vh) {
    const c = this.c2, W = this.cv.width, H = this.cv.height; c.imageSmoothingEnabled = false; c.globalCompositeOperation = "source-over"; c.drawImage(this.S, fx, fy, vw, vh, 0, 0, W, H);
    c.imageSmoothingEnabled = true; c.globalCompositeOperation = "multiply"; c.globalAlpha = clamp(T.shadow * .6, 0, 1); c.drawImage(this.L, fx / 4, fy / 4, vw / 4, vh / 4, 0, 0, W, H); c.globalCompositeOperation = "lighter"; c.globalAlpha = clamp(T.bloom * .7, 0, 1); c.drawImage(this.B, fx / 4, fy / 4, vw / 4, vh / 4, 0, 0, W, H); c.globalAlpha = 1; c.imageSmoothingEnabled = false; c.drawImage(this.Gl, fx, fy, vw, vh, 0, 0, W, H);
  }
}
export { PAL };
