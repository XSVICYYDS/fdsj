
"use strict";
/* =========================================================================
 * 坦克大战 —— 单文件实现
 * 模块顺序：CONFIG → SAVE → SFX → INPUT → WORLD → ENTITIES → AI → GAME → RENDER → UI → BOOT
 * ========================================================================= */

/* ============================ 1. CONFIG ============================ */
/**
 * 全局配置常量：所有玩法数值集中于此，避免魔法数字散落。
 */
const CONFIG = {
  VIEW_W: 960,
  VIEW_H: 640,
  TILE: 32,
  COLS: 30,
  ROWS: 20,
  BULLET_LIFE: 2.2,

  /** 地形类型枚举 */
  T: { EMPTY: 0, ROCK: 1, STEEL: 2, WATER: 3, WALL: 4 },
  /** 可破坏地形的耐久 */
  TILE_HP: { 1: 30, 2: 90 },

  TANK: {
    radius: 13,
    speed: 120,
    hullTurn: 240,      // 车体转向速度 度/秒
    turretTurn: 200,    // 键盘炮台转向速度 度/秒
    mouseTurn: 480,     // 鼠标瞄准追随速度 度/秒
    reload: 0.75,
    maxHp: 100,
    maxAmmo: 50
  },

  /** 弹种配置 */
  SHELLS: {
    standard: {
      name: '标准弹', dmg: 20, speed: 420, radius: 3.5, reload: 0.75,
      terrainMult: 1, steelMult: 1, color: '#ffd166',
      desc: '均衡弹种，两发击碎石头'
    },
    ap: {
      name: '穿甲弹', dmg: 34, speed: 560, radius: 2.6, reload: 0.65,
      terrainMult: 1, steelMult: 2, color: '#7fd4ff',
      desc: '高速高伤，对强石头伤害翻倍'
    },
    he: {
      name: '爆破弹', dmg: 14, speed: 330, radius: 5, reload: 1.10,
      terrainMult: 1, steelMult: 1,
      splash: { radius: 42, dmg: 14, terrainMult: 0.6 },
      color: '#ff8a5b',
      desc: '命中后范围爆炸，适合拆墙与群伤'
    }
  },
  SHELL_ORDER: ['standard', 'ap', 'he'],
  SHELL_PRICES: { standard: 0, ap: 300, he: 500 },

  /** 升级项：价格数组下标即当前等级 */
  UPGRADES: {
    armor:  { name: '装甲强化', desc: '最大血量 +25',  prices: [200, 450, 900], max: 3 },
    ammo:   { name: '弹药扩容', desc: '弹药上限 +10', prices: [150, 350, 700], max: 3 },
    engine: { name: '引擎强化', desc: '移动速度 +10%', prices: [250, 550, 900], max: 3 },
    reload: { name: '装填强化', desc: '装填时间 -12%', prices: [250, 550, 900], max: 3 }
  },
  UPGRADE_ORDER: ['armor', 'ammo', 'engine', 'reload'],

  /** 经济数值 */
  ECON: {
    hit: 4,
    kill: 60,
    steelRock: 3,
    win: 150,
    lose: 30,
    practiceTarget: 25,
    practiceRock: 1
  },

  /** 补给 */
  CRATE: { interval: 12, max: 3, ammo: 15, repair: 30, shield: 30, pickupRange: 20 },

  /** AI 参数 */
  AI: {
    reaction: 0.35,
    aimError: 5,
    fireAngle: 4,
    pathInterval: 0.6,
    preferredDist: 240,
    dodgeRange: 90
  }
};

/* ============================ 2. SAVE ============================ */
/**
 * 存档模块：localStorage 持久化，含损坏修复与默认值合并。
 */
const Save = (function () {
  const KEY = 'tankBattleSave_v1';

  /** 生成默认存档结构 */
  function defaults() {
    return {
      v: 1,
      coins: 0,
      upgrades: { armor: 0, ammo: 0, engine: 0, reload: 0 },
      shells: { standard: true, ap: false, he: false },
      loadout: { p1: 'standard', p2: 'standard' },
      settings: { muted: false, volume: 0.7 },
      stats: { battles: 0, wins: 0, kills: 0, shots: 0, hits: 0 }
    };
  }

  /** 递归合并默认值，容忍旧/损坏存档 */
  function merge(target, def) {
    for (const k in def) {
      if (!(k in target) || target[k] === null || typeof target[k] !== typeof def[k]) {
        target[k] = def[k];
      } else if (typeof def[k] === 'object' && def[k] !== null && !Array.isArray(def[k])) {
        merge(target[k], def[k]);
      }
    }
    return target;
  }

  /** 读取存档（失败则用默认值） */
  function load() {
    const def = defaults();
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return def;
      const parsed = JSON.parse(raw);
      const merged = merge(parsed, def);
      // 数值范围兜底
      merged.coins = Math.max(0, Math.floor(Number(merged.coins) || 0));
      for (const k of CONFIG.UPGRADE_ORDER) {
        merged.upgrades[k] = Math.min(CONFIG.UPGRADES[k].max, Math.max(0, Math.floor(Number(merged.upgrades[k]) || 0)));
      }
      if (!CONFIG.SHELLS[merged.loadout.p1]) merged.loadout.p1 = 'standard';
      if (!CONFIG.SHELLS[merged.loadout.p2]) merged.loadout.p2 = 'standard';
      return merged;
    } catch (e) {
      return def;
    }
  }

  const data = load();

  /** 写入存档（隐私模式下可能失败，静默处理） */
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* 忽略 */ }
  }

  /**
   * 根据升级与弹种计算坦克属性
   * @param {string} shellId 弹种 id
   * @returns {{maxHp:number,maxAmmo:number,speedMul:number,reloadMul:number,shell:string}}
   */
  function tankStats(shellId) {
    const u = data.upgrades;
    const shell = CONFIG.SHELLS[shellId] ? shellId : 'standard';
    return {
      maxHp: CONFIG.TANK.maxHp + 25 * u.armor,
      maxAmmo: CONFIG.TANK.maxAmmo + 10 * u.ammo,
      speedMul: 1 + 0.1 * u.engine,
      reloadMul: Math.pow(0.88, u.reload),
      shell: shell
    };
  }

  /** 当前等级升级价格，已满级返回 null */
  function upgradePrice(key) {
    const def = CONFIG.UPGRADES[key];
    const lv = data.upgrades[key];
    return lv >= def.max ? null : def.prices[lv];
  }

  /** 购买升级，成功返回 true */
  function buyUpgrade(key) {
    const price = upgradePrice(key);
    if (price === null || data.coins < price) return false;
    data.coins -= price;
    data.upgrades[key] += 1;
    persist();
    return true;
  }

  /** 解锁弹种，成功返回 true */
  function unlockShell(id) {
    if (data.shells[id]) return false;
    const price = CONFIG.SHELL_PRICES[id] || 0;
    if (data.coins < price) return false;
    data.coins -= price;
    data.shells[id] = true;
    persist();
    return true;
  }

  /** 增加金币并立即落盘 */
  function addCoins(n) {
    if (!n) return;
    data.coins = Math.max(0, data.coins + Math.round(n));
    persist();
  }

  /** 记录一局统计 */
  function recordBattle(result) {
    data.stats.battles += 1;
    if (result === 'win') data.stats.wins += 1;
    persist();
  }

  /** 设置弹种选择并保存 */
  function setLoadout(slot, shellId) {
    if (!CONFIG.SHELLS[shellId]) return;
    data.loadout[slot] = shellId;
    persist();
  }

  /** 设置静音并保存 */
  function setMuted(muted) {
    data.settings.muted = !!muted;
    persist();
  }

  /** 设置音量并保存 */
  function setVolume(v) {
    data.settings.volume = Math.max(0, Math.min(1, v));
    persist();
  }

  return {
    get data() { return data; },
    persist, tankStats, upgradePrice, buyUpgrade, unlockShell,
    addCoins, recordBattle, setLoadout, setMuted, setVolume
  };
})();

/* ============================ 3. 工具函数 ============================ */
/** 通用数学/随机工具 */
const U = {
  /** 限制数值范围 */
  clamp(v, a, b) { return v < a ? a : (v > b ? b : v); },
  /** 线性插值 */
  lerp(a, b, t) { return a + (b - a) * t; },
  /** [a,b) 随机浮点 */
  rand(a, b) { return a + Math.random() * (b - a); },
  /** [a,b] 随机整数 */
  randInt(a, b) { return Math.floor(a + Math.random() * (b - a + 1)); },
  /** 数组中随机取一项 */
  pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; },
  /** 角度归一化到 [-PI, PI] */
  normAngle(a) {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  },
  /** 两角之差（-PI..PI） */
  angleDiff(a, b) { return U.normAngle(a - b); },
  /**
   * 朝目标角度平滑旋转
   * @param {number} cur 当前角度
   * @param {number} target 目标角度
   * @param {number} maxStep 本帧最大旋转弧度
   */
  rotToward(cur, target, maxStep) {
    const d = U.normAngle(target - cur);
    if (Math.abs(d) <= maxStep) return target;
    return cur + Math.sign(d) * maxStep;
  },
  /** 两点距离 */
  dist(x1, y1, x2, y2) { return Math.hypot(x2 - x1, y2 - y1); },
  /** 确定性伪随机（用于地形纹理） */
  hash(x, y) {
    let h = x * 374761393 + y * 668265263;
    h = (h ^ (h >> 13)) * 1274126177;
    return ((h ^ (h >> 16)) >>> 0) / 4294967296;
  }
};

/* ============================ 4. 音效 ============================ */
/** WebAudio 合成音效模块：无外部音频资源 */
const Sfx = (function () {
  let ac = null;
  let master = null;
  let noiseBuf = null;

  /** 惰性创建 AudioContext（需用户手势后） */
  function ensure() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = Save.data.settings.volume;
    master.connect(ac.destination);
    // 预生成白噪声缓冲
    const len = Math.floor(ac.sampleRate * 0.5);
    noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  /** 是否允许发声 */
  function allowed() {
    if (Save.data.settings.muted) return false;
    ensure();
    return !!ac;
  }

  /**
   * 播放一个振荡器音符
   * @param {number} freq 起始频率
   * @param {number} to 结束频率（0 表示不变）
   * @param {number} dur 时长（秒）
   * @param {string} type 波形
   * @param {number} vol 音量
   */
  function tone(freq, to, dur, type, vol) {
    const t0 = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (to && to !== freq) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.001, vol), t0 + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.03);
  }

  /**
   * 播放一段滤波噪声
   * @param {number} dur 时长
   * @param {number} vol 音量
   * @param {number} cutoff 低通截止频率
   */
  function noise(dur, vol, cutoff) {
    const t0 = ac.currentTime;
    const src = ac.createBufferSource();
    src.buffer = noiseBuf;
    const f = ac.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(cutoff, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.35), t0 + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  /** 按名称播放音效 */
  function play(name) {
    if (!allowed()) return;
    switch (name) {
      case 'shoot_standard':
        noise(0.07, 0.16, 1800); tone(210, 90, 0.09, 'square', 0.06); break;
      case 'shoot_ap':
        noise(0.06, 0.16, 2600); tone(320, 110, 0.11, 'square', 0.07); break;
      case 'shoot_he':
        noise(0.12, 0.2, 900); tone(150, 60, 0.16, 'sawtooth', 0.09); break;
      case 'hit':
        noise(0.05, 0.1, 3000); tone(760, 420, 0.05, 'triangle', 0.07); break;
      case 'tile':
        noise(0.08, 0.13, 1100); tone(180, 90, 0.08, 'square', 0.05); break;
      case 'wall':
        noise(0.07, 0.12, 4200); tone(1200, 700, 0.06, 'square', 0.05); break;
      case 'explode':
        noise(0.34, 0.3, 780); tone(120, 40, 0.36, 'sine', 0.18); break;
      case 'pickup':
        tone(660, 660, 0.07, 'sine', 0.1); setTimeout(() => { if (allowed()) tone(990, 990, 0.09, 'sine', 0.09); }, 70); break;
      case 'ui':
        tone(520, 660, 0.05, 'sine', 0.06); break;
      case 'buy':
        tone(520, 780, 0.08, 'triangle', 0.09);
        setTimeout(() => { if (allowed()) tone(1040, 1040, 0.1, 'triangle', 0.07); }, 80); break;
      case 'fail':
        tone(200, 110, 0.16, 'sawtooth', 0.07); break;
      case 'win':
        tone(523, 523, 0.1, 'triangle', 0.1);
        setTimeout(() => { if (allowed()) tone(659, 659, 0.1, 'triangle', 0.1); }, 110);
        setTimeout(() => { if (allowed()) tone(784, 784, 0.22, 'triangle', 0.1); }, 220); break;
      default: break;
    }
  }

  /** 根据音量设置更新主增益 */
  function applyVolume() {
    if (master) master.gain.value = Save.data.settings.volume;
  }

  return { ensure, play, applyVolume };
})();

