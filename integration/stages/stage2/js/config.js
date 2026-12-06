/**
 * 塔防大战 · 数值配置模块
 * 所有平衡参数、武器/炸弹/敌人数据集中在此，便于统一调整。
 */

/* ================= 网格与画布 ================= */

/**
 * 逻辑网格定义：30 列 × 18 行，每格 40 像素，画布 1200 × 720
 */
TD.GRID = {
  cols: 30,
  rows: 18,
  cell: 40,
  width: 1200,
  height: 720
};

/* ================= 武器（炮塔） ================= */

/**
 * 六种炮塔配置
 * kind 决定开火表现：bullet / shell / frost / laser / sniper / tesla
 */
TD.TOWERS = {
  gun: {
    key: 'gun',
    name: '机枪塔',
    cost: 60,
    dmg: 6,
    cd: 0.3,
    range: 3.0,
    kind: 'bullet',
    color: '#5ee7ff',
    short: '机',
    desc: '高射速单体伤害，性价比高'
  },
  cannon: {
    key: 'cannon',
    name: '加农炮',
    cost: 110,
    dmg: 24,
    cd: 1.2,
    range: 3.2,
    splash: 1.0,
    kind: 'shell',
    color: '#ffb454',
    short: '炮',
    desc: '炮弹落点范围溅射'
  },
  frost: {
    key: 'frost',
    name: '冰冻塔',
    cost: 90,
    dmg: 4,
    cd: 0.9,
    range: 2.6,
    slow: 0.45,
    slowDur: 2.0,
    kind: 'frost',
    color: '#7cc6ff',
    short: '冰',
    desc: '命中减速 45%，持续 2 秒'
  },
  laser: {
    key: 'laser',
    name: '激光塔',
    cost: 150,
    dmg: 30,
    cd: 1.4,
    range: 4.0,
    kind: 'laser',
    color: '#ff5ec4',
    short: '激',
    desc: '穿透光束，可溅射邻近目标'
  },
  sniper: {
    key: 'sniper',
    name: '狙击塔',
    cost: 170,
    dmg: 65,
    cd: 2.0,
    range: 7.0,
    kind: 'sniper',
    color: '#a0ff6a',
    short: '狙',
    desc: '超远射程，优先攻击高血量'
  },
  tesla: {
    key: 'tesla',
    name: '电塔',
    cost: 130,
    dmg: 16,
    cd: 1.0,
    range: 3.0,
    chain: 3,
    kind: 'tesla',
    color: '#c88bff',
    short: '电',
    desc: '闪电连锁 3 个目标'
  }
};

/* ================= 炸弹（手动投放） ================= */

/**
 * 三种炸弹配置
 * mode: 'click' 点击即爆 / 'place' 留场等待触发
 */
TD.BOMBS = {
  grenade: {
    key: 'grenade',
    name: '手雷',
    cost: 40,
    cd: 6,
    radius: 1.6,
    dmg: 80,
    mode: 'click',
    color: '#ff9f43',
    short: '手',
    desc: '点击位置立即爆炸'
  },
  mine: {
    key: 'mine',
    name: '地雷',
    cost: 30,
    cd: 3,
    radius: 1.0,
    dmg: 100,
    mode: 'place',
    limit: 5,
    color: '#ffd166',
    short: '雷',
    desc: '埋在地面，敌人踩中触发'
  },
  nuke: {
    key: 'nuke',
    name: '核弹',
    cost: 200,
    cd: 45,
    radius: 3.0,
    dmg: 300,
    mode: 'click',
    times: 2,
    color: '#ff4d6d',
    short: '核',
    desc: '大范围爆炸，每局最多 2 次'
  }
};

/* ================= 敌人 ================= */

/**
 * 五种敌人配置
 * speed: 每秒移动格数；armor: 护甲减伤比例；flying: 是否直飞基地
 * leak: 抵达基地造成的生命伤害；vsDamage: 对战中造成的基地伤害
 */
TD.ENEMIES = {
  grunt: {
    name: '步兵',
    hp: 60,
    speed: 0.9,
    gold: 8,
    radius: 10,
    color: '#ff6b6b',
    armor: 0,
    flying: false,
    leak: 1,
    vsDamage: 60
  },
  runner: {
    name: '疾行者',
    hp: 40,
    speed: 1.8,
    gold: 10,
    radius: 8,
    color: '#ffd166',
    armor: 0,
    flying: false,
    leak: 1,
    vsDamage: 50
  },
  tank: {
    name: '重装',
    hp: 220,
    speed: 0.55,
    gold: 22,
    radius: 14,
    color: '#8f9bb3',
    armor: 0.3,
    flying: false,
    leak: 3,
    vsDamage: 120
  },
  flyer: {
    name: '飞行器',
    hp: 50,
    speed: 1.5,
    gold: 12,
    radius: 9,
    color: '#63e6be',
    armor: 0,
    flying: true,
    leak: 2,
    vsDamage: 60
  },
  boss: {
    name: '首领',
    hp: 1200,
    speed: 0.5,
    gold: 120,
    radius: 20,
    color: '#ff4d6d',
    armor: 0.2,
    flying: false,
    boss: true,
    leak: 10,
    vsDamage: 400
  }
};

/* ================= 平衡参数 ================= */

TD.BALANCE = {
  /** 各模式初始金币 */
  gold: { wave: 300, maze: 350, vs: 500 },
  /** 经典 / 迷宫模式基地生命 */
  lives: { wave: 20, maze: 20 },
  /** 每通过一波敌人的血量成长 */
  hpScalePerWave: 0.12,
  /** 波次奖励：基数 + 每波递增值 */
  waveBonusBase: 50,
  waveBonusPerWave: 10,
  /** 每波之间的准备时间（秒） */
  prepTime: 12,
  /** 炮塔最高等级 */
  maxLevel: 2,
  /** 升级费用倍率（按当前等级递增） */
  upgradeCostMul: 1.5,
  /** 每级伤害倍率 */
  upgradeDmgMul: 1.6,
  /** 每级射程倍率 */
  upgradeRangeMul: 1.15,
  /** 售出返还比例 */
  sellRatio: 0.7,
  /** 倍速档位 */
  speeds: [1, 2, 3],

  /** 双向对战参数 */
  versus: {
    baseHp: 1000,
    /** 玩家可派兵的单位与价格 */
    units: [
      { type: 'grunt', cost: 60, name: '步兵小队' },
      { type: 'runner', cost: 70, name: '疾行突袭' },
      { type: 'tank', cost: 140, name: '重装部队' }
    ],
    aiGoldStart: 280,
    aiGoldPerSec: 10,
    aiSpawnInterval: 7,
    aiBuildInterval: 9,
    aiMaxTowers: 10,
    /** 每分钟敌方单位血量成长 */
    hpScalePerMinute: 0.3,
    aiTowerKeys: ['gun', 'cannon', 'frost', 'tesla']
  },

  /** 难度系数 */
  difficulty: {
    easy: { key: 'easy', label: '简单', goldMul: 1.3, hpMul: 0.85 },
    normal: { key: 'normal', label: '普通', goldMul: 1.0, hpMul: 1.0 },
    hard: { key: 'hard', label: '困难', goldMul: 0.85, hpMul: 1.25 }
  }
};

/* ================= 相机（视野） ================= */

/**
 * 相机参数：1× 表示适配全图，最大 4×
 * step: 按钮/快捷键的缩放步长；wheel: 滚轮每次的缩放倍率
 */
TD.CAMERA = {
  min: 1,
  max: 4,
  step: 0.25,
  wheel: 1.2
};
