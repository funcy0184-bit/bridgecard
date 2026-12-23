// 牌桌介面引擎：大廳與地下賭場共用（漩渦背景、差異更新、數字滾動、卡牌傾斜、籌碼飛行）
// 沒有 DOM 的環境（測試）載入也不會出錯；系統開了「減少動態」就直接給結果、不演動畫。
(function (root) {
  const hasDom = typeof document !== 'undefined';
  const reduced = () => !!(root.matchMedia && root.matchMedia('(prefers-reduced-motion:reduce)').matches);
  const SPRING = 'cubic-bezier(.2,1.6,.4,1)';

  // ───── 差異更新：同一個元素留著，只改變了的屬性與文字，轉場動畫才接得起來 ─────
  function syncAttrs(a, b) {
    for (const { name, value } of [...b.attributes]) {
      if (name === 'style') {                       // 傾斜會改行內樣式，要跟「原本 HTML 寫的」比
        const cur = a._st !== undefined ? a._st : a.getAttribute('style');
        if (cur !== value) { a.setAttribute('style', value); a._st = undefined; }
      } else if (a.getAttribute(name) !== value) a.setAttribute(name, value);
    }
    for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'style') a.removeAttribute(name);
  }
  function syncKids(a, b) {
    if (a.nodeType === 1 && a.hasAttribute('data-count')) return;   // 數字交給 count() 慢慢滾
    const A = [...a.childNodes], B = [...b.childNodes];
    for (let i = 0; i < B.length; i++) {
      const x = A[i], y = B[i];
      if (!x) a.appendChild(y);
      else if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName
        || (x.nodeType === 1 && x.getAttribute('data-key') !== y.getAttribute('data-key'))) a.replaceChild(y, x);
      else if (x.nodeType === 1) { syncAttrs(x, y); syncKids(x, y); }
      else if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue;
    }
    for (let i = B.length; i < A.length; i++) A[i].remove();
  }
  function morph(el, html) {
    if (!hasDom || !el.childNodes || !el.firstElementChild) { el.innerHTML = html; }
    else {
      const t = document.createElement(el.tagName);
      t.innerHTML = html;
      syncKids(el, t);
    }
    if (el.querySelectorAll) count(el);
  }

  // ───── 數字滾動：<b data-count="1200" data-count-key="bank"> ─────
  const lastByKey = {};
  const fmt = (v, dec) => (dec ? v.toFixed(dec) : String(Math.round(v)));
  function count(scope) {
    for (const el of scope.querySelectorAll('[data-count]')) {
      const to = Number(el.getAttribute('data-count')) || 0, key = el.getAttribute('data-count-key');
      const dec = Number(el.getAttribute('data-dec')) || 0, sign = el.hasAttribute('data-sign') && to > 0 ? '+' : '';
      if (el._to === to) continue;
      const from = el._now !== undefined ? el._now : key && lastByKey[key] !== undefined ? lastByKey[key] : Number(el.getAttribute('data-from') ?? to);
      const wait = Number(el.getAttribute('data-wait')) || 0;
      el._to = to; if (key) lastByKey[key] = to;
      const put = v => { el._now = v; el.textContent = (v === to ? sign : v > 0 ? sign : '') + fmt(v, dec); };
      if (from === to || reduced()) { put(to); continue; }
      put(from);
      const dur = Math.min(700, 220 + Math.abs(to - from) * 0.6), t0 = performance.now() + wait;
      const step = now => {
        if (el._to !== to || !el.isConnected) return;
        const k = Math.min(1, Math.max(0, (now - t0) / dur));
        put(k === 1 ? to : from + (to - from) * (1 - Math.pow(1 - k, 3)));
        if (k < 1) requestAnimationFrame(step); else pop(el, 1.16);
      };
      requestAnimationFrame(step);
    }
  }

  // ───── 小動作 ─────
  function pop(el, s = 1.12) {
    if (!el || !el.animate || reduced()) return;
    el.animate([{ scale: s, rotate: '-1.5deg' }, { scale: 1, rotate: '0deg' }], { duration: 260, easing: SPRING });
  }
  function shake(el) {
    if (!el || !el.animate || reduced()) return;
    el.animate([0, -7, 6, -4, 2, 0].map(x => ({ translate: `${x}px 0` })), { duration: 240 });
  }
  // 從 a 飛一個複製品到 b（下注的籌碼）
  function fly(a, b, layer) {
    if (!a || !b || !a.animate || reduced()) return;
    const p = a.getBoundingClientRect(), q = b.getBoundingClientRect(), c = a.cloneNode(true);
    c.removeAttribute('data-add'); c.setAttribute('aria-hidden', 'true'); c.tabIndex = -1;
    Object.assign(c.style, { position: 'fixed', left: p.left + 'px', top: p.top + 'px', width: p.width + 'px', height: p.height + 'px', margin: 0, zIndex: 9999, pointerEvents: 'none' });
    (layer || document.body).appendChild(c);
    const dx = q.left + q.width / 2 - p.left - p.width / 2, dy = q.top + q.height / 2 - p.top - p.height / 2;
    c.animate([
      { transform: 'none', opacity: 1 },
      { transform: `translate(${dx * 0.55}px,${dy * 0.55 - 46}px) scale(1.1) rotate(160deg)`, opacity: 1, offset: 0.55 },
      { transform: `translate(${dx}px,${dy}px) scale(.55) rotate(300deg)`, opacity: 0.9 },
    ], { duration: 300, easing: 'cubic-bezier(.4,.1,.6,1)' }).onfinish = () => c.remove();
    setTimeout(() => c.remove(), 600);
  }
  // 卡牌傾斜：滑鼠在哪邊，那一角就壓下去
  function tilt(scope) {
    if (!scope || !scope.addEventListener || scope._tilt) return;
    scope._tilt = true;
    let cur = null;
    const off = () => { if (cur) { cur.style.setProperty('--rx', '0deg'); cur.style.setProperty('--ry', '0deg'); cur = null; } };
    scope.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch' || reduced()) return;
      const el = e.target.closest && e.target.closest('[data-tilt]');
      if (el !== cur) off();
      if (!el) return;
      if (el._st === undefined) el._st = el.getAttribute('style');
      cur = el;
      const r = el.getBoundingClientRect(), max = Number(el.getAttribute('data-tilt')) || 8;
      el.style.setProperty('--ry', (((e.clientX - r.left) / r.width - 0.5) * 2 * max).toFixed(2) + 'deg');
      el.style.setProperty('--rx', (((e.clientY - r.top) / r.height - 0.5) * -2 * max).toFixed(2) + 'deg');
    });
    scope.addEventListener('pointerleave', off);
  }

  // ───── 漩渦背景：低解析度 WebGL 放大成像素，看不到時不畫 ─────
  const PALETTES = {
    lobby: [[0.62, 0.17, 0.17], [0.09, 0.28, 0.47], [0.07, 0.10, 0.14]],   // 紅方對藍方
    table: [[0.13, 0.43, 0.34], [0.09, 0.30, 0.27], [0.06, 0.17, 0.17]],   // 賭桌綠絨
    draft: [[0.40, 0.20, 0.55], [0.17, 0.20, 0.45], [0.09, 0.08, 0.19]],
    win: [[0.82, 0.50, 0.12], [0.55, 0.24, 0.10], [0.22, 0.10, 0.08]],
    lose: [[0.48, 0.10, 0.14], [0.24, 0.07, 0.13], [0.09, 0.04, 0.08]],
  };
  const FRAG = `precision mediump float;uniform vec2 r;uniform float t;uniform vec3 a,b,c;
void main(){vec2 p=(gl_FragCoord.xy-.5*r)/r.y;float d=length(p);
float g=atan(p.y,p.x)+2.6*exp(-1.7*d)*1.6-t*.05;p=vec2(cos(g),sin(g))*d*4.2;
for(int i=0;i<4;i++){float f=float(i);p+=vec2(.55*sin(p.y*1.35+t*.21+f*1.7),.5*cos(p.x*1.2-t*.17+f*2.3));}
float v=.5+.25*sin(p.x*1.1+t*.12)+.25*sin(p.y*1.2+p.x*.5);
v=floor(v*9.)/9.;vec3 k=mix(c,b,smoothstep(.12,.5,v));k=mix(k,a,smoothstep(.52,.86,v));
gl_FragColor=vec4(k*(1.-.34*d*d),1.);}`;
  function background(host, name = 'table') {
    if (!hasDom || !host || host._bg) return host && host._bg;
    const cv = document.createElement('canvas');
    cv.className = 'jz-bg'; cv.setAttribute('aria-hidden', 'true');
    host.prepend(cv);
    const now = PALETTES[name].map(c => c.slice());
    const api = host._bg = { canvas: cv, name, set(n) { if (PALETTES[n]) { api.name = n; cv.dataset.tone = n; } } };
    cv.dataset.tone = name;
    let gl = null, u = null;
    try { gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' }); } catch { /* 沒有 WebGL 就用 CSS 底色 */ }
    if (!gl) return api;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 q;void main(){gl_Position=vec4(q,0.,1.);}'));
    gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return api;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.bindAttribLocation(pr, 0, 'q'); gl.vertexAttribPointer(gl.getAttribLocation(pr, 'q'), 2, gl.FLOAT, false, 0, 0);
    u = Object.fromEntries(['r', 't', 'a', 'b', 'c'].map(k => [k, gl.getUniformLocation(pr, k)]));
    let last = 0;
    const draw = ts => {
      requestAnimationFrame(draw);
      if (ts - last < 40 || !cv.offsetWidth || document.hidden) return;   // 每秒約 25 格就夠順
      const first = !last; last = ts;
      const w = Math.max(80, Math.round(cv.offsetWidth / 5)), h = Math.max(60, Math.round(cv.offsetHeight / 5));
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); }
      else if (reduced() && !first && api.drawn === api.name) return;
      const to = PALETTES[api.name], k = reduced() ? 1 : 0.09;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) now[i][j] += (to[i][j] - now[i][j]) * k;
      gl.uniform2f(u.r, w, h); gl.uniform1f(u.t, reduced() ? 8 : ts / 1000);
      gl.uniform3fv(u.a, now[0]); gl.uniform3fv(u.b, now[1]); gl.uniform3fv(u.c, now[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      api.drawn = api.name;
    };
    requestAnimationFrame(draw);
    return api;
  }

  // ───── 像素圖示（9×9，# 是實心）─────
  const BITS = {
    bolt: '....###../...###.../..###..../.#######./....###../...###.../..###..../.##....../#........',
    heart: '.##...##./####.####/#########/#########/#########/.#######./..#####../...###.../....#....',
    shield: '#########/#########/###...###/###...###/#########/.#######./.#######./..#####../....#....',
    skull: '..#####../.#######./##..#..##/##..#..##/#########/.###.###./..#####../..#.#.#../.........',
    hammer: '.#######./#########/#########/.###.###./....#..../....#..../....#..../....#..../....#....',
    boot: '..####.../..####.../..####.../..####.../..#####../..#######/.########/.########/#########',
    fist: '.#.##.##./#########/#########/#########/#########/.########/..######./..######./..######.',
  };
  function icon(name) {
    const rows = (BITS[name] || BITS.fist).split('/');
    let d = '';
    rows.forEach((r, y) => { for (let x = 0; x < 9; x++) if (r[x] === '#') d += `M${x} ${y}h1v1h-1z`; });
    return `<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  }

  const API = { morph, count, pop, shake, fly, tilt, background, icon, reduced, PALETTES: Object.keys(PALETTES) };
  root.OverdriveJuice = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