/* ============================ 5. 输入 ============================ */
/** 键鼠输入模块：统一采集，避免页面滚动 */
const Input = (function () {
  const down = new Set();
  const mouse = { x: CONFIG.VIEW_W / 2, y: CONFIG.VIEW_H / 2, down: false, active: false };
  const PREVENT = new Set([
    'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'NumpadEnter',
    'Comma', 'Period', 'Slash', 'KeyQ', 'KeyE', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyP', 'KeyR', 'Tab'
  ]);
  let canvasEl = null;

  /** 绑定键盘/鼠标事件（在页面加载后调用） */
  function init() {
    canvasEl = document.getElementById('game');

    window.addEventListener('keydown', (e) => {
      if (PREVENT.has(e.code)) e.preventDefault();
      if (e.repeat) return;
      down.add(e.code);
    });
    window.addEventListener('keyup', (e) => {
      if (PREVENT.has(e.code)) e.preventDefault();
      down.delete(e.code);
    });
    window.addEventListener('blur', () => { down.clear(); mouse.down = false; });

    /** 更新鼠标逻辑坐标 */
    const updateMouse = (e) => {
      const r = canvasEl.getBoundingClientRect();
      if (!r.width || !r.height) return;
      mouse.x = (e.clientX - r.left) / r.width * CONFIG.VIEW_W;
      mouse.y = (e.clientY - r.top) / r.height * CONFIG.VIEW_H;
      mouse.active = true;
    };
    canvasEl.addEventListener('mousemove', updateMouse);
    canvasEl.addEventListener('mousedown', (e) => {
      if (e.button === 0) { mouse.down = true; updateMouse(e); }
      Sfx.ensure();
    });
    window.addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });
    canvasEl.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('pointerdown', () => Sfx.ensure(), { once: true });
  }

  /** 按键是否按下 */
  function isDown(code) { return down.has(code); }

  /** 取两个按键的方向分量（-1/0/1） */
  function axis(negCode, posCode) {
    return (down.has(posCode) ? 1 : 0) - (down.has(negCode) ? 1 : 0);
  }

  /** 清空所有按键状态（切换界面时调用） */
  function reset() { down.clear(); mouse.down = false; }

  return { init, isDown, axis, reset, mouse };
})();

/* ============================ 6. 世界/地形 ============================ */
/**
 * 世界模块：地图生成（中心对称）、地形查询、碰撞检测、地形离屏缓存绘制。
 */
const World = (function () {
  const T = CONFIG.T;
  const TILE = CONFIG.TILE;
  const COLS = CONFIG.COLS;
  const ROWS = CONFIG.ROWS;
  const tile = new Uint8Array(COLS * ROWS);
  const hp = new Float32Array(COLS * ROWS);
  const spawns = { p1: { x: 0, y: 0, angle: 0 }, p2: { x: 0, y: 0, angle: Math.PI }, ai1: { x: 0, y: 0, angle: Math.PI }, ai2: { x: 0, y: 0, angle: Math.PI } };
  const targetSpawns = [];
  let waterTiles = [];
  let terrain = null;
  let tctx = null;
  const TSCALE = 2;

  /** 坐标转一维下标 */
  function idx(tx, ty) { return ty * COLS + tx; }

  /** 是否在图内 */
  function inBounds(tx, ty) { return tx >= 0 && ty >= 0 && tx < COLS && ty < ROWS; }

  /** 取地块类型（越界视为钢墙） */
  function typeAt(tx, ty) {
    if (!inBounds(tx, ty)) return T.WALL;
    return tile[idx(tx, ty)];
  }

  /** 像素坐标取地块类型 */
  function typeAtPx(x, y) { return typeAt(Math.floor(x / TILE), Math.floor(y / TILE)); }

  /** 坦克是否能通过该地块 */
  function tankPassable(t) {
    return t === T.EMPTY;
  }

  /** 子弹是否被该地块阻挡 */
  function bulletBlocking(t) {
    return t === T.ROCK || t === T.STEEL || t === T.WALL;
  }

  /** 设置地块（并记录水位） */
  function setTile(tx, ty, type) {
    if (!inBounds(tx, ty)) return;
    const i = idx(tx, ty);
    tile[i] = type;
    hp[i] = CONFIG.TILE_HP[type] || 0;
    if (type === T.WATER) {
      if (waterTiles.indexOf(i) < 0) waterTiles.push(i);
    } else {
      const k = waterTiles.indexOf(i);
      if (k >= 0) waterTiles.splice(k, 1);
    }
  }

  /** 圆形是否与不可通行地块相交 */
  function circleBlocked(x, y, r) {
    const x0 = Math.floor((x - r) / TILE);
    const x1 = Math.floor((x + r) / TILE);
    const y0 = Math.floor((y - r) / TILE);
    const y1 = Math.floor((y + r) / TILE);
    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        if (!tankPassable(typeAt(tx, ty))) {
          const cx = U.clamp(x, tx * TILE, tx * TILE + TILE);
          const cy = U.clamp(y, ty * TILE, ty * TILE + TILE);
          if ((x - cx) * (x - cx) + (y - cy) * (y - cy) <= r * r) return true;
        }
      }
    }
    return false;
  }

  /**
   * 圆形实体按轴分离移动，遇阻挡自动截停
   * @param {object} obj 具有 x/y 的对象
   * @param {number} dx 水平位移
   * @param {number} dy 垂直位移
   * @param {number} r 半径
   */
  function moveCircle(obj, dx, dy, r) {
    if (dx) {
      if (!circleBlocked(obj.x + dx, obj.y, r)) obj.x += dx;
    }
    if (dy) {
      if (!circleBlocked(obj.x, obj.y + dy, r)) obj.y += dy;
    }
  }

  /**
   * 对地块造成伤害
   * @returns {{hit:boolean,destroyed:boolean,type:number}}
   */
  function damageTile(tx, ty, dmg) {
    const type = typeAt(tx, ty);
    if (type !== T.ROCK && type !== T.STEEL) {
      return { hit: type === T.WALL, destroyed: false, type };
    }
    const i = idx(tx, ty);
    hp[i] -= dmg;
    if (hp[i] <= 0) {
      setTile(tx, ty, T.EMPTY);
      drawTile(tx, ty);
      return { hit: true, destroyed: true, type };
    }
    // 受创后重绘（表现出裂纹/缺口）
    drawTile(tx, ty, true);
    return { hit: true, destroyed: false, type };
  }

  /** 视线检测：是否无遮挡（水可穿） */
  function lineOfSight(x1, y1, x2, y2) {
    const d = U.dist(x1, y1, x2, y2);
    const steps = Math.ceil(d / 10);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x = x1 + (x2 - x1) * t;
      const y = y1 + (y2 - y1) * t;
      if (bulletBlocking(typeAtPx(x, y))) return false;
    }
    return true;
  }

  /* ---------------- 地形绘制 ---------------- */
  /** 创建/重置离屏地形画布 */
  function initCanvas() {
    if (!terrain) {
      terrain = document.createElement('canvas');
      terrain.width = CONFIG.VIEW_W * TSCALE;
      terrain.height = CONFIG.VIEW_H * TSCALE;
      tctx = terrain.getContext('2d');
    }
    tctx.setTransform(TSCALE, 0, 0, TSCALE, 0, 0);
  }

  /** 绘制圆角矩形地块底 */
  function rr(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /** 绘制单个地块（self-contained，可单独重绘） */
  function drawTile(tx, ty, damaged) {
    if (!tctx || !inBounds(tx, ty)) return;
    const x = tx * TILE;
    const y = ty * TILE;
    const type = typeAt(tx, ty);
    const rnd = U.hash(tx, ty);

    // 地面基底
    tctx.fillStyle = rnd > 0.5 ? '#2a2e23' : '#272b20';
    tctx.fillRect(x, y, TILE, TILE);
    // 细微纹理点
    tctx.fillStyle = 'rgba(255,255,255,0.028)';
    for (let i = 0; i < 3; i++) {
      const px = x + U.hash(tx + i * 7, ty) * TILE;
      const py = y + U.hash(tx, ty + i * 11) * TILE;
      tctx.fillRect(px | 0, py | 0, 2, 2);
    }
    // 网格线
    tctx.strokeStyle = 'rgba(0,0,0,0.18)';
    tctx.lineWidth = 1;
    tctx.strokeRect(x + 0.5, y + 0.5, TILE - 1, TILE - 1);

    if (type === T.ROCK) {
      const shade = damaged ? '#584f45' : '#6b6357';
      tctx.fillStyle = shade;
      rr(tctx, x + 2.5, y + 2.5, TILE - 5, TILE - 5, 5);
      tctx.fill();
      tctx.fillStyle = 'rgba(255,255,255,0.13)';
      rr(tctx, x + 5, y + 5, TILE - 12, TILE - 16, 3);
      tctx.fill();
      tctx.strokeStyle = 'rgba(0,0,0,0.35)';
      tctx.lineWidth = 1.5;
      tctx.beginPath();
      tctx.moveTo(x + 10 + rnd * 6, y + 8);
      tctx.lineTo(x + 15 + rnd * 4, y + 18);
      tctx.lineTo(x + 11, y + 24);
      tctx.stroke();
      if (damaged) {
        tctx.strokeStyle = 'rgba(0,0,0,0.55)';
        tctx.beginPath();
        tctx.moveTo(x + 22, y + 6);
        tctx.lineTo(x + 17, y + 15);
        tctx.lineTo(x + 24, y + 22);
        tctx.stroke();
      }
    } else if (type === T.STEEL) {
      tctx.fillStyle = damaged ? '#474e54' : '#535a60';
      rr(tctx, x + 1.5, y + 1.5, TILE - 3, TILE - 3, 3);
      tctx.fill();
      tctx.strokeStyle = 'rgba(255,255,255,0.16)';
      tctx.lineWidth = 1;
      tctx.beginPath();
      tctx.moveTo(x + 4, y + 4); tctx.lineTo(x + TILE - 4, y + 4);
      tctx.stroke();
      // 铆钉
      tctx.fillStyle = 'rgba(0,0,0,0.35)';
      const pts = [[7, 7], [TILE - 9, 7], [7, TILE - 9], [TILE - 9, TILE - 9]];
      for (const p of pts) {
        tctx.beginPath(); tctx.arc(x + p[0], y + p[1], 1.7, 0, Math.PI * 2); tctx.fill();
      }
      if (damaged) {
        tctx.strokeStyle = 'rgba(255,255,255,0.22)';
        tctx.beginPath();
        tctx.moveTo(x + 12, y + 10); tctx.lineTo(x + 20, y + 20);
        tctx.stroke();
      }
    } else if (type === T.WATER) {
      tctx.fillStyle = '#1d4f66';
      tctx.fillRect(x, y, TILE, TILE);
      tctx.fillStyle = '#1a465c';
      tctx.fillRect(x, y + TILE - 6, TILE, 6);
      tctx.strokeStyle = 'rgba(126, 208, 226, 0.32)';
      tctx.lineWidth = 1.4;
      for (let i = 0; i < 2; i++) {
        const wy = y + 8 + i * 12 + rnd * 3;
        tctx.beginPath();
        tctx.moveTo(x + 4 + rnd * 6, wy);
        tctx.quadraticCurveTo(x + 14, wy - 3, x + TILE - 6, wy);
        tctx.stroke();
      }
    } else if (type === T.WALL) {
      tctx.fillStyle = '#4a4d52';
      tctx.fillRect(x, y, TILE, TILE);
      tctx.fillStyle = '#3a3d42';
      tctx.fillRect(x + 3, y + 3, TILE - 6, TILE - 6);
      tctx.strokeStyle = 'rgba(255,255,255,0.18)';
      tctx.lineWidth = 1;
      tctx.beginPath();
      tctx.moveTo(x + 3, y + 3); tctx.lineTo(x + TILE - 3, y + 3);
      tctx.stroke();
      tctx.fillStyle = 'rgba(0,0,0,0.45)';
      tctx.fillRect(x + 6, y + 6, 3, 3);
      tctx.fillRect(x + TILE - 9, y + TILE - 9, 3, 3);
    }
  }

  /** 全量重绘地形 */
  function drawAll() {
    for (let ty = 0; ty < ROWS; ty++) {
      for (let tx = 0; tx < COLS; tx++) drawTile(tx, ty);
    }
  }

  /* ---------------- 地图生成 ---------------- */
  /** 各模式的出生点地块定义 */
  function spawnTiles(mode) {
    if (mode === 'practice') return [{ key: 'p1', tx: 3, ty: 10, angle: 0 }];
    if (mode === 'coop') {
      return [
        { key: 'p1', tx: 3, ty: 7, angle: 0 },
        { key: 'p2', tx: 3, ty: 13, angle: 0 },
        { key: 'ai1', tx: COLS - 4, ty: 7, angle: Math.PI },
        { key: 'ai2', tx: COLS - 4, ty: 13, angle: Math.PI }
      ];
    }
    return [
      { key: 'p1', tx: 4, ty: 10, angle: 0 },
      { key: 'ai1', tx: COLS - 5, ty: 10, angle: Math.PI }
    ];
  }

  /**
   * 构建地图
   * @param {string} mode 模式 id
   * @returns {{p1:object,p2:object,ai1:object,ai2:object,targets:Array}}
   */
  function build(mode) {
    initCanvas();
    let list = spawnTiles(mode);
    if (mode === 'pvp') {
      list = [
        { key: 'p1', tx: 4, ty: 10, angle: 0 },
        { key: 'p2', tx: COLS - 5, ty: 10, angle: Math.PI }
      ];
    }
    const protectedSet = new Set();
    for (const s of list) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (inBounds(s.tx + dx, s.ty + dy)) protectedSet.add(idx(s.tx + dx, s.ty + dy));
        }
      }
    }

    /** 生成一次随机地图并检查连通性 */
    const generate = () => {
      tile.fill(T.EMPTY);
      hp.fill(0);
      waterTiles = [];
      for (let tx = 0; tx < COLS; tx++) {
        setTile(tx, 0, T.WALL);
        setTile(tx, ROWS - 1, T.WALL);
      }
      for (let ty = 0; ty < ROWS; ty++) {
        setTile(0, ty, T.WALL);
        setTile(COLS - 1, ty, T.WALL);
      }
      /** 在 (tx,ty) 与中心对称位置放置一种地形 */
      const put = (tx, ty, type) => {
        if (!inBounds(tx, ty)) return;
        if (tx <= 0 || ty <= 0 || tx >= COLS - 1 || ty >= ROWS - 1) return;
        const i = idx(tx, ty);
        if (protectedSet.has(i)) return;
        if (tile[i] !== T.EMPTY) return;
        setTile(tx, ty, type);
        const mx = COLS - 1 - tx, my = ROWS - 1 - ty;
        if (inBounds(mx, my) && !protectedSet.has(idx(mx, my)) && tile[idx(mx, my)] === T.EMPTY) {
          setTile(mx, my, type);
        }
      };
      // 石头簇
      for (let n = 0; n < 25; n++) {
        const bx = U.randInt(2, COLS - 4), by = U.randInt(2, ROWS - 4);
        const w = U.randInt(1, 2), h = U.randInt(1, 2);
        for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) put(bx + dx, by + dy, T.ROCK);
      }
      // 强石头簇
      for (let n = 0; n < 8; n++) {
        const bx = U.randInt(2, COLS - 4), by = U.randInt(2, ROWS - 4);
        const w = U.randInt(1, 2), h = 1;
        for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) put(bx + dx, by + dy, T.STEEL);
      }
      // 水域
      for (let n = 0; n < 6; n++) {
        const bx = U.randInt(2, COLS - 5), by = U.randInt(2, ROWS - 4);
        const w = U.randInt(2, 3), h = U.randInt(1, 2);
        for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) put(bx + dx, by + dy, T.WATER);
      }
    };

    /** 从起点做 BFS，检查所有出生点是否连通 */
    const connected = () => {
      const start = list[0];
      const seen = new Uint8Array(COLS * ROWS);
      const queue = [idx(start.tx, start.ty)];
      seen[queue[0]] = 1;
      for (let qi = 0; qi < queue.length; qi++) {
        const cur = queue[qi];
        const cx = cur % COLS, cy = (cur / COLS) | 0;
        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const d of dirs) {
          const nx = cx + d[0], ny = cy + d[1];
          if (!inBounds(nx, ny)) continue;
          const ni = idx(nx, ny);
          if (seen[ni]) continue;
          if (!tankPassable(tile[ni])) continue;
          seen[ni] = 1;
          queue.push(ni);
        }
      }
      for (const s of list) if (!seen[idx(s.tx, s.ty)]) return false;
      return true;
    };

    let ok = false;
    for (let attempt = 0; attempt < 30 && !ok; attempt++) {
      generate();
      ok = connected();
    }
    if (!ok) {
      // 兜底：沿中线挖通一条走廊
      for (let tx = 1; tx < COLS - 1; tx++) {
        setTile(tx, 10, T.EMPTY);
        if (tile[idx(tx, 9)] !== T.WALL) setTile(tx, 9, T.EMPTY);
      }
    }

    // 填充出生点像素坐标
    for (const s of list) {
      const sp = spawns[s.key];
      sp.x = (s.tx + 0.5) * TILE;
      sp.y = (s.ty + 0.5) * TILE;
      sp.angle = s.angle;
      sp.tx = s.tx; sp.ty = s.ty;
    }

    // 练习模式靶子出生位置：右半区随机可通行地块，彼此分散
    targetSpawns.length = 0;
    if (mode === 'practice') {
      let guard = 0;
      while (targetSpawns.length < 3 && guard++ < 400) {
        const tx = U.randInt(Math.floor(COLS * 0.55), COLS - 3);
        const ty = U.randInt(2, ROWS - 3);
        if (tile[idx(tx, ty)] !== T.EMPTY) continue;
        let tooClose = false;
        for (const t of targetSpawns) {
          if (Math.hypot(t.tx - tx, t.ty - ty) < 5) { tooClose = true; break; }
        }
        if (tooClose) continue;
        targetSpawns.push({ tx, ty, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
      }
      while (targetSpawns.length < 3) {
        targetSpawns.push({ tx: 20 + targetSpawns.length * 3, ty: 10, x: (20 + targetSpawns.length * 3 + 0.5) * TILE, y: 336 });
      }
    }

    drawAll();
    return { spawns, targets: targetSpawns };
  }

  /** 随机一个可通行地块（用于生成补给） */
  function randomEmptyTile() {
    for (let i = 0; i < 200; i++) {
      const tx = U.randInt(1, COLS - 2);
      const ty = U.randInt(1, ROWS - 2);
      if (tile[idx(tx, ty)] === T.EMPTY) return { tx, ty, x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE };
    }
    return null;
  }

  /** 绘制地形缓存到主画布 */
  function render(ctx) {
    if (terrain) ctx.drawImage(terrain, 0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
  }

  /** 水面动态高光（每帧叠加，数量少，开销小） */
  function renderWaterShimmer(ctx, time) {
    ctx.save();
    ctx.strokeStyle = 'rgba(150, 230, 255, 0.16)';
    ctx.lineWidth = 1.2;
    for (let k = 0; k < waterTiles.length; k++) {
      const i = waterTiles[k];
      const tx = i % COLS, ty = (i / COLS) | 0;
      const off = Math.sin(time * 1.6 + tx * 0.7 + ty * 0.9) * 4;
      ctx.beginPath();
      ctx.moveTo(tx * TILE + 6 + off, ty * TILE + 12);
      ctx.quadraticCurveTo(tx * TILE + 16 + off, ty * TILE + 8, tx * TILE + 26 + off, ty * TILE + 12);
      ctx.stroke();
    }
    ctx.restore();
  }

  return {
    T, TILE, COLS, ROWS, spawns, build, idx, inBounds, typeAt, typeAtPx,
    tankPassable, bulletBlocking, setTile, circleBlocked, moveCircle, damageTile,
    lineOfSight, randomEmptyTile, render, renderWaterShimmer, drawTile
  };
})();

