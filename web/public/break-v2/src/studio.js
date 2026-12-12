(() => {
  'use strict';
  const $ = (id) => document.getElementById(id),
    api = window.OverdriveMotionVFX,
    M = api.MOTION_VFX_CONFIG,
    S = window.BattleStudio;
  const canvas = document.querySelector('canvas'),
    c = canvas.getContext('2d');
  const names = ['百鬼之主', '崩壞者', '地葬之王', '鏡界', '鎖魂', '推進', '裂隙', '凝滯', '極性', '泰坦'];
  const variants = [
    '鬼爪 召喚',
    '直拳 上勾拳',
    '投岩 重踏',
    '折射 碎鏡',
    '迴旋 重砸',
    '噴射 瓦斯',
    '開門 坍縮',
    '彈指 凝滯',
    '斥力 吸引',
    '重砸 踏地',
  ];
  const scenes = ['技能', '待機', '衝刺', '輕擊', '重擊', '滿蓄', '爆炸', '拼拳', '貫穿', '崩塌', '終結'];
  const keys = Object.keys(M.styles);
  const groups = {
    粒子: ['density', 'pixelSize', 'speed', 'gravity', 'life', 'spread', 'core'],
    色彩: ['primary', 'dark', 'light', 'ember'],
    骨架: ['blend', 'shoulder', 'lean', 'elbow', 'perspective'],
    節奏: ['compress', 'extend', 'overshoot', 'rebound', 'smearWidth'],
    場景: ['city', 'finish'],
  };
  const colors = { primary: '主焰', dark: '暗部', light: '高光', ember: '餘燼' };
  const g = {
    time: 0,
    hitstopT: 0,
    cam: { t: 0 },
    fighters: [],
    world: { groundY: 0, buildings: [], cell: 15 },
    tune: { combat: { hp: 100 } },
  };
  const stage = new CombatStage(g),
    fx = new ImpactVfx(g);
  g.stage = stage;
  const rig = Object.assign(Object.create(Fighter.prototype), {
    x: 0,
    y: 0,
    idx: 0,
    J: {},
    facing: 1,
    rot: 0,
    pose: POSES.idle,
    tails: [],
    state: 'idle',
    hp: 100,
    flash: 0,
    limbs: null,
  });
  const artist = Object.assign(Object.create(Renderer.prototype), { g, _poseVisualCache: [] });
  const p = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    grounded: true,
    facing: 1,
    comboStep: 1,
    hitstopTimer: 0,
    limbs: null,
  };
  const view = { x0: -200, y0: -200, x1: 300, y1: 50, scale: 3, cx: 50, cy: -75 };
  const draft = { ...S.settings },
    original = { ...draft };
  let scene = 0,
    frame = 0,
    playing = true,
    compare = false,
    tab = '粒子',
    last = 0,
    acc = 0,
    fps = 60,
    ms = 0,
    previous = -1;
  function buttons(container, items, value, onSelect) {
    $(container).replaceChildren();
    items.forEach((label, i) => {
      const b = document.createElement('button');
      b.textContent = label;
      b.setAttribute('aria-pressed', i === value);
      b.onclick = () => {
        for (const a of $(container).children) a.setAttribute('aria-pressed', a === b);
        onSelect(i);
      };
      $(container).append(b);
    });
  }
  function refresh() {
    S.apply(compare ? original : draft, fx);
    previous = -1;
    $('compare').setAttribute('aria-pressed', compare);
    $('compare').textContent = compare ? '顯示調整後' : '比較原設定';
  }
  function controls() {
    $('controls').replaceChildren();
    for (const key of groups[tab]) {
      const spec = S.ranges[key],
        label = document.createElement('label'),
        out = document.createElement('output'),
        input = document.createElement('input');
      label.append(spec ? spec[4] : colors[key], out, input);
      input.type = spec ? 'range' : 'color';
      input.id = 'ctl-' + key;
      if (spec) [input.min, input.max, input.step] = spec;
      input.value = draft[key];
      out.textContent = draft[key];
      input.oninput = () => {
        draft[key] = spec ? +input.value : input.value;
        out.textContent = draft[key];
        compare = false;
        refresh();
      };
      $('controls').append(label);
    }
  }
  function chooseScene(i) {
    scene = i;
    frame = i === 9 ? 20 : i === 3 ? 23 : 32;
    previous = -1;
    $('shot').textContent = scenes[i];
    [...$('shots').children].forEach((b, j) => b.setAttribute('aria-pressed', i === j));
  }
  buttons('shots', scenes, 0, chooseScene);
  buttons('tabs', Object.keys(groups), 0, (i) => {
    tab = Object.keys(groups)[i];
    controls();
    chooseScene([6, 6, 1, 0, 9][i]);
  });
  function role() {
    const i = $('role').selectedIndex;
    $('variant').replaceChildren();
    M.variants[keys[i]]
      .split(' / ')
      .forEach((key, j) => $('variant').add(new Option(variants[i].split(' ')[j], key)));
    $('tag').textContent = keys[i];
    previous = -1;
  }
  keys.forEach((id, i) => $('role').add(new Option(names[i], id)));
  $('role').value = 'OVERCHARGE';
  $('role').onchange = role;
  $('variant').onchange = () => chooseScene(0);
  $('flow').onchange = refresh;
  $('compare').onclick = () => {
    compare = !compare;
    refresh();
  };
  function pause(value) {
    playing = !value;
    $('play').textContent = playing ? '暫停' : '播放';
  }
  $('play').onclick = () => pause(playing);
  function seek(n) {
    pause(true);
    frame = (n + 120) % 120;
  }
  $('time').oninput = (e) => seek(+e.target.value);
  $('prev').onclick = () => seek(frame - 1);
  $('next').onclick = () => seek(frame + 1);
  $('reset').onclick = () => {
    Object.assign(draft, S.defaults);
    compare = false;
    controls();
    refresh();
  };
  $('save').onclick = () => {
    try {
      localStorage.setItem(S.storageKey, JSON.stringify(draft));
      compare = false;
      refresh();
      $('msg').textContent = '已套用到此瀏覽器的遊戲。比較鍵可查看開啟編輯器時的設定。';
    } catch {
      $('msg').textContent = '瀏覽器限制儲存，請匯出 JSON。';
    }
  };
  $('export').onclick = () => {
    const a = document.createElement('a');
    a.download = 'break-v2-studio.json';
    a.href = URL.createObjectURL(new Blob([JSON.stringify(draft, null, 2)], { type: 'application/json' }));
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  };
  $('import').onclick = () => $('file').click();
  $('file').onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      if (file.size > 32768) throw Error();
      const data = JSON.parse(await file.text());
      for (const [k, val] of Object.entries(S.defaults))
        if (typeof val === 'number' ? !Number.isFinite(data[k]) : !/^#[a-f0-9]{6}$/i.test(data[k]))
          throw Error();
      S.apply(data, fx);
      Object.assign(draft, S.settings);
      compare = false;
      refresh();
      controls();
      $('msg').textContent = '已匯入。按套用可更新遊戲。';
    } catch {
      $('msg').textContent = '檔案格式不符，請使用編輯器匯出的 JSON。';
    }
    e.target.value = '';
  };
  const sky = document.createElement('canvas');
  sky.width = 1440;
  sky.height = 780;
  const b = sky.getContext('2d');
  for (let y = 0; y < 600; y += 12) {
    b.fillStyle = 'hsl(' + (244 + y * 0.19) + ' 39% ' + (14 + y * 0.047) + '%)';
    b.fillRect(0, y, 1440, 12);
  }
  for (let y = -92; y < 92; y += 4) {
    const x = Math.floor(Math.sqrt(92 ** 2 - y * y) / 4) * 4;
    b.fillStyle = y < 0 ? '#ffcf8c' : '#ff9361';
    if (y < 27 || y % 12) b.fillRect(1100 - x, 247 + y, 2 * x, 4);
  }
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 35; i++) {
      const x = i * 48 - k * 13,
        y = Math.floor(310 + k * 75 + 95 * Math.sin(i * 7 + k * 14));
      b.fillStyle = ['#563049', '#321f39', '#191929'][k];
      b.fillRect(x, y, 51, 600 - y);
      b.fillRect(x + 9, y - 13, 15, 15);
      b.fillRect(x + 11, y - 50, 3, 48);
      for (let j = 0; j < 9; j++) {
        b.fillStyle = (j + i) % 4 ? '#754254' : '#f39363';
        b.fillRect(x + 8 + ((i * j) % 3) * 10, y + 12 + j * 19, 6, 6);
      }
    }
  b.fillStyle = '#11131e';
  b.fillRect(0, 600, 1440, 180);
  b.fillStyle = '#fa9d6e';
  b.fillRect(0, 596, 1440, 4);
  for (let i = 0; i < 12; i++) b.fillRect(i * 137, 693, 72, 3);
  function event() {
    switch (scene) {
      case 3:
      case 4:
      case 5:
      case 10: {
        const grade = scene === 3 ? 1 : scene === 4 ? 2 : 4;
        fx.onHit(42, -53, 1, -0.18, grade, rig.ch.color, $('role').value);
        if (grade > 1) stage.emit('hit', 42, -53, grade / 4, rig.ch.color);
        if (scene === 10) stage.finish = { x: 42, y: -53, col: rig.ch.color, at: stage.time };
        break;
      }
      case 6:
        fx.onExplosion(80, -65, 103, 'gas', S.settings.primary);
        break;
      case 7:
        fx.onElement('bolt', 50, -53);
        stage.emit('clash', 50, -53, 1, rig.ch.color);
        break;
      case 8:
        fx.onWallCrash(60, -54, 1, 0, 2050, 9, { exitX: 121, exitY: -54 });
        break;
      case 9: {
        const box = { x0: 36, x1: 154, y0: -173, y1: 0 };
        stage.collapse(box);
        fx.onBuildingCollapse(box);
        break;
      }
    }
  }
  const scratch = document.createElement('canvas').getContext('2d');
  scratch.canvas.width = scratch.canvas.height = 1;
  function state(i) {
    return {
      archetype: $('role').value,
      orbitCount: 3,
      accentIntensity: 1,
      skillVariant: $('variant').value,
      isOverdriveFlow: $('flow').checked,
      chargeRatio: scene === 0 || scene === 5 || scene === 10 ? 1 : 0,
      skillPhase:
        scene === 1 || scene >= 3
          ? 'idle'
          : scene === 2
            ? 'dash'
            : i < 22
              ? 'startup'
              : i < 65
                ? $('flow').checked
                  ? 'overdrive_burst'
                  : 'active'
                : 'recovery',
      skillProgress: i < 22 ? i / 22 : i < 65 ? (i - 22) / 43 : (i - 65) / 55,
    };
  }
  function draw() {
    const start = performance.now(),
      style = M.styles[$('role').value];
    rig.ch = { color: style[0], color2: style[1] };
    p.vx = scene === 2 ? 550 : 0;
    if (frame < previous || previous < 0) {
      stage.reset();
      fx.reset();
      api.reset(p);
      previous = -1;
    }
    for (let i = previous + 1; i <= frame; i++) {
      if (i === 22) event();
      stage.begin(1 / 60);
      fx.update(1 / 60);
      p.x = scene === 2 ? i * 9 : 0;
      if (i < frame) api.renderArchetypeVFX(scratch, p, state(i), 1 / 60);
    }
    c.drawImage(sky, 0, 0);
    c.save();
    c.translate(490, 598);
    c.scale(3, 3);
    if ((scene === 9 && frame < 22) || scene === 8) {
      c.fillStyle = '#3b3044';
      if (scene === 8 && frame >= 22) {
        c.fillRect(60, -173, 61, 102);
        c.fillRect(60, -39, 61, 39);
      } else c.fillRect(60, -173, 61, 173);
      c.fillStyle = '#1e1c30';
      for (let j = 0; j < 8; j++)
        if (scene !== 8 || frame < 22 || j < 2 || j > 3) c.fillRect(66, -j * 21 - 18, 49, 13);
    }
    if (scene === 9 || scene === 8) {
      c.save();
      c.globalAlpha = Math.min(1, S.settings.city * 0.6);
      c.fillStyle = '#ffb673';
      const u = Math.max(0, 1 - Math.abs(frame - 27) / 16);
      for (let i = 0; i < 8; i++) c.fillRect(60, -i * 21 - 18, 61 * u, 2);
      c.restore();
    }
    stage.world(c, view);
    fx.drawWorld(c, view);
    c.translate(-p.x, 0);
    rig.x = p.x;
    rig.solve();
    g.time = frame / 60;
    api.renderArchetypeVFX(c, p, state(frame), previous === frame ? 0 : 1 / 60, (_, pose) => {
      const jab = scene === 3 && frame >= 18 && frame <= 34;
      rig.state = jab ? 'attack' : 'idle';
      rig.archetype = $('role').value;
      rig.move = jab ? { d: { id: 'jab1' }, t: (frame - 18) / 60 } : null;
      artist._poseVisualCache.length = 0;
      const vis = artist.computeJComboVisualPose(rig, 1 / 60);
      if (!jab) S.tune(vis, pose, S.settings.blend, 1);
      artist.drawSkeleton(c, rig, null, vis);
    });
    c.restore();
    stage.screen(c, 1440, 780, { cx: 230 / 3, cy: -208 / 3, scale: 3 });
    previous = frame;
    $('frame').textContent = String(frame).padStart(3, '0') + ' / 119';
    $('time').value = frame;
    ms += (performance.now() - start - ms) * 0.12;
  }
  function tick(now) {
    const delta = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (delta > 0) fps += (1 / delta - fps) * 0.08;
    if (playing) {
      acc += delta * 60 * +$('rate').value;
      frame = (frame + Math.floor(acc)) % 120;
      acc %= 1;
    }
    if (frame !== previous) draw();
    $('stats').textContent = Math.round(fps) + ' FPS · ' + ms.toFixed(1) + ' ms · ' + fx.count + ' 粒';
    requestAnimationFrame(tick);
  }
  role();
  controls();
  chooseScene(0);
  requestAnimationFrame(tick);
})();
