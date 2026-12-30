// 畫面：世界先畫在低解析像素畫布，再用 WebGL 放大、疊光暈。沒有 WebGL 就用一般畫布，一樣能玩
import { clamp, lerp, rng } from "./base.js";
import { ZONES, LAYERW, BAYER, canvas, zoneSteps, chainTex, orbTex, barrelTex, lightTex, TILEH } from "./art.js";
import { M, HALF, T } from "./tune.js";
import { BEAM } from "./level.js";
import { Foe } from "./actor.js";
export const ZLEN = 600;
const VS = "attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}";
const FS = `precision highp float;varying vec2 v;uniform sampler2D uS,uG,uB;uniform vec2 uBuf,uView,uOff;uniform vec4 uW[3];uniform float uScale,uBloom,uCA,uWhite;
vec2 snap(vec2 p){vec2 f=floor(p),s=fract(p)-.5;float r=.5-.5/uScale;return(f+clamp((s-clamp(s,-r,r))*uScale,-.5,.5)+.5)/uBuf;}
void main(){vec2 q=v*uView+uOff;for(int i=0;i<3;i++){if(uW[i].w!=0.){vec2 d=q-uW[i].xy;float l=length(d)+.001,e=(l-uW[i].z)/9.;q-=d/l*exp(-e*e)*uW[i].w;}}
vec2 n=q/uBuf;vec3 s=texture2D(uS,snap(q)).rgb,g=texture2D(uG,snap(q)).rgb;if(uCA>.01){s.r=texture2D(uS,snap(q+(v-.5)*uCA)).r;s.b=texture2D(uS,snap(q-(v-.5)*uCA)).b;}
vec3 b=texture2D(uB,n).rgb*.24;vec2 t=4./uBuf;b+=(texture2D(uB,n+t*vec2(1.5,0.)).rgb+texture2D(uB,n-t*vec2(1.5,0.)).rgb+texture2D(uB,n+t*vec2(0.,1.5)).rgb+texture2D(uB,n-t*vec2(0.,1.5)).rgb)*.13;b+=(texture2D(uB,n+t*vec2(3.,3.)).rgb+texture2D(uB,n+t*vec2(-3.,3.)).rgb+texture2D(uB,n+t*vec2(3.,-3.)).rgb+texture2D(uB,n-t*vec2(3.,3.)).rgb)*.08;
vec3 c=s+g+b*uBloom;vec2 w=v-.5;c*=1.-dot(w,w)*.55;c=mix(c,vec3(1.,.96,.84),uWhite);gl_FragColor=vec4(c*(1.+.06*c),1.);}`;
export class Renderer {
  constructor(cv) {
    this.cv = cv; this.S = canvas(8, 8); this.Gl = canvas(8, 8); this.B = canvas(8, 8); this.zones = []; this.todo = []; this.foes = new Map(); this.streaks = Array.from({ length: 16 }, () => ({ x: Math.random(), y: Math.random(), l: Math.random(), v: 1 + Math.random() }));
    try { this.initGL(); } catch { this.gl = null; } if (!this.gl) this.c2 = cv.getContext("2d");
    cv.addEventListener("webglcontextlost", e => { e.preventDefault(); this.lost = true; }); cv.addEventListener("webglcontextrestored", () => { this.lost = false; this.initGL(); this.resize(); });
    this.resize(); addEventListener("resize", () => this.resize());
  }
  initGL() {
    const gl = this.gl = this.cv.getContext("webgl", { alpha: false, antialias: false, depth: false, powerPreference: "high-performance" }); if (!gl) return;
    const pr = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(o)); gl.attachShader(pr, o); }
    gl.linkProgram(pr); gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); const a = gl.getAttribLocation(pr, "p"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    this.u = {}; for (const n of ["uS", "uG", "uB", "uBuf", "uView", "uOff", "uW", "uScale", "uBloom", "uCA", "uWhite"]) this.u[n] = gl.getUniformLocation(pr, n);
    this.tex = ["uS", "uG", "uB"].map((n, i) => { const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); gl.uniform1i(this.u[n], i); return t; });
  }
  resize() {
    const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight), dpr = Math.min(devicePixelRatio || 1, 2), k = Math.min(1, 1920 / (Math.max(w, h) * dpr)) * dpr; this.cv.width = Math.round(w * k); this.cv.height = Math.round(h * k);
    let vh = 660, vw = 660 * w / h; if (vw < 900) { vw = 900; vh = Math.min(1500, 900 * h / w); vw = vh * w / h; } if (vw > 1500) { vw = 1500; vh = 1500 * h / w; }
    this.vw = vw; this.vh = vh; this.tall = h > w; const bw = Math.ceil(vw * 1.36 / 2) + 4, bh = Math.ceil(vh * 1.36 / 2) + 4;
    for (const [c, d] of [[this.S, 1], [this.Gl, 1], [this.B, 4]]) { c.width = Math.ceil(bw / d); c.height = Math.ceil(bh / d); } this.g = this.S.getContext("2d", { alpha: false }); this.e = this.Gl.getContext("2d", { alpha: false }); this.b = this.B.getContext("2d", { alpha: false });
    if (this.bh !== bh || this.bw !== bw) { this.bw = bw; this.bh = bh; this.zones = []; this.todo = ZONES.map((_, i) => { const o = { i }; this.zones[i] = o; o.steps = zoneSteps(i, bw, bh, o); return o; }); }
  }
  // 四個世界的圖分散到好幾格慢慢畫，遊戲中不會突然卡一下
  warm(n = 1) { while (n-- > 0 && this.todo.length) { const o = this.todo[0]; o.steps.shift()(); if (!o.steps.length) this.todo.shift(); } }
  zone(i) { const o = this.zones[i]; while (o.steps.length) o.steps.shift()(); this.todo = this.todo.filter(q => q !== o); return o; }
  X(x) { return Math.floor(x / 2) - this.ix; } Y(y) { return Math.floor(y / 2) - this.iy; }
  limb(g, x0, y0, x1, y1, w0, w1) { const ax = x0 / 2 - this.ix, ay = y0 / 2 - this.iy, dx = x1 / 2 - this.ix - ax, dy = y1 / 2 - this.iy - ay, n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / Math.max(1, Math.min(w0, w1) * .5))); for (let i = 0; i <= n; i++) { const k = i / n, w = Math.round(w0 + (w1 - w0) * k); g.fillRect(Math.round(ax + dx * k - w / 2), Math.round(ay + dy * k - w / 2), w, w); } }
  dot(g, x, y, r) { const cx = Math.round(x / 2 - this.ix), cy = Math.round(y / 2 - this.iy); for (let j = -Math.ceil(r); j <= r; j++) { const w = Math.round(Math.sqrt(Math.max(0, r * r - j * j))); if (w) g.fillRect(cx - w, cy + j, w * 2, 1); } }
  glow(x, y, r, col, a = 1) { this.e.globalAlpha = Math.min(1, a); this.e.drawImage(lightTex(col), this.X(x) - r / 2, this.Y(y) - r / 2, r, r); this.e.globalAlpha = 1; }
  figure(P, s, c, o = {}) { // 先描邊再填色，剪影才讀得出來
    const g = o.g || this.g, a = 4.2 * s, l = 4.8 * s, ex = o.flat ? 0 : 2;
    for (let pass = o.flat ? 1 : 0; pass < 2; pass++) { const k = pass ? 0 : ex, L = (i, j, w0, w1) => this.limb(g, P[i * 2], P[i * 2 + 1], P[j * 2], P[j * 2 + 1], w0 + k, w1 + k); g.fillStyle = pass ? c.fill : c.rim; L(0, 5, a * .9, a * .8); L(5, 6, a * .8, a * .8); L(1, 9, l, l * .85); L(9, 10, l * .85, l * .8); L(0, 1, (o.fat || 1) * 8 * s, (o.fat || 1) * 6 * s); L(1, 7, l, l * .85); L(7, 8, l * .85, l * .8); this.dot(g, P[4], P[5], 5.2 * s + k / 2); L(0, 3, a * .9, a * .8); L(3, 4, a * .8, a * .85); }
  }
  strand(g, r, w0, w1) { for (let i = 1; i < r.n; i++) { const k = i / r.n, w = w0 + (w1 - w0) * k; this.limb(g, r.p[i * 2 - 2], r.p[i * 2 - 1], r.p[i * 2], r.p[i * 2 + 1], w, w); } }
  ribbon(g, a, b, w0, w1) { for (let i = 0; i < a.n; i++) { const w = w0 + (w1 - w0) * i / a.n; this.limb(g, a.p[i * 2], a.p[i * 2 + 1], b.p[i * 2], b.p[i * 2 + 1], w, w); } }

  frame(dt, s, hero, fx, cam, o) {
    this.t = (this.t || 0) + dt; this.warm(1); const g = this.g, E = this.e, W = this.vw / cam.z / 2, H = this.vh / cam.z / 2, ox = (cam.x + fx.ox) / 2, oy = (cam.y + fx.oy) / 2; this.ix = Math.floor(ox); this.iy = Math.floor(oy); this.w = Math.min(this.bw, Math.ceil(W) + 2); this.h = Math.min(this.bh, Math.ceil(H) + 2);
    g.imageSmoothingEnabled = false; E.globalCompositeOperation = "source-over"; E.fillStyle = "#000"; E.fillRect(0, 0, this.w, this.h); E.globalCompositeOperation = "lighter";
    this.back(s, cam); this.girders(s); this.roofs(s); this.things(s, o); this.people(s, hero, dt); this.chain(s, hero, o); this.hero(s, hero); this.aim(s, o); this.particles(fx); this.tide(s); this.streak(s, dt); this.post(W, H, ox - this.ix, oy - this.iy, s, fx);
  }
  back(s, cam) {
    const g = this.g, m = s.x / M, i = Math.floor(m / ZLEN) % 4, k = clamp((m % ZLEN) / 45, 0, 1), first = m < ZLEN; if (k < 1 && !first) this.layers(this.zone((i + 3) % 4), 1, cam); this.layers(this.zone(i), first ? 1 : k, cam); g.globalAlpha = 1; this.fog = k < 1 && !first ? this.zones[k < .5 ? (i + 3) % 4 : i].z.fog : this.zones[i].z.fog;
  }
  layers(A, a, cam) {
    const g = this.g, z = A.z, w = this.w, h = this.h, mid = cam.y + this.vh / cam.z / 2; g.globalAlpha = a; g.drawImage(A.sky, 0, Math.min(0, h - A.sky.height));
    const mx = Math.round(w * .68 - (this.ix * .012) % 60), my = Math.round(h * (this.tall ? .3 : .34)); g.drawImage(A.moon, mx - 64, my - 64); if (a > .5) { this.e.globalAlpha = .16 * a; this.e.drawImage(lightTex(z.moon[0]), mx - 110, my - 110, 220, 220); this.e.globalAlpha = 1; }
    for (const [img, k, off, col] of [[A.far, .07, 0, z.far], [A.works, .19, 40, A.cw], [A.near, .4, 128, A.cn]]) { const y = Math.round(h * .86 + off - (mid - 520) / 2 * k) - img.height, x0 = -Math.floor(((this.ix * k) % LAYERW + LAYERW) % LAYERW); for (let x = x0; x < w; x += LAYERW) g.drawImage(img, x, y); g.fillStyle = col; if (y + img.height < h) g.fillRect(0, y + img.height, w, h - y - img.height); }
  }
  girders(s) { // 上空的鋼樑，用鏈子吊著
    const g = this.g, E = this.e, w = this.w; for (const b of s.level.beams) {
      const x = this.X(b.x), n = b.w / 64, y = this.Y(b.y - BEAM); if (x > w + 40 || x + n * 32 < -40 || y > this.h) continue; const A = this.zone(Math.max(0, Math.floor(b.x / M / ZLEN)) % 4), z = A.z;
      for (let i = 0; i <= n; i += Math.max(2, Math.round(n / 3))) { const cx = x + Math.min(n * 32 - 7, 4 + i * 32); g.drawImage(chainTex, cx, y - 640); } for (let i = 0; i < n; i++) { const bx = x + i * 32; if (bx > -32 && bx < w) g.drawImage(A.beam, bx, y); }
      g.fillStyle = z.wall[0]; g.fillRect(x - 1, y, 1, 20); g.fillRect(x + n * 32, y, 1, 20); g.fillStyle = z.wall[4]; g.fillRect(x, y, 2, 19); g.fillRect(x + n * 32 - 2, y, 2, 19); E.fillStyle = "#49ffe1"; E.globalAlpha = .3; E.fillRect(x, y + 18, n * 32, 2); E.globalAlpha = 1;
    }
  }
  aim(s, o) { // 瞄準線：滑鼠指哪裡，鎖鏈就射哪裡，盡頭的框就是會勾到的點
    const E = this.e, t = this.t, mark = (x, y, col, r) => { const X = this.X(x), Y = this.Y(y); E.fillStyle = col; for (const a of [-1, 1]) for (const b of [-1, 1]) { E.fillRect(X + a * r - (a > 0 ? 4 : 0), Y + b * r, 5, 1); E.fillRect(X + a * r, Y + b * r - (b > 0 ? 4 : 0), 1, 5); } E.fillRect(X - 1, Y - 1, 2, 2); };
    if (o.guide) { const r = 15 + Math.round(Math.sin(t * 9) * 3); mark(o.guide.x, o.guide.y, "#fff1c5", r); mark(o.guide.x, o.guide.y, "#49ffe1", r + 5); this.glow(o.guide.x, o.guide.y, 110, "#49ffe1", .6 + Math.sin(t * 9) * .2); this.dots(s.x, s.y - 20, o.guide.x, o.guide.y, "#49ffe1", .8); }
    const q = o.look; if (!q || s.dead || s.state === "swing" || s.state === "shoot" || s.state === "zip") return; const no = q.k === "none" || q.k === "roof" || q.k === "wall" && q.d >= T.wall, col = no ? "#8fa3c8" : q.k === "foe" || q.k === "barrel" ? "#ff8a5a" : "#49ffe1"; this.dots(s.x, s.y - 20, q.x, q.y, col, no ? .25 : .5); if (!no) mark(q.x, q.y, col, 9 + Math.round(Math.sin(t * 7)));
  }
  dots(x0, y0, x1, y1, col, a) { const E = this.e, d = Math.hypot(x1 - x0, y1 - y0), n = d / 22 | 0, f = this.t * 3 % 1; E.fillStyle = col; for (let i = 2; i < n; i++) { const k = (i + f) / n; if (k > 1) break; E.globalAlpha = a * (.4 + .6 * k); E.fillRect(this.X(x0 + (x1 - x0) * k), this.Y(y0 + (y1 - y0) * k), 2, 2); } E.globalAlpha = 1; }
  roofs(s) {
    const g = this.g, w = this.w, h = this.h;
    for (const r of s.level.roofs) {
      const x = this.X(r.x), n = r.w / 64, y = this.Y(r.top); if (x > w + 40 || x + n * 32 < -40) continue; const A = this.zone(Math.max(0, Math.floor(r.x / M / ZLEN)) % 4), z = A.z, R = rng(r.look + 1), kind = r.look % 3;
      for (let i = 0; i < 1 + n / 6; i++) { const d = A.decor[(R() * 5) | 0], dx = x + 12 + R() * Math.max(1, n * 32 - 90) | 0; if (dx > -70 && dx < w) g.drawImage(d, dx, y - 80); }
      for (let b = 0; b < n; b++) { const bx = x + b * 32; if (bx > w || bx < -32) continue; g.drawImage(A.tiles[kind][(r.look >> b) & 3], bx, y + 8); g.drawImage(A.cap, bx, y); }
      g.fillStyle = z.wall[4]; g.fillRect(x, y + 12, 1, TILEH); g.fillStyle = z.wall[0]; g.fillRect(x + n * 32 - 1, y + 12, 1, TILEH); g.fillStyle = z.wall[3]; g.fillRect(x - 3, y, 3, 6); g.fillRect(x + n * 32, y, 3, 6); g.fillStyle = z.edge; g.fillRect(x - 3, y, n * 32 + 6, 2);
      this.e.fillStyle = z.edge; this.e.globalAlpha = .28; this.e.fillRect(x - 3, y, n * 32 + 6, 1); this.e.globalAlpha = 1;
    }
    const y0 = this.Y(820), y1 = this.Y(1200), f = g.createLinearGradient(0, y0, 0, y1); f.addColorStop(0, this.fog + "00"); f.addColorStop(.6, this.fog + "90"); f.addColorStop(1, this.fog + "f0"); g.fillStyle = f; g.fillRect(0, y0, w, h - y0);
  }
  things(s, o) {
    const g = this.g, E = this.e, L = s.level, t = this.t, inX = x => x > -30 && x < this.w + 30;
    if (o.best > 30) { const x = this.X(o.best * M); if (inX(x)) { const r = L.under(o.best * M), y = this.Y(r ? r.top : 600); g.fillStyle = "#0a1020"; g.fillRect(x - 1, y - 70, 4, 70); g.fillStyle = "#fff1c5"; g.fillRect(x, y - 70, 2, 70); for (let i = 0; i < 26; i++) { g.fillStyle = i & 4 ? "#ff702e" : "#fff1c5"; g.fillRect(x + 2 + i, y - 69 + Math.round(Math.sin(i * .4 - t * 7) * 2), 1, 15); } this.glow(o.best * M, (r ? r.top : 600) - 120, 60, "#ff702e", .5); } } // 最遠紀錄的旗子
    for (const b of L.orbs) { const x = this.X(b.x), y = this.Y(b.y + Math.sin(t * 4 + b.x * .02) * 4); if (!inX(x)) continue; g.drawImage(orbTex, x - 4, y - 4); this.glow(b.x, b.y, 18, "#49ffe1", .5); }
    for (const b of L.barrels) { const x = this.X(b.x); if (inX(x)) { g.drawImage(barrelTex, x - 9, this.Y(b.top) - 25); this.glow(b.x, b.top - 26, 40, "#ff702e", .4 + Math.sin(t * 8) * .1); } }
  }
  people(s, hero, dt) {
    const g = this.g, E = this.e; for (const f of s.level.foes) if (!this.foes.has(f)) this.foes.set(f, new Foe(f));
    for (const [f, a] of this.foes) {
      if (a.x < s.x - 2200 || a.y > 1500) { this.foes.delete(f); continue; } const X = this.X(a.x); if (!a.rag && (X < -60 || X > this.w + 60)) continue; a.step(dt * (this.timeK ?? 1), Math.abs(a.x - s.x) < 420, this.t);
      const P = a.pts, k = a.s; this.figure(P, k, a.big ? { fill: "#26101c", rim: "#ff5a3c" } : a.rag ? { fill: "#200b18", rim: "#a8324a" } : { fill: "#200b18", rim: "#ef3154" }, { fat: a.big ? 1.75 : 1.05 });
      if (!a.rag) { const hx = P[12], hy = P[13], n = 34 * k; g.fillStyle = "#0c0a14"; this.limb(g, hx, hy, hx - 12, hy - n, 5, 4); g.fillStyle = "#c98a98"; this.limb(g, hx, hy, hx - 12, hy - n, 2, 2); E.fillStyle = "#ff5a6e"; E.fillRect(this.X(P[4] - 4 * k) - 2, this.Y(P[5]), 2, 2); E.fillRect(this.X(P[4] - 4 * k) + 1, this.Y(P[5]), 2, 2); }
      if (a.big) { const mx = (P[0] + P[2]) / 2, my = (P[1] + P[3]) / 2; g.fillStyle = "#ff5a3c"; for (const d of [-1, 1]) this.limb(g, P[4] + d * 8 * k, P[5] - 4 * k, P[4] + d * 15 * k, P[5] - 14 * k, 4, 1); g.fillStyle = "#ff702e"; this.dot(g, mx, my, 4); this.glow(mx, my, 50, "#ff702e", .6); }
    }
  }
  chain(s, hero, o) {
    if (!["swing", "shoot", "zip", "back"].includes(s.state)) return; const g = this.g, E = this.e, P = hero.pts, bk = s.state === "back" ? clamp(s.backT / .14, 0, 1) : 1, hx = lerp(P[12], s.hx, bk), hy = lerp(P[13], s.hy, bk); if (s.state === "back" && bk < .1) return;
    const ax = P[12], ay = P[13], dx = hx - ax, dy = hy - ay, d = Math.hypot(dx, dy) || 1, slack = s.state === "swing" ? clamp((s.len - Math.hypot(s.hx - s.x, s.hy - s.y)) * .5, 0, 60) : 0, wave = s.state === "shoot" ? 9 : 0, hot = o.window ? "#ffd36b" : "#49ffe1", n = Math.ceil(d / 9);
    for (let i = 0; i <= n; i++) { const k = i / n, sag = Math.sin(k * Math.PI), wv = Math.sin(k * 14 - this.t * 60) * wave * sag, x = this.X(ax + dx * k - dy / d * wv), y = this.Y(ay + dy * k + slack * sag + dx / d * wv), odd = i & 1; g.fillStyle = "#08101c"; g.fillRect(x - 3, y - 3, 6, 6); g.fillStyle = o.window ? odd ? "#ffe9a8" : "#d9962e" : odd ? "#8fc4d0" : "#3d6b82"; g.fillRect(x - 2, y - 2, 4, 4); if (odd) { g.fillStyle = "#08101c"; g.fillRect(x - 1, y - 1, 2, 2); } E.globalAlpha = (o.window ? .6 : .4) + (((i * 9 - this.t * 420) % 90 + 90) % 90 < 16 ? .45 : 0); E.fillStyle = hot; E.fillRect(x - 1, y - 1, 2, 2); } E.globalAlpha = 1;
    this.glow(hx, hy, 40, hot, .8); if (o.window) this.glow(s.x, s.y, 80, "#ffd36b", .16);
  }
  hero(s, p) {
    const g = this.g, E = this.e, P = p.pts, fast = clamp((s.speed - 700) / 800, 0, 1), q = p.path, n = q.length / 2, tint = s.combo > 1 ? "#ffd36b" : "#49ffe1";
    if (fast > 0) { E.fillStyle = tint; for (let i = 1; i < n - 2; i++) { const k = i / n; E.globalAlpha = .26 * k * k * fast; this.limb(E, q[i * 2 - 2], q[i * 2 - 1], q[i * 2], q[i * 2 + 1], 15 * k, 16 * k); } E.globalAlpha = 1; }
    for (const o of p.ghosts) { E.globalAlpha = Math.max(0, o.a) * .16; this.figure(o.p, 1, { fill: s.combo > 1 ? "#a8782a" : "#1f8f8a" }, { flat: true, g: E }); } E.globalAlpha = 1;
    g.fillStyle = "#5c1026"; for (const r of p.scarf) this.strand(g, r, 6, 3); g.fillStyle = "#ef3154"; for (const r of p.scarf) this.strand(g, r, 4, 1); // 紅圍巾：在一片藍紫色裡最好認
    g.fillStyle = "#2b8b8e"; for (const c of p.cape) this.strand(g, c, 8, 4); this.ribbon(g, p.cape[0], p.cape[2], 8, 5); g.fillStyle = "#10283a"; for (const c of p.cape) this.strand(g, c, 6, 2); this.ribbon(g, p.cape[0], p.cape[2], 6, 3);
    this.figure(P, 1, { fill: "#06070d", rim: s.shield ? "#fff1c5" : "#3fd9c6" }); const dx = P[4] - P[0], dy = P[5] - P[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l; // 頭頂方向：翻跟斗時帽尖和眼睛跟著轉
    g.fillStyle = "#3fd9c6"; this.limb(g, P[4] + uy * 5 + ux * 9, P[5] - ux * 5 + uy * 9, P[4] + uy * 17 + ux * 14, P[5] - ux * 17 + uy * 14, 5, 2); g.fillStyle = "#06070d"; this.limb(g, P[4] + uy * 4 + ux * 7, P[5] - ux * 4 + uy * 7, P[4] + uy * 14 + ux * 12, P[5] - ux * 14 + uy * 12, 4, 1);
    const ex = this.X(P[4] - uy * 4), ey = this.Y(P[5] + ux * 4 - 4); E.fillStyle = "#c9fff6"; E.fillRect(ex - 1, ey, 4, 2); const cx = lerp(P[0], P[2], .36), cy = lerp(P[1], P[3], .36); E.fillStyle = tint; this.dot(E, cx, cy, 2.2); this.glow(cx, cy, 28 + fast * 14, tint, .42 + fast * .12); if (s.shield) this.glow(s.x, s.y, 110, "#fff1c5", .3 + Math.sin(this.t * 6) * .06);
  }
  particles(fx) {
    const g = this.g, E = this.e; for (const p of fx.p) { const x = this.X(p.x), y = this.Y(p.y); if (x < -4 || y < -4 || x > this.w || y > this.h) continue; const k = p.l / p.L, n = Math.max(1, Math.round(p.s * (p.k === 2 ? 1.6 - k * .6 : k))), c = p.k ? g : E; c.globalAlpha = p.k === 2 ? k * .55 : Math.min(1, k * 1.6); c.fillStyle = p.c; if (p.k === 3) this.limb(E, p.x, p.y, p.x - p.vx * .022, p.y - p.vy * .022, n, 1); else c.fillRect(x - (n >> 1), y - (n >> 1), n, n); } g.globalAlpha = E.globalAlpha = 1;
    for (const r of fx.r) { const k = r.t / r.T, R = r.R * (1 - (1 - k) ** 3) / 2, n = Math.max(10, R * 1.6 | 0), X = r.x / 2 - this.ix, Y = r.y / 2 - this.iy; E.fillStyle = r.c; E.globalAlpha = 1 - k; for (let i = 0; i < n; i++) { const a = i / n * 6.283; E.fillRect(Math.round(X + Math.cos(a) * R), Math.round(Y + Math.sin(a) * R), 2, 2); } } E.globalAlpha = 1;
  }
  tide(s) { // 後面追上來的黑潮
    const X = this.X(s.tide); if (X < -30) return; const g = this.g, E = this.e, t = this.t; for (let y = 0; y < this.h; y += 2) { const w = X + Math.sin(y * .05 + t * 4) * 8 + Math.sin(y * .16 - t * 9) * 5 | 0; if (w <= 0) continue; g.fillStyle = "#07040d"; g.fillRect(0, y, w, 2); g.fillStyle = "#2a0d2c"; g.fillRect(w - 5, y, 4, 2); E.fillStyle = "#ef3154"; E.globalAlpha = .5 + Math.sin(y * .3 + t * 12) * .3; E.fillRect(w - 1, y, 2, 2); } E.globalAlpha = 1; const r = rng(9); for (let i = 0; i < 9; i++) { const y = r() * this.h | 0, x = X - 16 - r() * 60 | 0; if (Math.sin(t * 2 + i * 2.1) > -.5) { E.fillStyle = "#ff5a6e"; E.fillRect(x, y, 3, 2); E.fillRect(x + 6, y, 3, 2); } }
  }
  streak(s, dt) { const k = clamp((s.speed - 850) / 700, 0, 1) * (s.dead ? 0 : 1); if (!k) return; const E = this.e; E.fillStyle = "#cfe8ff"; for (const q of this.streaks) { q.x -= dt * (1.6 + q.v) * (this.timeK ?? 1); if (q.x < -.3) { q.x = 1 + Math.random() * .3; q.y = Math.random(); } E.globalAlpha = .2 * k; E.fillRect(q.x * this.w | 0, q.y * this.h | 0, 24 + q.l * 70 * k | 0, 1); } E.globalAlpha = 1; }
  post(W, H, fx0, fy0, s, fx) {
    const b = this.b, bw = this.w / 4, bh = this.h / 4; b.imageSmoothingEnabled = true; b.drawImage(this.Gl, 0, 0, this.w, this.h, 0, 0, bw, bh); const gl = this.gl, cv = this.cv;
    if (!gl) { const c = this.c2; c.imageSmoothingEnabled = false; c.globalCompositeOperation = "source-over"; c.drawImage(this.S, fx0, fy0, W, H, 0, 0, cv.width, cv.height); c.globalCompositeOperation = "lighter"; c.drawImage(this.Gl, fx0, fy0, W, H, 0, 0, cv.width, cv.height); return; }
    if (this.lost) return; [this.S, this.Gl, this.B].forEach((c, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, c); });
    const u = this.u, w = new Float32Array(12); fx.w.slice(-3).forEach((q, i) => { const k = q.t / q.T; w.set([q.x / 2 - this.ix, q.y / 2 - this.iy, q.R * k / 2, q.p * (1 - k)], i * 4); }); gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(u.uBuf, this.bw, this.bh); gl.uniform2f(u.uView, W, H); gl.uniform2f(u.uOff, fx0, fy0); gl.uniform4fv(u.uW, w); gl.uniform1f(u.uScale, Math.max(1, cv.width / W)); gl.uniform1f(u.uBloom, 1.1); gl.uniform1f(u.uCA, clamp((s.speed - 1000) / 600, 0, 1) * 2.4 + fx.ca * 5); gl.uniform1f(u.uWhite, fx.white); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