/* ============================ 7. 粒子/浮动文字 ============================ */
/** 粒子系统：定长对象池，避免运行时频繁分配 */
const Particles = (function () {
  const MAX = 600;
  const pool = [];
  let cursor = 0;
  for (let i = 0; i < MAX; i++) {
    pool.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, maxLife: 1, size: 2, color: '#fff', type: 'spark', rot: 0, vr: 0 });
  }

  /** 取一个空闲粒子（超出上限则复用最旧的） */
  function acquire() {
    for (let i = 0; i < MAX; i++) {
      const p = pool[(cursor + i) % MAX];
      if (!p.active) { cursor = (cursor + i + 1) % MAX; return p; }
    }
    const p = pool[cursor];
    cursor = (cursor + 1) % MAX;
    return p;
  }

  /** 生成单个粒子 */
  function emit(cfg) {
    const p = acquire();
    p.active = true;
    p.type = cfg.type || 'spark';
    p.x = cfg.x; p.y = cfg.y;
    p.vx = cfg.vx || 0; p.vy = cfg.vy || 0;
    p.life = p.maxLife = cfg.life || 0.4;
    p.size = cfg.size || 2;
    p.color = cfg.color || '#fff';
    p.rot = cfg.rot || 0;
    p.vr = cfg.vr || 0;
    return p;
  }

  /** 枪口焰 */
  function muzzle(x, y, angle, color) {
    for (let i = 0; i < 6; i++) {
      const a = angle + U.rand(-0.35, 0.35);
      const sp = U.rand(60, 190);
      emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: U.rand(0.1, 0.24), size: U.rand(1.5, 3), color });
    }
    emit({ type: 'flash', x, y, life: 0.1, size: 12, color });
  }

  /** 命中火花 */
  function hitSpark(x, y, angle, color) {
    for (let i = 0; i < 8; i++) {
      const a = angle + Math.PI + U.rand(-1.1, 1.1);
      const sp = U.rand(40, 150);
      emit({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: U.rand(0.12, 0.3), size: U.rand(1, 2.4), color });
    }
  }

  /** 爆炸（碎片 + 烟 + 冲击环） */
  function explosion(x, y, scale) {
    const s = scale || 1;
    emit({ type: 'ring', x, y, life: 0.42 * s, size: 8, color: 'rgba(255,170,80,0.85)' });
    for (let i = 0; i < 16 * s; i++) {
      const a = U.rand(0, Math.PI * 2);
      const sp = U.rand(50, 230) * s;
      emit({
        type: 'debris', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: U.rand(0.35, 0.85), size: U.rand(1.5, 3.6),
        color: U.pick(['#ffd166', '#ff9f43', '#ff6b3d', '#e8503a']),
        rot: a, vr: U.rand(-8, 8)
      });
    }
    for (let i = 0; i < 8 * s; i++) {
      emit({
        type: 'smoke', x: x + U.rand(-8, 8) * s, y: y + U.rand(-8, 8) * s,
        vx: U.rand(-24, 24), vy: U.rand(-32, 4),
        life: U.rand(0.5, 1.1), size: U.rand(7, 15) * s,
        color: 'rgba(70,66,58,'
      });
    }
  }

  /** 地块碎屑 */
  function tileDebris(x, y, color, n) {
    for (let i = 0; i < (n || 8); i++) {
      const a = U.rand(0, Math.PI * 2);
      const sp = U.rand(30, 130);
      emit({
        type: 'debris', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
        life: U.rand(0.25, 0.6), size: U.rand(1.2, 3), color, rot: a, vr: U.rand(-6, 6)
      });
    }
  }

  /** 拾取提示环 */
  function pickupRing(x, y, color) {
    emit({ type: 'ring', x, y, life: 0.45, size: 6, color });
  }

  /** 更新全部粒子 */
  function update(dt) {
    for (let i = 0; i < MAX; i++) {
      const p = pool[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.type === 'smoke') {
        p.vx *= 0.96; p.vy *= 0.96; p.size += 22 * dt;
      } else if (p.type === 'debris') {
        p.vx *= 0.94; p.vy *= 0.94;
      } else if (p.type === 'spark') {
        p.vx *= 0.92; p.vy *= 0.92;
      } else if (p.type === 'ring') {
        p.size += 130 * dt;
      }
    }
  }

  /** 绘制全部粒子 */
  function render(ctx) {
    ctx.save();
    for (let i = 0; i < MAX; i++) {
      const p = pool[i];
      if (!p.active) continue;
      const t = p.life / p.maxLife;
      if (p.type === 'smoke') {
        ctx.globalAlpha = t * 0.5;
        ctx.fillStyle = p.color + (t * 0.55).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'ring') {
        ctx.globalAlpha = t;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2 + 2 * t;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.type === 'flash') {
        ctx.globalAlpha = t;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * t, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.type === 'debris') {
        ctx.globalAlpha = t;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
        ctx.restore();
      } else {
        ctx.globalAlpha = Math.min(1, t * 1.6);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  /** 清空所有粒子 */
  function clear() { for (const p of pool) p.active = false; }

  return { emit, muzzle, hitSpark, explosion, tileDebris, pickupRing, update, render, clear };
})();

/** 浮动文字（伤害提示、金币提示） */
const Floaters = (function () {
  const arr = [];

  /** 添加一条浮动文字 */
  function add(x, y, text, color) {
    arr.push({ x, y, text, color: color || '#ffd166', life: 1.0, maxLife: 1.0 });
  }

  /** 更新位置与寿命 */
  function update(dt) {
    for (let i = arr.length - 1; i >= 0; i--) {
      const f = arr[i];
      f.life -= dt;
      f.y -= 32 * dt;
      if (f.life <= 0) arr.splice(i, 1);
    }
  }

  /** 绘制浮动文字 */
  function render(ctx) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '700 12px "Segoe UI", "Microsoft YaHei", sans-serif';
    for (const f of arr) {
      ctx.globalAlpha = Math.min(1, f.life / f.maxLife * 1.6);
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  /** 清空 */
  function clear() { arr.length = 0; }

  return { add, update, render, clear };
})();

/* ============================ 8. 实体 ============================ */
/**
 * 坦克实体：车体与炮台独立转向，血量/弹药/装填管理。
 */
class Tank {
  /**
   * @param {object} opts 初始化参数
   */
  constructor(opts) {
    this.x = opts.x;
    this.y = opts.y;
    this.angle = opts.angle || 0;
    this.turretAngle = this.angle;
    this.team = opts.team || 1;
    this.name = opts.name || '坦克';
    this.isAI = !!opts.isAI;
    this.isTarget = !!opts.isTarget;
    this.palette = opts.palette || { body: '#4f7a3f', turret: '#8fc36a', track: '#2c3327' };

    const st = opts.stats || Save.tankStats('standard');
    this.maxHp = st.maxHp;
    this.hp = st.maxHp;
    this.maxAmmo = st.maxAmmo;
    this.ammo = st.maxAmmo;
    this.speedMul = st.speedMul;
    this.reloadMul = st.reloadMul;
    this.shellId = st.shell;
    this.shell = CONFIG.SHELLS[st.shell] || CONFIG.SHELLS.standard;

    this.radius = CONFIG.TANK.radius;
    this.cooldown = 0;
    this.alive = true;
    this.shield = 0;
    this.spawnShield = this.isTarget ? 0.4 : 0;
    this.tread = 0;
    this.moving = false;
    this.vx = 0;
    this.vy = 0;
    this.muzzle = 0;
    this.hitFlash = 0;
    this.noAmmoFlash = 0;
    this.respawnTimer = 0;
    this.home = { x: opts.x, y: opts.y, angle: opts.angle || 0 };
    this.wander = { x: opts.x, y: opts.y, timer: U.rand(0.5, 2) };
  }

  /** 实际装填时间（受弹种与升级影响） */
  get reloadTime() {
    return Math.max(0.45, this.shell.reload * this.reloadMul);
  }

  /** 弹药比例 */
  get ammoRatio() { return this.maxAmmo ? this.ammo / this.maxAmmo : 0; }

  /** 血量比例 */
  get hpRatio() { return this.maxHp ? Math.max(0, this.hp) / this.maxHp : 0; }

  /**
   * 每帧更新：移动、炮台旋转、开火、计时器
   * @param {number} dt 时间步长
   * @param {object} ctrl 控制输入 {mx,my,turretDelta,aimX,aimY,fire}
   */
  update(dt, ctrl) {
    if (!this.alive) return;
    const deg = Math.PI / 180;

    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.spawnShield > 0) this.spawnShield -= dt;
    if (this.muzzle > 0) this.muzzle -= dt;
    if (this.hitFlash > 0) this.hitFlash -= dt;
    if (this.noAmmoFlash > 0) this.noAmmoFlash -= dt;

    // ---- 车体移动 ----
    const ox = this.x, oy = this.y;
    if (ctrl.mx || ctrl.my) {
      const desired = Math.atan2(ctrl.my, ctrl.mx);
      this.angle = U.rotToward(this.angle, desired, CONFIG.TANK.hullTurn * deg * dt);
      const step = CONFIG.TANK.speed * this.speedMul * dt;
      World.moveCircle(this, Math.cos(this.angle) * step, Math.sin(this.angle) * step, this.radius);
      this.moving = true;
    } else {
      this.moving = false;
    }
    this.vx = (this.x - ox) / dt;
    this.vy = (this.y - oy) / dt;
    this.tread += Math.hypot(this.x - ox, this.y - oy) * 0.35;

    // ---- 炮台旋转 ----
    if (ctrl.aimX != null) {
      const target = Math.atan2(ctrl.aimY - this.y, ctrl.aimX - this.x);
      this.turretAngle = U.rotToward(this.turretAngle, target, CONFIG.TANK.mouseTurn * deg * dt);
    } else if (ctrl.turretDelta) {
      this.turretAngle += ctrl.turretDelta * CONFIG.TANK.turretTurn * deg * dt;
    }

    // ---- 开火 ----
    if (ctrl.fire && !this.isTarget) {
      if (this.cooldown <= 0 && this.ammo > 0) {
        this.fire();
      } else if (this.ammo <= 0 && this.noAmmoFlash <= 0) {
        this.noAmmoFlash = 1.0;
        Floaters.add(this.x, this.y - 30, '弹药耗尽', '#ff8a5b');
        Sfx.play('fail');
      }
    }
  }

  /** 发射一发子弹 */
  fire() {
    this.ammo -= 1;
    this.cooldown = this.reloadTime;
    this.muzzle = 0.09;
    const bx = this.x + Math.cos(this.turretAngle) * 21;
    const by = this.y + Math.sin(this.turretAngle) * 21;
    Game.spawnBullet(bx, by, this.turretAngle, this);
    Particles.muzzle(bx, by, this.turretAngle, this.shell.color);
    Game.addShake(1.6);
    Sfx.play('shoot_' + (this.shellId === 'ap' ? 'ap' : (this.shellId === 'he' ? 'he' : 'standard')));
    if (!this.isAI) Game.recordShot(this);
  }

  /**
   * 承受伤害
   * @param {number} dmg 伤害值
   */
  takeDamage(dmg) {
    if (!this.alive || this.spawnShield > 0) return;
    let rest = dmg;
    if (this.shield > 0) {
      const absorb = Math.min(this.shield, rest);
      this.shield -= absorb;
      rest -= absorb;
      Floaters.add(this.x, this.y - 30, '护盾 -' + Math.round(absorb), '#6ad3ff');
    }
    if (rest > 0) {
      this.hp -= rest;
      this.hitFlash = 0.14;
    }
    if (this.hp <= 0) {
      this.hp = 0;
      this.die();
    }
  }

  /** 被击毁 */
  die() {
    this.alive = false;
    Particles.explosion(this.x, this.y, 1.5);
    Game.addShake(7);
    Sfx.play('explode');
    Game.onTankKilled(this);
    // 所有坦克死亡都进入 3 秒重生倒计时；练习模式会真正执行重生，
    // 竞技模式由对局状态机直接判负并结束，不依赖该计时器。
    this.respawnTimer = 3;
  }

  /** 重生（练习模式的靶车与玩家阵亡后回到出生点） */
  respawn() {
    this.x = this.home.x;
    this.y = this.home.y;
    this.angle = this.home.angle;
    this.turretAngle = this.angle;
    this.hp = this.maxHp;
    this.ammo = this.maxAmmo;
    this.respawnTimer = 0;
    this.alive = true;
    this.shield = 0;
    this.spawnShield = 1.0;
    this.cooldown = 0;
    this.wander.x = this.x;
    this.wander.y = this.y;
    Particles.pickupRing(this.x, this.y, '#8fc36a');
  }
}

/**
 * 子弹实体（对象池复用）
 */
class Bullet {
  constructor() {
    this.active = false;
    this.x = 0; this.y = 0; this.px = 0; this.py = 0;
    this.vx = 0; this.vy = 0;
    this.team = 1;
    this.owner = null;
    this.shellId = 'standard';
    this.shell = CONFIG.SHELLS.standard;
    this.life = 0;
  }

  /**
   * 激活子弹
   * @param {number} x 起点 x
   * @param {number} y 起点 y
   * @param {number} angle 方向角
   * @param {Tank} owner 发射者
   */
  spawn(x, y, angle, owner) {
    this.active = true;
    this.x = this.px = x;
    this.y = this.py = y;
    this.shellId = owner.shellId;
    this.shell = owner.shell;
    const sp = this.shell.speed;
    this.vx = Math.cos(angle) * sp;
    this.vy = Math.sin(angle) * sp;
    this.team = owner.team;
    this.owner = owner;
    this.life = CONFIG.BULLET_LIFE;
  }

  /**
   * 更新子弹：地形碰撞、坦克命中、寿命
   * @param {number} dt 时间步长
   */
  update(dt) {
    if (!this.active) return;
    this.life -= dt;
    if (this.life <= 0) { this.active = false; return; }
    this.px = this.x;
    this.py = this.y;

    const nx = this.x + this.vx * dt;
    const ny = this.y + this.vy * dt;

    // 分步采样，防止高速穿墙
    const travel = U.dist(this.x, this.y, nx, ny);
    const steps = Math.max(1, Math.ceil(travel / 8));
    let hitX = nx, hitY = ny, hitSomething = false;

    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const sx = this.x + (nx - this.x) * t;
      const sy = this.y + (ny - this.y) * t;
      const tx = Math.floor(sx / CONFIG.TILE);
      const ty = Math.floor(sy / CONFIG.TILE);
      const type = World.typeAt(tx, ty);
      if (World.bulletBlocking(type)) {
        hitX = sx; hitY = sy;
        hitSomething = true;
        Game.bulletHitTile(this, tx, ty, type);
        break;
      }
    }
    if (hitSomething) { this.active = false; return; }

    // 坦克命中检测
    for (const tank of Game.tanks) {
      if (!tank.alive) continue;
      if (tank.team === this.team) continue;
      const rr = tank.radius + this.shell.radius;
      if ((tank.x - nx) * (tank.x - nx) + (tank.y - ny) * (tank.y - ny) <= rr * rr) {
        Game.bulletHitTank(this, tank, nx, ny);
        this.active = false;
        return;
      }
    }

    this.x = nx;
    this.y = ny;

    // 出界保护
    if (this.x < 0 || this.y < 0 || this.x > CONFIG.VIEW_W || this.y > CONFIG.VIEW_H) {
      this.active = false;
    }
  }
}

