/**
 * config.js —— 全局常量、颜色、键位映射、武器数据
 * 所有数值集中于此，便于统一平衡调整。
 */
window.SK = window.SK || {};

SK.CONF = {
  W: 1280,               // 逻辑画布宽度
  H: 720,                // 逻辑画布高度
  FIXED_DT: 1 / 60,      // 固定物理步长
  MAX_DT: 0.05,          // 单帧最大步长，防止卡顿穿模

  GRAVITY: 1050,         // 重力加速度 px/s²
  MOVE_SPEED: 200,       // 地面移动速度 px/s
  AIR_ACCEL: 260,        // 空中水平加速度
  JUMP_VY: -480,         // 跳跃初速度（向上为负）
  COYOTE_TIME: 0.08,     // 离地后仍可起跳的缓冲时间
  JUMP_BUFFER: 0.08,     // 落地前提前按跳的缓冲
  MAX_FALL: 950,         // 最大下落速度

  HIT_W: 18,             // 火柴人碰撞盒宽
  HIT_H: 46,             // 火柴人碰撞盒高

  TILE: 32,              // 起床战争方块边长
  RESPAWN_TIME: 3,       // 起床战争复活读秒
  SHOOTER_RESPAWN: 1.5,  // 枪战复活时间
  HP_MAX: 100,

  REGEN_DELAY: 6,        // 受伤后多久开始回血
  REGEN_RATE: 2.0        // 每秒回血量
};

SK.COLORS = {
  p1: '#e14b4b',         // 玩家一：红
  p2: '#4b8fe1',         // 玩家二：蓝
  ai: '#9b7bd4',         // AI：紫
  body: '#f2f6fb',       // 火柴人身体线条
  ink: '#0b0f14',
  gold: '#ffd166',
  danger: '#ff5c5c',
  ok: '#4bd6a1'
};

/* 键位映射：action / switch / interact / dash 为抽象动作 */
SK.PLAYER_KEYS = {
  1: {
    left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS',
    action: 'Space', switch: 'KeyQ', interact: 'KeyE', dash: 'ShiftLeft'
  },
  2: {
    left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown',
    action: 'Enter', switch: 'Comma', interact: 'Period', dash: 'Slash'
  }
};

/* 武器表：枪战模式使用 */
SK.WEAPONS = {
  pistol: {
    key: 'pistol', name: '手枪', damage: 20, pellets: 1, cooldown: 0.28,
    speed: 900, spread: 2, life: 1.1, color: '#ffe08a', recoil: 2
  },
  smg: {
    key: 'smg', name: '冲锋枪', damage: 12, pellets: 1, cooldown: 0.09,
    speed: 820, spread: 6, life: 1.1, color: '#9be3ff', recoil: 1.4
  },
  shotgun: {
    key: 'shotgun', name: '霰弹枪', damage: 8, pellets: 4, cooldown: 0.60,
    speed: 700, spread: 14, life: 0.6, color: '#ffb08a', recoil: 3
  },
  sniper: {
    key: 'sniper', name: '狙击枪', damage: 70, pellets: 1, cooldown: 0.90,
    speed: 1500, spread: 0.5, life: 1.1, color: '#c7a8ff', recoil: 4
  },
  rocket: {
    key: 'rocket', name: '火箭筒', damage: 45, pellets: 1, cooldown: 1.2,
    speed: 620, spread: 1, life: 1.6, color: '#ff8a4a', recoil: 6,
    explosive: true, explosionRadius: 80
  },
  grenade: {
    key: 'grenade', name: '手雷', damage: 60, pellets: 1, cooldown: 0.8,
    speed: 0, spread: 0, life: 0, color: '#8ab84a', recoil: 0,
    throwable: true, explosionRadius: 90
  }
};

SK.WEAPON_ORDER = ['pistol', 'smg', 'shotgun', 'sniper', 'rocket', 'grenade'];

/* 全局设置默认值（会被 localStorage 中 sk.settings 覆盖） */
SK.SETTINGS_DEFAULTS = {
  volume: 1,             // 主音量 0..1
  sfx: 1,                // 音效音量 0..1
  screenShake: true,     // 屏幕震动开关
  particles: true,       // 粒子效果开关
  quality: 'high',       // 画质 low / mid / high
  skin: 'classic',       // 当前皮肤
  fullscreen: false,     // 进入游戏时是否自动全屏
  touchControls: 'auto', // 触屏虚拟按键：auto / on / off
  keys: {                // 玩家键位（深拷贝 PLAYER_KEYS）
    1: { left: 'KeyA', right: 'KeyD', up: 'KeyW', down: 'KeyS', action: 'Space', switch: 'KeyQ', interact: 'KeyE', dash: 'ShiftLeft' },
    2: { left: 'ArrowLeft', right: 'ArrowRight', up: 'ArrowUp', down: 'ArrowDown', action: 'Enter', switch: 'Comma', interact: 'Period', dash: 'Slash' }
  }
};