/**
 * 补给箱实体
 */
class Crate {
  /**
   * @param {number} x 位置
   * @param {number} y 位置
   * @param {string} type ammo|repair|shield
   */
  constructor(x, y, type) {
    this.x = x;
    this.y = y;
    this.type = type;
    this.life = 22;
    this.phase = U.rand(0, Math.PI * 2);
    this.picked = false;
  }
}

/* ============================ 9. AI ============================ */
/**
 * AI 大脑：BFS 寻路 + 视线判定 + 提前量瞄准 + 子弹闪避 + 拆墙。
 * 难度固定为计划参数（反应 0.35s、误差 ±5°、对齐 4°）。
 */
class AIBrain {
  /**
   * @param {Tank} tank 控制的坦克
   */
  constructor(tank) {
    this.tank = tank;
    this.target = null;
    this.path = [];
    this.pathTimer = 0;
    this.retargetTimer = 0;
    this.reactTimer = 0;
    this.visible = false;
    this.dodgeTimer = 0;
    this.dodge = { x: 0, y: 0 };
    this.strafeDir = Math.random() < 0.5 ? -1 : 1;
    this.strafeTimer = U.rand(1.2, 2.6);
    this.aimJitter = 0;
    this.jitterTimer = 0;
    this.stuckTimer = 0;
    this.lastPos = { x: tank.x, y: tank.y };
    this.unstuckTimer = 0;
  }

  /** 选择最近的敌对坦克为目标 */
  pickTarget() {
    let best = null;
    let bestD = Infinity;
    for (const t of Game.tanks) {
      if (!t.alive || t.team === this.tank.team) continue;
      const d = U.dist(this.tank.x, this.tank.y, t.x, t.y);
      if (d < bestD) { bestD = d; best = t; }
    }
    this.target = best;
  }

  /** BFS 计算到目标所在格的路径（返回格子下标数组） */
  findPath() {
    const T = World;
    const COLS = T.COLS;
    const startTx = U.clamp(Math.floor(this.tank.x / T.TILE), 0, COLS - 1);
    const startTy = U.clamp(Math.floor(this.tank.y / T.TILE), 0, T.ROWS - 1);
    let goalTx, goalTy;
    if (this.target) {
      goalTx = U.clamp(Math.floor(this.target.x / T.TILE), 0, COLS - 1);
      goalTy = U.clamp(Math.floor(this.target.y / T.TILE), 0, T.ROWS - 1);
    } else {
      return [];
    }
    const start = T.idx(startTx, startTy);
    const goal = T.idx(goalTx, goalTy);
    if (start === goal) return [start];

    const total = COLS * T.ROWS;
    const prev = new Int32Array(total).fill(-1);
    const seen = new Uint8Array(total);
    const queue = [start];
    seen[start] = 1;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = queue[qi];
      if (cur === goal) break;
      const cx = cur % COLS, cy = (cur / COLS) | 0;
      for (const d of dirs) {
        const nx = cx + d[0], ny = cy + d[1];
        if (!T.inBounds(nx, ny)) continue;
        const ni = T.idx(nx, ny);
        if (seen[ni] || !T.tankPassable(T.typeAt(nx, ny))) continue;
        seen[ni] = 1;
        prev[ni] = cur;
        queue.push(ni);
      }
    }
    if (!seen[goal]) return [];
    const path = [];
    let cur = goal;
    let guard = 0;
    while (cur !== -1 && guard++ < total) {
      path.push(cur);
      if (cur === start) break;
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }

  /** 检测前方直线上是否有可破坏的岩石，返回第一个障碍格 */
  findBreakableAhead() {
    const t = this.tank;
    if (!this.target) return null;
    const d = U.dist(t.x, t.y, this.target.x, this.target.y);
    if (d > 380) return null;
    const steps = Math.ceil(d / 16);
    for (let i = 1; i <= steps; i++) {
      const p = i / steps;
      const x = t.x + (this.target.x - t.x) * p;
      const y = t.y + (this.target.y - t.y) * p;
      const type = World.typeAtPx(x, y);
      if (type === World.T.ROCK || type === World.T.STEEL) {
        return { x: Math.floor(x / CONFIG.TILE) * CONFIG.TILE + CONFIG.TILE / 2, y: Math.floor(y / CONFIG.TILE) * CONFIG.TILE + CONFIG.TILE / 2 };
      }
      if (type === World.T.WALL) return null;
    }
    return null;
  }

  /**
   * 每帧驱动坦克
   * @param {number} dt 时间步长
   */
  update(dt) {
    const t = this.tank;
    if (!t.alive) return;
    const ctrl = { mx: 0, my: 0, turretDelta: 0, aimX: null, aimY: null, fire: false };

    this.retargetTimer -= dt;
    if (this.retargetTimer <= 0) {
      this.retargetTimer = 0.6;
      if (!this.target || !this.target.alive) this.pickTarget();
    }
    if (!this.target || !this.target.alive) {
      t.update(dt, ctrl);
      return;
    }

    const tg = this.target;
    const d = U.dist(t.x, t.y, tg.x, tg.y);
    this.visible = World.lineOfSight(t.x, t.y, tg.x, tg.y);
    if (this.visible) this.reactTimer += dt; else this.reactTimer = Math.max(0, this.reactTimer - dt * 0.5);

    // 瞄准角抖动，缓慢刷新，避免机械感
    this.jitterTimer -= dt;
    if (this.jitterTimer <= 0) {
      this.jitterTimer = U.rand(0.6, 1.4);
      this.aimJitter = U.rand(-1, 1) * CONFIG.AI.aimError * Math.PI / 180;
    }

    // ---- 闪避敌方子弹 ----
    this.dodgeTimer -= dt;
    for (const b of Game.bullets) {
      if (!b.active || b.team === t.team) continue;
      const bd = U.dist(b.x, b.y, t.x, t.y);
      if (bd > CONFIG.AI.dodgeRange) continue;
      const vlen = Math.hypot(b.vx, b.vy) || 1;
      const toTankX = (t.x - b.x) / (bd || 1);
      const toTankY = (t.y - b.y) / (bd || 1);
      if ((b.vx * toTankX + b.vy * toTankY) / vlen > 0.72) {
        // 垂直于弹道侧移
        const px = -b.vy / vlen, py = b.vx / vlen;
        const sign = (t.x - b.x) * px + (t.y - b.y) * py >= 0 ? 1 : -1;
        this.dodge.x = px * sign;
        this.dodge.y = py * sign;
        this.dodgeTimer = 0.38;
        break;
      }
    }

    // ---- 移动决策 ----
    this.stuckTimer += dt;
    if (this.stuckTimer > 1.8) {
      if (U.dist(t.x, t.y, this.lastPos.x, this.lastPos.y) < 8) this.unstuckTimer = 0.7;
      this.lastPos.x = t.x; this.lastPos.y = t.y;
      this.stuckTimer = 0;
    }
    this.unstuckTimer -= dt;

    if (this.dodgeTimer > 0) {
      ctrl.mx = this.dodge.x;
      ctrl.my = this.dodge.y;
    } else if (this.unstuckTimer > 0) {
      // 卡住：沿垂直方向脱离
      const a = Math.atan2(tg.y - t.y, tg.x - t.x) + Math.PI / 2 * this.strafeDir;
      ctrl.mx = Math.cos(a);
      ctrl.my = Math.sin(a);
    } else {
      // 低血量时优先补给
      let goalX = tg.x, goalY = tg.y;
      if (t.hpRatio < 0.35 && Game.crates.length) {
        let best = null, bestD = Infinity;
        for (const c of Game.crates) {
          const cd = U.dist(t.x, t.y, c.x, c.y);
          if (cd < bestD && cd < 320) { bestD = cd; best = c; }
        }
        if (best) { goalX = best.x; goalY = best.y; }
      }

      this.pathTimer -= dt;
      if (this.pathTimer <= 0) {
        this.pathTimer = CONFIG.AI.pathInterval;
        this.targetForPath = { x: goalX, y: goalY };
        this.path = this.findPathTo(goalX, goalY);
      }
      // 沿路径推进
      while (this.path.length > 1) {
        const n0 = this.path[0];
        const nx0 = (n0 % World.COLS + 0.5) * CONFIG.TILE;
        const ny0 = ((n0 / World.COLS | 0) + 0.5) * CONFIG.TILE;
        if (U.dist(t.x, t.y, nx0, ny0) < 22) this.path.shift();
        else break;
      }
      if (this.path.length > 1) {
        const n1 = this.path[1];
        const wx = (n1 % World.COLS + 0.5) * CONFIG.TILE;
        const wy = ((n1 / World.COLS | 0) + 0.5) * CONFIG.TILE;
        const a = Math.atan2(wy - t.y, wx - t.x);
        ctrl.mx = Math.cos(a);
        ctrl.my = Math.sin(a);
      } else if (this.visible) {
        // 已在射程内：保持距离并侧移
        this.strafeTimer -= dt;
        if (this.strafeTimer <= 0) { this.strafeTimer = U.rand(1.2, 2.6); this.strafeDir *= -1; }
        const toward = Math.atan2(tg.y - t.y, tg.x - t.x);
        if (d > CONFIG.AI.preferredDist + 40) {
          ctrl.mx = Math.cos(toward); ctrl.my = Math.sin(toward);
        } else if (d < CONFIG.AI.preferredDist - 90) {
          ctrl.mx = -Math.cos(toward); ctrl.my = -Math.sin(toward);
        } else {
          const perp = toward + Math.PI / 2 * this.strafeDir;
          ctrl.mx = Math.cos(perp) * 0.85;
          ctrl.my = Math.sin(perp) * 0.85;
        }
      } else {
        // 无路径：朝目标方向试探
        const a = Math.atan2(goalY - t.y, goalX - t.x);
        ctrl.mx = Math.cos(a);
        ctrl.my = Math.sin(a);
      }
    }

    // ---- 瞄准 ----
    let aimX = tg.x, aimY = tg.y;
    const breakable = this.findBreakableAhead();
    if (!this.visible && breakable) { aimX = breakable.x; aimY = breakable.y; }
    else {
      const lead = d / t.shell.speed;
      aimX = tg.x + tg.vx * lead * 0.85;
      aimY = tg.y + tg.vy * lead * 0.85;
    }
    const aimAng = Math.atan2(aimY - t.y, aimX - t.x) + this.aimJitter;
    ctrl.aimX = t.x + Math.cos(aimAng) * 120;
    ctrl.aimY = t.y + Math.sin(aimAng) * 120;

    // ---- 开火 ----
    const aligned = Math.abs(U.angleDiff(t.turretAngle, aimAng)) < CONFIG.AI.fireAngle * Math.PI / 180;
    if (aligned && this.reactTimer > CONFIG.AI.reaction && (this.visible || breakable)) {
      ctrl.fire = true;
    }

    t.update(dt, ctrl);
  }

  /**
   * 到指定坐标的 BFS 路径
   * @param {number} gx 目标像素 x
   * @param {number} gy 目标像素 y
   */
  findPathTo(gx, gy) {
    const T = World;
    const COLS = T.COLS;
    const startTx = U.clamp(Math.floor(this.tank.x / T.TILE), 0, COLS - 1);
    const startTy = U.clamp(Math.floor(this.tank.y / T.TILE), 0, T.ROWS - 1);
    const goalTx = U.clamp(Math.floor(gx / T.TILE), 0, COLS - 1);
    const goalTy = U.clamp(Math.floor(gy / T.TILE), 0, T.ROWS - 1);
    const start = T.idx(startTx, startTy);
    const goal = T.idx(goalTx, goalTy);
    if (start === goal) return [start];

    const total = COLS * T.ROWS;
    const prev = new Int32Array(total).fill(-1);
    const seen = new Uint8Array(total);
    const queue = [start];
    seen[start] = 1;
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (let qi = 0; qi < queue.length; qi++) {
      const cur = queue[qi];
      if (cur === goal) break;
      const cx = cur % COLS, cy = (cur / COLS) | 0;
      for (const d of dirs) {
        const nx = cx + d[0], ny = cy + d[1];
        if (!T.inBounds(nx, ny)) continue;
        const ni = T.idx(nx, ny);
        if (seen[ni] || !T.tankPassable(T.typeAt(nx, ny))) continue;
        seen[ni] = 1;
        prev[ni] = cur;
        queue.push(ni);
      }
    }
    if (!seen[goal]) return [];
    const path = [];
    let cur = goal, guard = 0;
    while (cur !== -1 && guard++ < total) {
      path.push(cur);
      if (cur === start) break;
      cur = prev[cur];
    }
    path.reverse();
    return path;
  }
}

/* ============================ 10. 对局 ============================ */
/**
 * 对局模块：四种模式的状态机、实体集合、碰撞结算、金币统计与胜负判定。
 */
const Game = (function () {
  const S = {
    mode: null,
    running: false,
    paused: false,
    over: false,
    result: null,
    resultShown: false,
    time: 0,
    endTimer: 0,
    tanks: [],
    bullets: [],
    crates: [],
    brains: [],
    shake: 0,
    shakeMag: 0,
    crateTimer: 0,
    reward: {},
    rewardTotal: 0,
    rHeld: false,
    shots: 0,
    hits: 0,
    kills: 0
  };

  const PALETTES = {
    p1: { body: '#4a7a3c', turret: '#8fc36a', track: '#242b1e' },
    p2: { body: '#3b5a7a', turret: '#6fa8d6', track: '#1e242b' },
    ai: { body: '#7a3b3b', turret: '#d76a6a', track: '#2b1e1e' },
    target: { body: '#7a623b', turret: '#d9a24a', track: '#2b251e' }
  };

  /** 创建子弹对象池 */
  function poolBullets() {
    S.bullets = [];
    for (let i = 0; i < 120; i++) S.bullets.push(new Bullet());
  }

  /** 奖励并累计本局明细 */
  function reward(key, amount, x, y, label) {
    if (amount <= 0) return;
    Save.addCoins(amount);
    S.reward[key] = (S.reward[key] || 0) + amount;
    S.rewardTotal += amount;
    Floaters.add(x, y, '+' + amount + ' 金币', '#ffd166');
    if (label) UI.toast(label + ' +' + amount + ' 金币');
  }

  /** 生成子弹 */
  function spawnBullet(x, y, angle, owner) {
    for (const b of S.bullets) {
      if (!b.active) { b.spawn(x, y, angle, owner); return b; }
    }
    return null;
  }

  /** 屏幕震动 */
  function addShake(mag) {
    S.shake = Math.max(S.shake, 0.26);
    S.shakeMag = Math.max(S.shakeMag, mag);
  }

  /** 统计开火次数 */
  function recordShot() { S.shots++; Save.data.stats.shots++; }

  /** 统计命中次数 */
  function recordHit() { S.hits++; Save.data.stats.hits++; }

  /** 在指定位置生成补给箱 */
  function spawnCrate(x, y, forcedType) {
    if (S.crates.length >= CONFIG.CRATE.max) return;
    const type = forcedType || U.pick(['ammo', 'repair', 'shield']);
    S.crates.push(new Crate(x, y, type));
    Particles.pickupRing(x, y, '#ffb042');
  }

  /** 对地块施加伤害并处理金币/掉落 */
  function applyTileDamage(tx, ty, dmg, owner) {
    const res = World.damageTile(tx, ty, dmg);
    if (!res.hit) return res;
    const cx = (tx + 0.5) * CONFIG.TILE;
    const cy = (ty + 0.5) * CONFIG.TILE;
    if (res.destroyed) {
      Particles.tileDebris(cx, cy, res.type === World.T.STEEL ? '#8b9298' : '#9a8f7d', 12);
      Sfx.play('tile');
      if (owner && !owner.isAI) {
        if (res.type === World.T.STEEL) reward('steelRock', CONFIG.ECON.steelRock, cx, cy, '摧毁强石');
        else if (S.mode === 'practice' && res.type === World.T.ROCK) reward('practiceRock', CONFIG.ECON.practiceRock, cx, cy, null);
      }
      if (res.type === World.T.STEEL && Math.random() < 0.2) spawnCrate(cx, cy);
    }
    return res;
  }

  /** 爆破弹范围爆炸（伤害坦克与地块） */
  function explodeAt(x, y, shell, owner) {
    const sp = shell.splash;
    if (!sp) return;
    Particles.explosion(x, y, 0.9);
    Sfx.play('explode');
    addShake(4);
    for (const tank of S.tanks) {
      if (!tank.alive) continue;
      if (owner && tank.team === owner.team) continue;
      const d = U.dist(x, y, tank.x, tank.y);
      if (d < sp.radius) tank.takeDamage(sp.dmg * (1 - d / sp.radius));
    }
    const t0x = Math.floor((x - sp.radius) / CONFIG.TILE);
    const t1x = Math.floor((x + sp.radius) / CONFIG.TILE);
    const t0y = Math.floor((y - sp.radius) / CONFIG.TILE);
    const t1y = Math.floor((y + sp.radius) / CONFIG.TILE);
    for (let ty = t0y; ty <= t1y; ty++) {
      for (let tx = t0x; tx <= t1x; tx++) {
        const type = World.typeAt(tx, ty);
        if (type !== World.T.ROCK && type !== World.T.STEEL) continue;
        const cx = (tx + 0.5) * CONFIG.TILE, cy = (ty + 0.5) * CONFIG.TILE;
        const d = U.dist(x, y, cx, cy);
        if (d < sp.radius) applyTileDamage(tx, ty, sp.dmg * sp.terrainMult * (1 - d / sp.radius * 0.6), owner);
      }
    }
  }

  /** 子弹命中地块 */
  function bulletHitTile(bullet, tx, ty, type) {
    const bx = bullet.x, by = bullet.y;
    if (type === World.T.WALL) {
      Particles.hitSpark(bx, by, Math.atan2(bullet.vy, bullet.vx), '#cfd4d8');
      Sfx.play('wall');
    } else {
      let dmg = bullet.shell.dmg * (bullet.shell.terrainMult || 1);
      if (type === World.T.STEEL) dmg *= (bullet.shell.steelMult || 1);
      const res = applyTileDamage(tx, ty, dmg, bullet.owner);
      Particles.hitSpark(bx, by, Math.atan2(bullet.vy, bullet.vx), res.destroyed ? '#9a8f7d' : '#c9c0ad');
      Sfx.play('hit');
    }
    if (bullet.shell.splash) explodeAt(bx, by, bullet.shell, bullet.owner);
  }

  /** 子弹命中坦克 */
  function bulletHitTank(bullet, tank, hx, hy) {
    tank.lastHitBy = bullet.owner;
    tank.takeDamage(bullet.shell.dmg);
    Particles.hitSpark(hx, hy, Math.atan2(bullet.vy, bullet.vx), '#ffd166');
    Sfx.play('hit');
    if (bullet.owner && !bullet.owner.isAI) {
      recordHit();
      reward('hit', CONFIG.ECON.hit, hx, hy - 10, null);
    }
    if (bullet.shell.splash) explodeAt(hx, hy, bullet.shell, bullet.owner);
  }

  /** 坦克被击毁 */
  function onTankKilled(victim) {
    const killer = victim.lastHitBy;
    if (killer && !killer.isAI) {
      if (victim.isTarget) {
        reward('practiceTarget', CONFIG.ECON.practiceTarget, victim.x, victim.y - 16, '击毁靶车');
      } else {
        S.kills++;
        Save.data.stats.kills++;
        reward('kill', CONFIG.ECON.kill, victim.x, victim.y - 16, '击毁坦克');
      }
    }
  }

  /**
   * 构建人类玩家的控制输入
   * @param {Tank} tank 目标坦克
   * @param {number} slot 1 或 2
   */
  function humanControls(tank, slot) {
    const ctrl = { mx: 0, my: 0, turretDelta: 0, aimX: null, aimY: null, fire: false };
    if (slot === 1) {
      ctrl.mx = Input.axis('KeyA', 'KeyD');
      ctrl.my = Input.axis('KeyW', 'KeyS');
      // 单人模式允许鼠标瞄准炮台
      const mouseMode = (S.mode === 'practice' || S.mode === 'ai');
      if (mouseMode && Input.mouse.active) {
        ctrl.aimX = Input.mouse.x;
        ctrl.aimY = Input.mouse.y;
        ctrl.fire = Input.mouse.down || Input.isDown('Space');
      } else {
        ctrl.turretDelta = Input.axis('KeyQ', 'KeyE');
        ctrl.fire = Input.isDown('Space');
      }
    } else {
      ctrl.mx = Input.axis('ArrowLeft', 'ArrowRight');
      ctrl.my = Input.axis('ArrowUp', 'ArrowDown');
      ctrl.turretDelta = Input.axis('Comma', 'Period');
      ctrl.fire = Input.isDown('Enter') || Input.isDown('NumpadEnter');
    }
    return ctrl;
  }

  /** 练习靶子的游走控制 */
  function targetControls(tank) {
    const ctrl = { mx: 0, my: 0, turretDelta: 0.4, aimX: null, aimY: null, fire: false };
    tank.wander.timer -= 1 / 60;
    if (tank.wander.timer <= 0) {
      tank.wander.timer = U.rand(1.4, 3.2);
      const nx = U.clamp(tank.home.x + U.rand(-96, 96), 40, CONFIG.VIEW_W - 40);
      const ny = U.clamp(tank.home.y + U.rand(-96, 96), 40, CONFIG.VIEW_H - 40);
      if (!World.circleBlocked(nx, ny, tank.radius)) {
        tank.wander.x = nx; tank.wander.y = ny;
      }
    }
    const d = U.dist(tank.x, tank.y, tank.wander.x, tank.wander.y);
    if (d > 8) {
      const a = Math.atan2(tank.wander.y - tank.y, tank.wander.x - tank.x);
      ctrl.mx = Math.cos(a);
      ctrl.my = Math.sin(a);
      ctrl.turretDelta = 0;
    }
    return ctrl;
  }

  /** 坦克之间的圆形分离 */
  function separateTanks() {
    for (let i = 0; i < S.tanks.length; i++) {
      const a = S.tanks[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < S.tanks.length; j++) {
        const b = S.tanks[j];
        if (!b.alive) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const min = a.radius + b.radius;
        if (d > 0 && d < min) {
          const push = (min - d) / 2;
          const nx = dx / d, ny = dy / d;
          if (!World.circleBlocked(a.x - nx * push, a.y - ny * push, a.radius)) { a.x -= nx * push; a.y -= ny * push; }
          if (!World.circleBlocked(b.x + nx * push, b.y + ny * push, b.radius)) { b.x += nx * push; b.y += ny * push; }
        }
      }
    }
  }

  /** 更新补给箱 */
  function updateCrates(dt) {
    S.crateTimer -= dt;
    if (S.crateTimer <= 0) {
      S.crateTimer = CONFIG.CRATE.interval;
      if (S.crates.length < CONFIG.CRATE.max) {
        const spot = World.randomEmptyTile();
        if (spot) {
          let nearTank = false;
          for (const t of S.tanks) if (t.alive && U.dist(t.x, t.y, spot.x, spot.y) < 70) nearTank = true;
          if (!nearTank) spawnCrate(spot.x, spot.y);
        }
      }
    }
    for (let i = S.crates.length - 1; i >= 0; i--) {
      const c = S.crates[i];
      c.life -= dt;
      if (c.life <= 0) { S.crates.splice(i, 1); continue; }
      for (const t of S.tanks) {
        if (!t.alive) continue;
        if (U.dist(t.x, t.y, c.x, c.y) > CONFIG.CRATE.pickupRange + t.radius) continue;
        let used = false;
        if (c.type === 'ammo' && t.ammo < t.maxAmmo) {
          const before = t.ammo;
          t.ammo = Math.min(t.maxAmmo, t.ammo + CONFIG.CRATE.ammo);
          Floaters.add(t.x, t.y - 30, '弹药 +' + (t.ammo - before), '#ffc266');
          used = true;
        } else if (c.type === 'repair' && t.hp < t.maxHp) {
          const before = t.hp;
          t.hp = Math.min(t.maxHp, t.hp + CONFIG.CRATE.repair);
          Floaters.add(t.x, t.y - 30, '维修 +' + Math.round(t.hp - before), '#8fe06a');
          used = true;
        } else if (c.type === 'shield' && t.shield < 60) {
          t.shield = Math.min(60, t.shield + CONFIG.CRATE.shield);
          Floaters.add(t.x, t.y - 30, '护盾 +' + CONFIG.CRATE.shield, '#6ad3ff');
          used = true;
        }
        if (used) {
          Particles.pickupRing(c.x, c.y, '#8fe06a');
          Sfx.play('pickup');
          S.crates.splice(i, 1);
          break;
        }
      }
    }
  }

  /**
   * 开始一局
   * @param {string} mode practice|pvp|ai|coop
   * @param {{p1:string,p2:string}} loadout 各玩家所选弹种
   */
  function start(mode, loadout) {
    S.mode = mode;
    S.running = true;
    S.paused = false;
    S.over = false;
    S.result = null;
    S.resultShown = false;
    S.time = 0;
    S.endTimer = 0;
    S.tanks = [];
    S.brains = [];
    S.crates = [];
    S.shake = 0;
    S.shakeMag = 0;
    S.crateTimer = CONFIG.CRATE.interval;
    S.reward = {};
    S.rewardTotal = 0;
    S.shots = 0;
    S.hits = 0;
    S.kills = 0;
    S.rHeld = false;
    Particles.clear();
    Floaters.clear();
    poolBullets();

    const lo = loadout || { p1: 'standard', p2: 'standard' };
    const w = World.build(mode);
    const sp = w.spawns;

    // 1P
    const p1 = new Tank({
      x: sp.p1.x, y: sp.p1.y, angle: sp.p1.angle,
      team: 1, name: '1P', stats: Save.tankStats(lo.p1), palette: PALETTES.p1
    });
    S.tanks.push(p1);

    if (mode === 'pvp') {
      const st2 = Save.tankStats(lo.p2);
      S.tanks.push(new Tank({
        x: sp.ai1.x, y: sp.ai1.y, angle: sp.ai1.angle,
        team: 2, name: '2P', stats: st2, palette: PALETTES.p2
      }));
    } else if (mode === 'ai') {
      const ai = new Tank({
        x: sp.ai1.x, y: sp.ai1.y, angle: sp.ai1.angle,
        team: 2, name: 'AI-1', isAI: true, palette: PALETTES.ai,
        stats: { maxHp: 100, maxAmmo: 60, speedMul: 1, reloadMul: 1, shell: 'standard' }
      });
      S.tanks.push(ai);
      S.brains.push(new AIBrain(ai));
    } else if (mode === 'coop') {
      const st2 = Save.tankStats(lo.p2);
      S.tanks.push(new Tank({
        x: sp.p2.x, y: sp.p2.y, angle: sp.p2.angle,
        team: 1, name: '2P', stats: st2, palette: PALETTES.p2
      }));
      const aiA = new Tank({
        x: sp.ai1.x, y: sp.ai1.y, angle: sp.ai1.angle,
        team: 2, name: 'AI-1', isAI: true, palette: PALETTES.ai,
        stats: { maxHp: 100, maxAmmo: 60, speedMul: 1, reloadMul: 1, shell: 'standard' }
      });
      const aiB = new Tank({
        x: sp.ai2.x, y: sp.ai2.y, angle: sp.ai2.angle,
        team: 2, name: 'AI-2', isAI: true, palette: PALETTES.ai,
        stats: { maxHp: 100, maxAmmo: 60, speedMul: 1, reloadMul: 1, shell: 'standard' }
      });
      S.tanks.push(aiA, aiB);
      S.brains.push(new AIBrain(aiA), new AIBrain(aiB));
    } else if (mode === 'practice') {
      for (let i = 0; i < w.targets.length; i++) {
        const ts = w.targets[i];
        S.tanks.push(new Tank({
          x: ts.x, y: ts.y, angle: Math.PI,
          team: 2, name: '靶 ' + (i + 1), isTarget: true, palette: PALETTES.target,
          stats: { maxHp: 60, maxAmmo: 0, speedMul: 0.8, reloadMul: 1, shell: 'standard' }
        }));
      }
    }

    UI.enterGame(mode);
  }

  /** 结束当前对局并回到菜单 */
  function stop() {
    S.running = false;
    S.paused = false;
    Save.persist();
  }

  /** 暂停/继续 */
  function setPaused(p) {
    S.paused = !!p && S.running && !S.over;
  }

  /** 重新开始当前对局（沿用当前弹种选择） */
  function restart() {
    if (!S.mode) return;
    const lo = { p1: Save.data.loadout.p1, p2: Save.data.loadout.p2 };
    start(S.mode, lo);
  }

  /** 判定胜负 */
  function evaluateEnd() {
    if (S.over || S.mode === 'practice') return;
    const alive1 = S.tanks.filter(t => t.team === 1 && !t.isTarget && t.alive).length;
    const alive2 = S.tanks.filter(t => t.team === 2 && !t.isTarget && t.alive).length;
    if (S.mode === 'pvp') {
      if (alive1 === 0 && alive2 === 0) finish('draw');
      else if (alive1 === 0) finish('lose');
      else if (alive2 === 0) finish('win');
    } else {
      if (alive2 === 0) finish('win');
      else if (alive1 === 0) finish('lose');
    }
  }

  /** 结算：发金币并展示结果 */
  function finish(result) {
    if (S.over) return;
    S.over = true;
    S.result = result;
    S.endTimer = 1.2;
    Save.recordBattle(result);
    if (result === 'win') {
      reward('win', CONFIG.ECON.win, CONFIG.VIEW_W / 2, 120, null);
      Sfx.play('win');
    } else if (result === 'lose') {
      reward('lose', CONFIG.ECON.lose, CONFIG.VIEW_W / 2, 120, null);
    }
    Save.persist();
    UI.banner(result === 'win' ? '胜 利' : (result === 'lose' ? '失 败' : '平 局'));
  }

  /**
   * 每帧更新
   * @param {number} dt 时间步长
   */
  function update(dt) {
    // 粒子与浮动文字始终推进
    Particles.update(dt);
    Floaters.update(dt);
    if (!S.running || S.paused) return;

    S.time += dt;
    if (S.shake > 0) {
      S.shake -= dt;
      S.shakeMag *= 0.9;
      if (S.shake <= 0) S.shakeMag = 0;
    }
    if (S.mode === 'practice') {
      const r = Input.isDown('KeyR');
      if (r && !S.rHeld) restart();
      S.rHeld = r;
    }

    if (!S.over) {
      // 人类玩家控制
      const p1 = S.tanks.find(t => t.name === '1P');
      const p2 = S.tanks.find(t => t.name === '2P');
      if (p1 && p1.alive) p1.update(dt, humanControls(p1, 1));
      if (p2 && p2.alive) {
        if (p2.isAI) { /* AI 由大脑驱动 */ }
        else p2.update(dt, humanControls(p2, 2));
      }
      // AI
      for (const brain of S.brains) brain.update(dt);
      // 练习靶
      for (const t of S.tanks) {
        if (t.isTarget && t.alive) t.update(dt, targetControls(t));
      }
      separateTanks();

      // 子弹
      for (const b of S.bullets) b.update(dt);

      updateCrates(dt);

      // 靶子重生
      for (const t of S.tanks) {
        if (t.isTarget && !t.alive) {
          t.respawnTimer -= dt;
          if (t.respawnTimer <= 0) t.respawn();
        }
      }
      // 练习模式下玩家阵亡也重生
      if (S.mode === 'practice') {
        for (const t of S.tanks) {
          if (!t.isTarget && !t.alive) {
            t.respawnTimer -= dt;
            if (t.respawnTimer <= 0) t.respawn();
          }
        }
      }
      // AI 目标失效时重新选目标
      for (const brain of S.brains) {
        if (!brain.target || !brain.target.alive) brain.pickTarget();
      }

      evaluateEnd();
    } else {
      // 结算后仍更新子弹/粒子，让爆炸播完
      for (const b of S.bullets) b.update(dt);
      if (S.endTimer > 0) {
        S.endTimer -= dt;
        if (S.endTimer <= 0 && !S.resultShown) {
          S.resultShown = true;
          UI.showResult(S);
        }
      }
    }

    UI.updateHUD(S);
  }

  /** 渲染一局（由主循环调用） */
  function render(ctx, time) {
    Render.drawWorldScene(ctx, S, time);
  }

  return {
    state: S, start, stop, restart, setPaused, update, render, evaluateEnd,
    spawnBullet, bulletHitTile, bulletHitTank, onTankKilled, addShake,
    recordShot, recordHit, spawnCrate, applyTileDamage, explodeAt, reward,
    get tanks() { return S.tanks; },
    get bullets() { return S.bullets; },
    get crates() { return S.crates; }
  };
})();

/* ============================ 11. 渲染 ============================ */
/**
 * 渲染模块：地形缓存、坦克、子弹、补给、粒子、暗角与菜单背景。
 */
const Render = (function () {
  let vignetteGrad = null;
  let bgGrad = null;

  /** 圆角矩形路径 */
  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /**
   * 绘制坦克（车体 + 炮塔 + 血条 + 状态）
   * @param {CanvasRenderingContext2D} ctx 上下文
   * @param {Tank} t 坦克
   * @param {number} time 全局时间（秒）
   */
  function drawTank(ctx, t, time) {
    ctx.save();
    ctx.translate(t.x, t.y);

    // 投影
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.beginPath();
    ctx.ellipse(1, 4, 16, 13, 0, 0, Math.PI * 2);
    ctx.fill();

    // 车体
    ctx.save();
    ctx.rotate(t.angle);
    ctx.fillStyle = t.palette.track;
    ctx.fillRect(-14, -13, 28, 6);
    ctx.fillRect(-14, 7, 28, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    const off = ((t.tread % 8) + 8) % 8;
    for (let i = -14 + off; i < 14; i += 8) {
      ctx.fillRect(i, -13, 3, 6);
      ctx.fillRect(i, 7, 3, 6);
    }
    ctx.fillStyle = t.palette.body;
    roundRect(ctx, -12, -8, 25, 16, 3);
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(-8, -6, 15, 3);
    ctx.restore();

    // 炮塔（独立角度）
    ctx.save();
    ctx.rotate(t.turretAngle);
    ctx.fillStyle = '#20241c';
    ctx.fillRect(4, -3, 18, 6);
    ctx.fillStyle = t.palette.turret;
    ctx.fillRect(13, -3.6, 4, 7.2);
    ctx.beginPath();
    ctx.arc(0, 0, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = t.palette.turret;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-2, -2.5, 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,255,255,0.24)';
    ctx.fill();
    if (t.muzzle > 0) {
      ctx.globalAlpha = t.muzzle / 0.09;
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(23, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 护盾
    if (t.shield > 0 || t.spawnShield > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(106,211,255,' + (0.38 + 0.22 * Math.sin(time * 6)).toFixed(3) + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 受击白闪
    if (t.hitFlash > 0) {
      ctx.globalAlpha = (t.hitFlash / 0.14) * 0.5;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // 血条
    const w = 34, h = 4;
    const bx = t.x - w / 2, by = t.y - 28;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
    ctx.fillStyle = t.team === 1 ? '#7fd06a' : '#ff6a5a';
    ctx.fillRect(bx, by, w * t.hpRatio, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - 0.5, by - 0.5, w + 1, h + 1);
  }

  /** 绘制所有子弹（带拖尾） */
  function drawBullets(ctx, bullets) {
    ctx.save();
    for (const b of bullets) {
      if (!b.active) continue;
      const len = Math.hypot(b.vx, b.vy) || 1;
      const tx = b.x - b.vx / len * 14;
      const ty = b.y - b.vy / len * 14;
      ctx.strokeStyle = b.shell.color;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = b.shell.radius * 2.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = Math.max(1.5, b.shell.radius);
      ctx.beginPath();
      ctx.moveTo(b.x - b.vx / len * 5, b.y - b.vy / len * 5);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.fillStyle = '#fff8e6';
      ctx.beginPath();
      ctx.arc(b.x, b.y, Math.max(1.5, b.shell.radius * 0.62), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /** 绘制补给箱 */
  function drawCrate(ctx, c, time) {
    const bob = Math.sin(time * 3 + c.phase) * 1.8;
    const s = 20;
    ctx.save();
    ctx.translate(c.x, c.y + bob);
    if (c.life < 4) ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(time * 8));
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, -s / 2 + 1, -s / 2 + 3, s, s, 4);
    ctx.fill();
    ctx.fillStyle = '#232a1c';
    roundRect(ctx, -s / 2, -s / 2, s, s, 4);
    ctx.fill();
    ctx.strokeStyle = '#ffb042';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const color = c.type === 'ammo' ? '#ffc266' : (c.type === 'repair' ? '#8fe06a' : '#6ad3ff');
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2;
    if (c.type === 'ammo') {
      for (let i = -4; i <= 4; i += 4) ctx.fillRect(i - 1, -4, 2, 8);
    } else if (c.type === 'repair') {
      ctx.fillRect(-1.5, -6, 3, 12);
      ctx.fillRect(-6, -1.5, 12, 3);
    } else {
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(5, -2);
      ctx.lineTo(5, 3);
      ctx.lineTo(0, 7);
      ctx.lineTo(-5, 3);
      ctx.lineTo(-5, -2);
      ctx.closePath();
      ctx.stroke();
    }
    ctx.restore();
  }

  /** 暗角（缓存的径向渐变） */
  function drawVignette(ctx) {
    if (!vignetteGrad) {
      vignetteGrad = ctx.createRadialGradient(
        CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2, CONFIG.VIEW_H * 0.32,
        CONFIG.VIEW_W / 2, CONFIG.VIEW_H / 2, CONFIG.VIEW_H * 0.85
      );
      vignetteGrad.addColorStop(0, 'rgba(0,0,0,0)');
      vignetteGrad.addColorStop(1, 'rgba(0,0,0,0.42)');
    }
    ctx.fillStyle = vignetteGrad;
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);
  }

  /**
   * 绘制全部场景
   * @param {CanvasRenderingContext2D} ctx 上下文
   * @param {object} S 对局状态
   * @param {number} time 时间（秒）
   */
  function drawWorldScene(ctx, S, time) {
    ctx.save();
    if (S.shake > 0 && S.shakeMag > 0) {
      const m = S.shakeMag * (S.shake / 0.26);
      ctx.translate(U.rand(-m, m), U.rand(-m, m));
    }
    World.render(ctx);
    World.renderWaterShimmer(ctx, time);
    for (const c of S.crates) drawCrate(ctx, c, time);
    for (const t of S.tanks) {
      if (t.alive) drawTank(ctx, t, time);
    }
    drawBullets(ctx, S.bullets);
    Particles.render(ctx);
    Floaters.render(ctx);
    ctx.restore();
    drawVignette(ctx);
  }

  /** 主菜单背景：渐变 + 滚动网格 + 漂移光点 */
  function drawBackdrop(ctx, time) {
    if (!bgGrad) {
      bgGrad = ctx.createLinearGradient(0, 0, 0, CONFIG.VIEW_H);
      bgGrad.addColorStop(0, '#262d1c');
      bgGrad.addColorStop(1, '#11150d');
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, CONFIG.VIEW_W, CONFIG.VIEW_H);

    // 滚动网格
    const step = 64;
    const off = (time * 18) % step;
    ctx.strokeStyle = 'rgba(255,255,255,0.035)';
    ctx.lineWidth = 1;
    for (let x = -step; x < CONFIG.VIEW_W + step; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, CONFIG.VIEW_H);
      ctx.stroke();
    }
    for (let y = -step + off; y < CONFIG.VIEW_H + step; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(CONFIG.VIEW_W, y);
      ctx.stroke();
    }
    // 漂移光斑
    for (let i = 0; i < 14; i++) {
      const px = (i * 173 + time * (12 + i % 5 * 4)) % (CONFIG.VIEW_W + 120) - 60;
      const py = (i * 97 + Math.sin(time * 0.6 + i) * 40 + 60) % CONFIG.VIEW_H;
      ctx.fillStyle = 'rgba(255, 176, 66,' + (0.03 + (i % 3) * 0.012) + ')';
      ctx.beginPath();
      ctx.arc(px, py, 20 + (i % 4) * 8, 0, Math.PI * 2);
      ctx.fill();
    }
    drawVignette(ctx);
  }

  return { drawWorldScene, drawBackdrop, drawTank, drawBullets };
})();

/* ============================ 12. 界面 ============================ */
/**
 * UI 模块：菜单、商店、战斗准备、HUD、暂停与结算。
 */
const UI = (function () {
  const MODE_NAMES = { practice: '自由练习', pvp: '双人对战 PVP', ai: '人机对战', coop: '双人打 AI' };
  const REWARD_LABELS = {
    hit: '命中奖励', kill: '击毁坦克', steelRock: '摧毁强石', practiceRock: '破坏石头',
    practiceTarget: '击毁靶车', win: '胜利奖励', lose: '苦战奖励'
  };
  const OVERLAYS = ['menu', 'loadout', 'shop', 'help', 'pause', 'result', 'hud'];

  let pendingMode = null;
  let shopReturn = 'menu';
  let lastHud = 0;
  let bannerTimer = null;

  /** 按 id 取元素 */
  const $ = (id) => document.getElementById(id);

  /** 隐藏全部界面层 */
  function hideAll() {
    for (const id of OVERLAYS) {
      const node = $(id);
      if (node) node.classList.add('hidden');
    }
  }

  /** 弹出提示 */
  function toast(msg) {
    const box = $('toast');
    if (!box) return;
    const item = document.createElement('div');
    item.className = 'toast-item';
    item.textContent = msg;
    box.appendChild(item);
    setTimeout(() => { if (item.parentNode) item.parentNode.removeChild(item); }, 2200);
  }

  /** 秒数格式化为 mm:ss */
  function fmtTime(t) {
    const s = Math.max(0, Math.floor(t));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  /** 刷新所有金币显示 */
  function refreshCoins() {
    const coins = Save.data.coins;
    if ($('menu-coins')) $('menu-coins').textContent = coins;
    if ($('shop-coins')) $('shop-coins').textContent = coins;
  }

  /** 顶部横幅提示 */
  function banner(text) {
    const node = $('hud-banner');
    if (!node) return;
    node.textContent = text;
    node.style.opacity = '1';
    if (bannerTimer) clearTimeout(bannerTimer);
    bannerTimer = setTimeout(() => { node.style.opacity = '0'; }, 1300);
  }

  /* ---------------- 主菜单 ---------------- */
  /** 返回主菜单 */
  function showMenu() {
    Game.stop();
    hideAll();
    $('menu').classList.remove('hidden');
    refreshCoins();
    Input.reset();
  }

  /* ---------------- 战斗准备 ---------------- */
  /**
   * 显示战斗准备层
   * @param {string} mode 模式 id
   */
  function showLoadout(mode) {
    pendingMode = mode;
    hideAll();
    $('loadout').classList.remove('hidden');
    $('loadout-title').textContent = MODE_NAMES[mode] + ' · 战斗准备';
    $('loadout-sub').textContent = mode === 'coop'
      ? '1P 与 2P 各自选择弹种；同队子弹可穿过队友'
      : '选择弹种与查看升级后的属性';
    buildLoadout();
  }

  /** 构建准备层内容 */
  function buildLoadout() {
    const mode = pendingMode;
    const hasP2 = (mode === 'pvp' || mode === 'coop');
    const grid = $('loadout-grid');
    grid.className = 'loadout-grid' + (hasP2 ? '' : ' solo');
    $('loadout-p2').classList.toggle('hidden', !hasP2);
    buildSlot('p1', '1P', mode);
    if (hasP2) buildSlot('p2', '2P', mode);
  }

  /**
   * 构建单个玩家的弹种/属性面板
   * @param {string} slot p1|p2
   * @param {string} label 显示名
   */
  function buildSlot(slot, label) {
    const col = $('loadout-' + slot);
    col.innerHTML = '';
    const selected = Save.data.loadout[slot];
    const st = Save.tankStats(selected);
    const sh = CONFIG.SHELLS[selected];

    const h = document.createElement('h4');
    h.textContent = label;
    col.appendChild(h);

    const rows = [
      ['最大血量', Math.round(st.maxHp)],
      ['弹药上限', st.maxAmmo + ' 发'],
      ['移动速度', Math.round(CONFIG.TANK.speed * st.speedMul) + ' px/s'],
      ['装填时间', Math.max(0.45, sh.reload * st.reloadMul).toFixed(2) + ' s'],
      ['单发伤害', sh.dmg + (sh.splash ? '（溅射 ' + sh.splash.dmg + '）' : '')]
    ];
    for (const r of rows) {
      const line = document.createElement('div');
      line.className = 'stat-line';
      line.innerHTML = '<span>' + r[0] + '</span><b>' + r[1] + '</b>';
      col.appendChild(line);
    }

    const tip = document.createElement('div');
    tip.className = 'panel-sub';
    tip.style.margin = '12px 0 0';
    tip.textContent = '选择弹种（商店可解锁更多）';
    col.appendChild(tip);

    for (const id of CONFIG.SHELL_ORDER) {
      const def = CONFIG.SHELLS[id];
      const unlocked = !!Save.data.shells[id];
      const opt = document.createElement('div');
      opt.className = 'shell-opt' + (selected === id ? ' sel' : '') + (unlocked ? '' : ' locked');
      opt.innerHTML = '<span class="dot" style="background:' + def.color + '"></span>' +
        '<span>' + def.name + '</span>' +
        '<span class="desc">' + (unlocked ? def.desc : '未解锁 · ' + CONFIG.SHELL_PRICES[id] + '金币') + '</span>';
      opt.addEventListener('click', () => {
        if (!unlocked) {
          Sfx.play('fail');
          toast('该弹种未解锁，已打开商店');
          shopReturn = 'loadout';
          openShop('shells');
          return;
        }
        Save.setLoadout(slot, id);
        Sfx.play('ui');
        buildLoadout();
      });
      col.appendChild(opt);
    }
  }

  /* ---------------- 商店 ---------------- */
  /**
   * 打开商店
   * @param {string} tab upgrades|shells|stats
   * @param {string} from 返回位置 menu|loadout
   */
  function openShop(tab, from) {
    if (from) shopReturn = from;
    $('shop').classList.remove('hidden');
    Input.reset();
    renderShop(tab || 'upgrades');
  }

  /** 关闭商店 */
  function closeShop() {
    $('shop').classList.add('hidden');
    refreshCoins();
    if (shopReturn === 'loadout' && pendingMode) {
      buildLoadout();
      $('loadout').classList.remove('hidden');
    } else {
      $('menu').classList.remove('hidden');
    }
  }

  /**
   * 渲染商店内容
   * @param {string} tab 标签页
   */
  function renderShop(tab) {
    document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t.dataset.tab === tab));
    const body = $('shop-body');
    body.innerHTML = '';
    $('shop-coins').textContent = Save.data.coins;

    if (tab === 'upgrades') {
      const icons = { armor: '甲', ammo: '弹', engine: '引', reload: '装' };
      for (const key of CONFIG.UPGRADE_ORDER) {
        const def = CONFIG.UPGRADES[key];
        const lv = Save.data.upgrades[key];
        const price = Save.upgradePrice(key);
        const item = document.createElement('div');
        item.className = 'shop-item';
        const pips = [0, 1, 2].map(i => '<i class="' + (i < lv ? 'on' : '') + '"></i>').join('');
        item.innerHTML =
          '<div class="ico">' + icons[key] + '</div>' +
          '<div class="txt"><b>' + def.name + ' Lv.' + lv + '</b>' +
          '<small>' + def.desc + ' · 每级递增</small></div>' +
          '<div class="buy"><span class="pips">' + pips + '</span>' +
          '<span class="price' + (price === null ? ' off' : '') + '">' + (price === null ? '已满级' : price + ' 金币') + '</span>' +
          '<button class="btn" style="padding:5px 14px;font-size:12px">' + (price === null ? '满级' : '升级') + '</button></div>';
        const btn = item.querySelector('button');
        const afford = price !== null && Save.data.coins >= price;
        btn.disabled = !afford;
        btn.addEventListener('click', () => {
          if (Save.buyUpgrade(key)) {
            Sfx.play('buy');
            toast(def.name + ' 升至 Lv.' + Save.data.upgrades[key]);
            renderShop('upgrades');
            refreshCoins();
          } else {
            Sfx.play('fail');
            toast('金币不足');
          }
        });
        body.appendChild(item);
      }
    } else if (tab === 'shells') {
      for (const id of CONFIG.SHELL_ORDER) {
        const def = CONFIG.SHELLS[id];
        const unlocked = !!Save.data.shells[id];
        const price = CONFIG.SHELL_PRICES[id];
        const item = document.createElement('div');
        item.className = 'shop-item';
        const detail = id === 'he'
          ? '伤害 ' + def.dmg + ' + 溅射 ' + def.splash.dmg + ' · 弹速 ' + def.speed
          : '伤害 ' + def.dmg + ' · 弹速 ' + def.speed + (id === 'ap' ? ' · 对强石 ×2' : '');
        item.innerHTML =
          '<div class="ico" style="color:' + def.color + '">弹</div>' +
          '<div class="txt"><b>' + def.name + '</b><small>' + def.desc + '<br>' + detail + '</small></div>' +
          '<div class="buy"><span class="price' + (unlocked ? ' off' : '') + '">' +
          (unlocked ? '已解锁' : (price === 0 ? '免费' : price + ' 金币')) + '</span>' +
          '<button class="btn" style="padding:5px 14px;font-size:12px">' + (unlocked ? '已拥有' : '解锁') + '</button></div>';
        const btn = item.querySelector('button');
        btn.disabled = unlocked;
        btn.addEventListener('click', () => {
          if (Save.unlockShell(id)) {
            Sfx.play('buy');
            toast('已解锁 ' + def.name);
            renderShop('shells');
            refreshCoins();
          } else {
            Sfx.play('fail');
            toast('金币不足');
          }
        });
        body.appendChild(item);
      }
    } else {
      const st = Save.data.stats;
      const winRate = st.battles ? Math.round(st.wins / st.battles * 100) : 0;
      const acc = st.shots ? Math.round(st.hits / st.shots * 100) : 0;
      const rows = [
        ['总场次', st.battles],
        ['胜场', st.wins],
        ['胜率', winRate + '%'],
        ['击毁坦克', st.kills],
        ['命中率', acc + '%'],
        ['金币余额', Save.data.coins]
      ];
      for (const r of rows) {
        const item = document.createElement('div');
        item.className = 'shop-item';
        item.innerHTML = '<div class="txt"><b>' + r[0] + '</b></div><div class="buy"><span class="price">' + r[1] + '</span></div>';
        body.appendChild(item);
      }
      const tip = document.createElement('div');
      tip.className = 'panel-sub';
      tip.style.marginTop = '10px';
      tip.textContent = '提示：练习场击毁靶车与拆石头同样可以赚金币。';
      body.appendChild(tip);
    }
  }

  /* ---------------- 进入战斗 ---------------- */
  /**
   * 切换到战斗界面
   * @param {string} mode 模式
   */
  function enterGame(mode) {
    hideAll();
    $('hud').classList.remove('hidden');
    $('hud-mode').textContent = MODE_NAMES[mode] || '战斗';
    $('hud-hint').textContent = (mode === 'practice' || mode === 'ai')
      ? 'WASD 移动 · 鼠标瞄准 · 左键/空格开火 · Esc 暂停'
      : (mode === 'pvp'
        ? '1P: WASD+Q/E+空格 · 2P: 方向键+,/.+回车 · Esc 暂停'
        : '1P: WASD+Q/E+空格 · 2P: 方向键+,/.+回车 · Esc 暂停');
    $('hud-left').innerHTML = '';
    $('hud-right').innerHTML = '';
    $('hud-timer').textContent = '00:00';
    lastHud = 0;
    Input.reset();
    refreshCoins();
  }

  /**
   * 每帧刷新 HUD（节流到 10Hz）
   * @param {object} S 对局状态
   */
  function updateHUD(S) {
    const now = performance.now();
    if (now - lastHud < 100) return;
    lastHud = now;
    const left = $('hud-left');
    const right = $('hud-right');
    if (!left || !right) return;
    left.innerHTML = '';
    right.innerHTML = '';

    for (const t of S.tanks) {
      const ratio = t.hpRatio;
      const card = document.createElement('div');
      card.className = 'hud-card' + (t.alive ? '' : ' dead');
      const ammo = t.maxAmmo > 0 ? '弹药 ' + t.ammo + '/' + t.maxAmmo : '—';
      const shield = t.shield > 0 ? ' · 盾' + Math.round(t.shield) : '';
      card.innerHTML =
        '<div class="hud-name"><span>' + t.name + '</span><span class="sub2">' + t.shell.name + '</span></div>' +
        '<div class="bar' + (ratio < 0.3 ? ' low' : '') + '"><i style="width:' + (ratio * 100).toFixed(1) + '%"></i></div>' +
        '<div class="hud-foot"><span>HP ' + Math.ceil(t.hp) + '/' + t.maxHp + shield + '</span><span class="ammo">' + ammo + '</span></div>';
      if (t.team === 1) left.appendChild(card); else right.appendChild(card);
    }
    $('hud-timer').textContent = fmtTime(S.time);
  }

  /* ---------------- 暂停 / 结算 ---------------- */
  /** 显示或隐藏暂停层 */
  function showPause(p) {
    $('pause').classList.toggle('hidden', !p);
  }

  /**
   * 显示结算面板
   * @param {object} S 对局状态
   */
  function showResult(S) {
    const verdict = $('result-verdict');
    verdict.className = 'verdict ' + (S.result === 'win' ? 'win' : (S.result === 'lose' ? 'lose' : 'draw'));
    verdict.textContent = S.result === 'win' ? '胜 利' : (S.result === 'lose' ? '失 败' : '平 局');
    $('result-sub').textContent = MODE_NAMES[S.mode] + ' · 战斗结算';

    const ledger = $('result-ledger');
    ledger.innerHTML = '';
    const keys = Object.keys(S.reward);
    if (!keys.length) {
      const empty = document.createElement('div');
      empty.className = 'li';
      empty.innerHTML = '<span>本局未获得金币</span><b>0</b>';
      ledger.appendChild(empty);
    }
    for (const key of keys) {
      const row = document.createElement('div');
      row.className = 'li';
      row.innerHTML = '<span>' + (REWARD_LABELS[key] || key) + '</span><b>+' + S.reward[key] + '</b>';
      ledger.appendChild(row);
    }
    const total = document.createElement('div');
    total.className = 'li total';
    total.innerHTML = '<span>本局合计 / 金币余额</span><b>+' + S.rewardTotal + ' · ' + Save.data.coins + '</b>';
    ledger.appendChild(total);

    $('result').classList.remove('hidden');
    refreshCoins();
  }

  /* ---------------- 事件绑定 ---------------- */
  /** 初始化界面事件 */
  function init() {
    document.querySelectorAll('.mode-card').forEach(card => {
      card.addEventListener('click', () => {
        const mode = card.dataset.mode;
        if (mode === 'practice') {
          Game.start('practice', { p1: Save.data.loadout.p1, p2: Save.data.loadout.p2 });
        } else {
          showLoadout(mode);
        }
      });
    });

    $('btn-shop').addEventListener('click', () => { shopReturn = 'menu'; openShop('upgrades', 'menu'); });
    $('btn-help').addEventListener('click', () => { $('help').classList.remove('hidden'); });
    $('help-close').addEventListener('click', () => { $('help').classList.add('hidden'); });
    $('btn-mute').addEventListener('click', () => {
      const muted = !Save.data.settings.muted;
      Save.setMuted(muted);
      Sfx.applyVolume();
      $('btn-mute').textContent = '音效：' + (muted ? '关' : '开');
      toast(muted ? '已静音' : '已开启音效');
    });
    $('shop-close').addEventListener('click', closeShop);
    document.querySelectorAll('.tab').forEach(tab => {
      tab.addEventListener('click', () => renderShop(tab.dataset.tab));
    });
    $('loadout-back').addEventListener('click', showMenu);
    $('loadout-start').addEventListener('click', () => {
      if (!pendingMode) return;
      Game.start(pendingMode, { p1: Save.data.loadout.p1, p2: Save.data.loadout.p2 });
    });
    $('pause-resume').addEventListener('click', () => {
      Game.setPaused(false);
      showPause(false);
    });
    $('pause-restart').addEventListener('click', () => {
      showPause(false);
      Game.restart();
    });
    $('pause-quit').addEventListener('click', () => {
      showPause(false);
      showMenu();
    });
    $('result-again').addEventListener('click', () => {
      $('result').classList.add('hidden');
      Game.restart();
    });
    $('result-menu').addEventListener('click', () => {
      $('result').classList.add('hidden');
      showMenu();
    });

    // 全局按钮音效
    document.getElementById('stage').addEventListener('click', (e) => {
      if (e.target.closest('button, .mode-card, .shell-opt, .tab')) Sfx.play('ui');
    });

    // 暂停快捷键
    window.addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' && e.code !== 'KeyP') return;
      if (!Game.state.running || Game.state.over) return;
      const p = !Game.state.paused;
      Game.setPaused(p);
      showPause(p);
      Input.reset();
    });

    $('btn-mute').textContent = '音效：' + (Save.data.settings.muted ? '关' : '开');
  }

  return {
    init, showMenu, showLoadout, openShop, closeShop, enterGame,
    updateHUD, showPause, showResult, toast, banner, refreshCoins
  };
})();

/* ============================ 13. 启动 ============================ */
/** 画布与主循环 */
(function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const stage = document.getElementById('stage');

  /** 按容器尺寸与 DPR 设置画布分辨率 */
  function resize() {
    const r = stage.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    const sx = (r.width / CONFIG.VIEW_W) * dpr;
    const sy = (r.height / CONFIG.VIEW_H) * dpr;
    ctx.setTransform(sx, 0, 0, sy, 0, 0);
  }

  Input.init();
  UI.init();
  resize();
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);

  UI.showMenu();

  const STEP = 1 / 60;
  let last = performance.now();
  let acc = 0;

  /** 主循环：固定步长更新 + 逐帧渲染 */
  function frame(now) {
    let dt = (now - last) / 1000;
    last = now;
    if (!isFinite(dt) || dt < 0) dt = 0;
    dt = Math.min(dt, 0.1);
    acc += dt;

    let steps = 0;
    while (acc >= STEP && steps < 5) {
      Game.update(STEP);
      acc -= STEP;
      steps++;
    }
    if (steps >= 5) acc = 0;

    if (Game.state.running) Game.render(ctx, now / 1000);
    else Render.drawBackdrop(ctx, now / 1000);

    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
})();

