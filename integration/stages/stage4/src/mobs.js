/**
 * mobs.js
 * 方块风格生物（球形世界版）：主世界的猪/牛/羊/鸡/僵尸/村民，
 * 下界的猪灵/烈焰人/恶魂/岩浆怪，末地的末影人/潜影贝。
 * 生物沿星球径向贴地、朝向跟随局部法线，模型仍由简单立方体拼装。
 */
(function (Voxel) {
  'use strict';

  const UP = new THREE.Vector3(0, 1, 0);
  /** 群系表（按群系 mobTags 生成生物） */
  const Biomes = Voxel.Biomes;

  /** 生物属性表 */
  const DEFS = {
    pig: { name: '猪', height: 1.05, width: 0.9, health: 10, speed: 1.5, hostile: false, food: 2, kind: 'quad' },
    cow: { name: '牛', height: 1.25, width: 1.0, health: 12, speed: 1.3, hostile: false, food: 3, kind: 'quad' },
    sheep: { name: '羊', height: 1.2, width: 1.0, health: 8, speed: 1.4, hostile: false, food: 2, kind: 'quad' },
    chicken: { name: '鸡', height: 0.8, width: 0.55, health: 4, speed: 1.8, hostile: false, food: 1, kind: 'quad' },
    zombie: { name: '僵尸', height: 1.85, width: 0.62, health: 20, speed: 2.3, hostile: true, damage: 3, kind: 'humanoid' },
    villager: { name: '村民', height: 1.85, width: 0.6, health: 20, speed: 1.1, hostile: false, kind: 'humanoid' },
    piglin: { name: '猪灵', height: 1.9, width: 0.62, health: 16, speed: 1.4, hostile: false, kind: 'piglin' },
    blaze: { name: '烈焰人', height: 1.5, width: 0.7, health: 12, speed: 1.9, hostile: true, damage: 3, kind: 'blaze', flying: true, hover: 2.4, drift: true },
    ghast: { name: '恶魂', height: 2.4, width: 1.8, health: 10, speed: 1.2, hostile: true, damage: 4, kind: 'ghast', flying: true, hover: 6, drift: true },
    magma: { name: '岩浆怪', height: 0.9, width: 0.9, health: 10, speed: 1.1, hostile: true, damage: 2, kind: 'magma' },
    enderman: { name: '末影人', height: 2.7, width: 0.55, health: 22, speed: 2.6, hostile: true, damage: 4, kind: 'enderman' },
    shulker: { name: '潜影贝', height: 1.1, width: 1.0, health: 16, speed: 0, hostile: true, damage: 3, kind: 'shulker' }
  };

  /**
   * 第一批新增的 20 种生物。
   * behavior：passive 被动 / neutral 中立（被激怒才反击）/ hostile 敌对
   * tags：与群系 mobs 标签对应，用于按群系生成
   * drops：死亡掉落（物品名 + 数量），死亡时进入背包
   * aquatic / flying / hover：水中或飞行移动方式
   */
  Object.assign(DEFS, {
    rabbit: {
      name: '兔子', height: 0.55, width: 0.34, health: 4, speed: 2.2, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['rabbit'],
      drops: { name: '生兔肉', count: 1 }, food: 1
    },
    fox: {
      name: '狐狸', height: 0.75, width: 0.42, health: 10, speed: 2.0, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['fox'],
      drops: { name: '皮革', count: 1 }
    },
    wolf: {
      name: '狼', height: 0.9, width: 0.46, health: 12, speed: 2.1, hostile: false,
      behavior: 'neutral', kind: 'creature', tags: ['wolf'], damage: 3,
      drops: { name: '皮革', count: 1 }
    },
    horse: {
      name: '马', height: 1.5, width: 0.6, health: 18, speed: 2.4, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['horse'],
      drops: { name: '皮革', count: 2 }
    },
    llama: {
      name: '羊驼', height: 1.9, width: 0.55, health: 16, speed: 1.6, hostile: false,
      behavior: 'neutral', kind: 'creature', tags: ['llama'], damage: 2,
      drops: { name: '皮革', count: 2 }
    },
    panda: {
      name: '熊猫', height: 1.05, width: 0.8, health: 20, speed: 1.1, hostile: false,
      behavior: 'neutral', kind: 'creature', tags: ['panda'], damage: 2,
      drops: { name: '甜浆果', count: 1 }
    },
    parrot: {
      name: '鹦鹉', height: 0.7, width: 0.4, health: 6, speed: 1.9, hostile: false,
      behavior: 'passive', kind: 'bird', flying: true, hover: 2.4, tags: ['parrot'],
      drops: { name: '羽毛', count: 2 }
    },
    turtle: {
      name: '海龟', height: 0.6, width: 0.7, health: 14, speed: 0.9, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['turtle'],
      drops: { name: '海龟壳', count: 1 }
    },
    frog: {
      name: '青蛙', height: 0.45, width: 0.4, health: 6, speed: 1.7, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['frog'],
      drops: { name: '黏液球', count: 1 }
    },
    goat: {
      name: '山羊', height: 1.05, width: 0.5, health: 12, speed: 1.9, hostile: false,
      behavior: 'neutral', kind: 'creature', tags: ['goat'], damage: 3,
      drops: { name: '生羊肉', count: 1 }
    },
    polar_bear: {
      name: '北极熊', height: 1.6, width: 0.9, health: 24, speed: 1.5, hostile: false,
      behavior: 'neutral', kind: 'creature', tags: ['polar_bear'], damage: 5,
      drops: { name: '生鳕鱼', count: 2 }
    },
    bee: {
      name: '蜜蜂', height: 0.45, width: 0.35, health: 5, speed: 1.8, hostile: false,
      behavior: 'neutral', kind: 'bee', flying: true, hover: 1.8, tags: ['bee'], damage: 1,
      drops: { name: '蜂蜜瓶', count: 1 }
    },
    dolphin: {
      name: '海豚', height: 0.7, width: 0.42, health: 10, speed: 2.0, hostile: false,
      behavior: 'passive', kind: 'fish', aquatic: true, hover: 1.2, tags: ['dolphin'],
      drops: { name: '生鳕鱼', count: 1 }
    },
    squid: {
      name: '鱿鱼', height: 1.0, width: 0.55, health: 10, speed: 1.0, hostile: false,
      behavior: 'passive', kind: 'squid', aquatic: true, hover: 1.0, tags: ['squid'],
      drops: { name: '墨囊', count: 1 }
    },
    skeleton: {
      name: '骷髅', height: 1.85, width: 0.6, health: 20, speed: 2.0, hostile: true,
      behavior: 'hostile', kind: 'skeleton', damage: 3, tags: ['skeleton'], burnsInDay: true,
      drops: { name: '骨头', count: 2 }
    },
    creeper: {
      name: '爬行者', height: 1.7, width: 0.58, health: 20, speed: 2.1, hostile: true,
      behavior: 'hostile', kind: 'creeper', damage: 7, tags: ['hostile'],
      drops: { name: '火药', count: 1 }
    },
    spider: {
      name: '蜘蛛', height: 0.85, width: 0.9, health: 16, speed: 2.6, hostile: true,
      behavior: 'hostile', kind: 'spider', damage: 2, tags: ['hostile'],
      drops: { name: '线', count: 2 }
    },
    witch: {
      name: '女巫', height: 1.8, width: 0.6, health: 26, speed: 1.5, hostile: true,
      behavior: 'hostile', kind: 'witch', damage: 4, tags: ['hostile'],
      drops: { name: '糖', count: 2 }
    },
    slime: {
      name: '史莱姆', height: 0.8, width: 0.8, health: 12, speed: 1.4, hostile: true,
      behavior: 'hostile', kind: 'slime', damage: 2, tags: ['slime'],
      drops: { name: '黏液球', count: 2 }
    },
    husk: {
      name: '尸壳', height: 1.85, width: 0.62, health: 20, speed: 2.1, hostile: true,
      behavior: 'hostile', kind: 'husk', damage: 3, tags: ['husk'],
      drops: { name: '腐肉', count: 1 }
    },

    // ===== 第二批 20 种：水下 / 下界 / 末地 / 飞行 / 群体，补齐剩余群系标签 =====
    axolotl: {
      name: '美西螈', height: 0.4, width: 0.34, health: 8, speed: 1.2, hostile: false,
      behavior: 'passive', kind: 'creature', aquatic: true, hover: 0.8, tags: ['axolotl', 'frog'],
      drops: { name: '生鳕鱼', count: 1 }
    },
    glow_squid: {
      name: '发光鱿鱼', height: 0.8, width: 0.55, health: 8, speed: 0.9, hostile: false,
      behavior: 'passive', kind: 'squid', aquatic: true, hover: 1.0, tags: ['glow_squid', 'squid'],
      drops: { name: '墨囊', count: 1 }
    },
    guardian: {
      name: '守卫者', height: 0.9, width: 0.8, health: 16, speed: 1.6, hostile: true,
      behavior: 'hostile', kind: 'fish', aquatic: true, hover: 1.1, damage: 3, tags: ['guardian'],
      drops: { name: '海晶碎片', count: 2 }
    },
    cod: {
      name: '鳕鱼', height: 0.34, width: 0.28, health: 3, speed: 1.6, hostile: false,
      behavior: 'passive', kind: 'fish', aquatic: true, hover: 0.8, tags: ['squid'],
      drops: { name: '生鳕鱼', count: 1 }
    },
    salmon: {
      name: '鲑鱼', height: 0.38, width: 0.3, health: 4, speed: 1.8, hostile: false,
      behavior: 'passive', kind: 'fish', aquatic: true, hover: 0.8, tags: ['squid'],
      drops: { name: '生鲑鱼', count: 1 }
    },
    pufferfish: {
      name: '河豚', height: 0.5, width: 0.46, health: 4, speed: 1.0, hostile: false,
      behavior: 'passive', kind: 'fish', aquatic: true, hover: 0.8, tags: ['squid'],
      drops: { name: '生鳕鱼', count: 1 }
    },
    drowned: {
      name: '溺尸', height: 1.85, width: 0.62, health: 20, speed: 1.9, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 3, tags: ['hostile'],
      drops: { name: '腐肉', count: 2 }
    },
    phantom: {
      name: '幻翼', height: 0.7, width: 0.7, health: 14, speed: 2.4, hostile: true,
      behavior: 'hostile', kind: 'bird', flying: true, hover: 2.6, damage: 4,
      tags: ['hostile'], burnsInDay: true, drops: { name: '幻翼膜', count: 1 }
    },
    bat: {
      name: '蝙蝠', height: 0.4, width: 0.34, health: 4, speed: 1.8, hostile: false,
      behavior: 'passive', kind: 'bird', flying: true, hover: 2.2, tags: ['passive'],
      drops: { name: '皮革', count: 1 }
    },
    allay: {
      name: '悦灵', height: 0.42, width: 0.34, health: 8, speed: 2.0, hostile: false,
      behavior: 'passive', kind: 'bird', flying: true, hover: 2.4, tags: ['passive'],
      drops: { name: '羽毛', count: 2 }
    },
    cat: {
      name: '猫', height: 0.6, width: 0.4, health: 8, speed: 1.7, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['passive'],
      drops: { name: '线', count: 1 }
    },
    ocelot: {
      name: '豹猫', height: 0.62, width: 0.42, health: 8, speed: 2.0, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['ocelot'],
      drops: { name: '皮革', count: 1 }
    },
    mooshroom: {
      name: '蘑菇牛', height: 1.25, width: 1.0, health: 12, speed: 1.2, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['mooshroom'], food: 3,
      drops: { name: '皮革', count: 2 }
    },
    strider: {
      name: '炽足兽', height: 1.6, width: 0.75, health: 12, speed: 1.6, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['strider'],
      drops: { name: '线', count: 2 }
    },
    hoglin: {
      name: '猪兽', height: 1.4, width: 0.95, health: 24, speed: 1.9, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 4, tags: ['hoglin'],
      drops: { name: '生猪排', count: 2 }
    },
    zoglin: {
      name: '僵尸猪兽', height: 1.4, width: 0.95, health: 22, speed: 2.0, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 4, tags: ['hoglin'],
      drops: { name: '腐肉', count: 2 }
    },
    zombified_piglin: {
      name: '僵尸猪灵', height: 1.9, width: 0.64, health: 18, speed: 1.5, hostile: false,
      behavior: 'neutral', kind: 'creature', damage: 3, tags: ['piglin'],
      drops: { name: '金锭', count: 1 }
    },
    wither_skeleton: {
      name: '凋灵骷髅', height: 2.1, width: 0.6, health: 20, speed: 1.8, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 4, tags: ['skeleton'],
      drops: { name: '煤炭', count: 1 }
    },
    endermite: {
      name: '末影螨', height: 0.35, width: 0.5, health: 6, speed: 2.2, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 2, tags: ['endermite'],
      drops: { name: '末影珍珠', count: 1 }
    },
    snow_golem: {
      name: '雪傀儡', height: 1.7, width: 0.6, health: 8, speed: 1.1, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['polar_bear'],
      drops: { name: '雪块', count: 2 }
    },

    // ===== 第三批 26 种：结构驻守、远程、召唤、冲锋、群体、护卫与结伴 =====
    camel: {
      name: '骆驼', height: 2.0, width: 0.9, health: 24, speed: 1.5, hostile: false,
      behavior: 'passive', kind: 'creature', spawnWeight: 0.55, tags: ['husk', 'rabbit'], food: 3,
      drops: { name: '皮革', count: 2 }
    },
    donkey: {
      name: '驴', height: 1.5, width: 0.7, health: 18, speed: 1.7, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['horse'],
      drops: { name: '皮革', count: 1 }
    },
    mule: {
      name: '骡', height: 1.55, width: 0.7, health: 20, speed: 1.7, hostile: false,
      behavior: 'passive', kind: 'creature', tags: ['horse'],
      drops: { name: '皮革', count: 1 }
    },
    iron_golem: {
      name: '铁傀儡', height: 2.7, width: 1.0, health: 100, speed: 1.0, hostile: false,
      behavior: 'neutral', kind: 'creature', damage: 7, protects: true, tags: ['passive'],
      drops: { name: '铁锭', count: 2 }
    },
    sniffer: {
      name: '嗅探兽', height: 1.7, width: 1.2, health: 30, speed: 0.8, hostile: false,
      behavior: 'passive', kind: 'creature', digs: true, spawnWeight: 0.14, tags: ['passive'],
      drops: { name: '甜浆果', count: 2 }
    },
    tadpole: {
      name: '蝌蚪', height: 0.2, width: 0.2, health: 2, speed: 1.0, hostile: false,
      behavior: 'passive', kind: 'creature', aquatic: true, hover: 0.3, tags: ['frog'],
      drops: { name: '黏液球', count: 1 }
    },
    trader_llama: {
      name: '行商羊驼', height: 1.9, width: 0.55, health: 20, speed: 1.4, hostile: false,
      behavior: 'passive', kind: 'creature', follows: 'wandering_trader', tags: [],
      drops: { name: '皮革', count: 2 }
    },
    tropical_fish: {
      name: '热带鱼', height: 0.3, width: 0.26, health: 3, speed: 1.5, hostile: false,
      behavior: 'passive', kind: 'fish', aquatic: true, hover: 0.7, tags: ['squid'],
      drops: { name: '热带鱼', count: 1 }
    },
    wandering_trader: {
      name: '流浪商人', height: 1.9, width: 0.6, health: 20, speed: 1.4, hostile: false,
      behavior: 'passive', kind: 'creature', companion: 'trader_llama', spawnWeight: 0.12, tags: ['passive'],
      drops: { name: '绿宝石', count: 1 }
    },
    cave_spider: {
      name: '洞穴蜘蛛', height: 0.7, width: 0.75, health: 12, speed: 2.7, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 2, groupSpawn: 2, tags: ['hostile'],
      drops: { name: '线', count: 1 }
    },
    elder_guardian: {
      name: '远古守卫者', height: 1.5, width: 1.5, health: 60, speed: 1.0, hostile: true,
      behavior: 'hostile', kind: 'fish', aquatic: true, hover: 1.2, damage: 5,
      ranged: { range: 16, damage: 3, cd: 2.6 }, tags: ['guardian'],
      drops: { name: '海晶碎片', count: 4 }
    },
    evoker: {
      name: '唤魔者', height: 1.9, width: 0.6, health: 24, speed: 1.4, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 4, summoner: true, tags: [],
      drops: { name: '绿宝石', count: 2 }
    },
    evoker_fangs: {
      name: '唤魔者尖牙', height: 1.0, width: 0.8, health: 6, speed: 0, hostile: true,
      behavior: 'hostile', kind: 'fangs', damage: 6, fangs: true, tags: [],
      drops: { name: '骨头', count: 1 }
    },
    giant: {
      name: '巨人', height: 4.2, width: 1.4, health: 100, speed: 1.2, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 8, tags: ['hostile'],
      drops: { name: '腐肉', count: 4 }
    },
    illusioner: {
      name: '幻术师', height: 1.9, width: 0.6, health: 32, speed: 1.6, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 4, blink: true,
      ranged: { range: 20, damage: 4, cd: 2.2 }, tags: [],
      drops: { name: '绿宝石', count: 3 }
    },
    piglin_brute: {
      name: '猪灵蛮兵', height: 2.0, width: 0.65, health: 50, speed: 1.8, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 7, tags: ['piglin'],
      drops: { name: '金锭', count: 2 }
    },
    pillager: {
      name: '掠夺者', height: 1.9, width: 0.6, health: 24, speed: 1.6, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 3,
      ranged: { range: 18, damage: 4, cd: 2.0 }, tags: [],
      drops: { name: '绿宝石', count: 1 }
    },
    ravager: {
      name: '劫掠兽', height: 2.0, width: 1.1, health: 100, speed: 1.6, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 6, charger: true, tags: [],
      drops: { name: '皮革', count: 3 }
    },
    silverfish: {
      name: '蠹虫', height: 0.35, width: 0.35, health: 8, speed: 2.8, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 1, groupSpawn: 3, tags: ['hostile'],
      drops: { name: '线', count: 1 }
    },
    skeleton_horse: {
      name: '骷髅马', height: 1.5, width: 0.6, health: 15, speed: 2.6, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 4, tags: ['horse'],
      drops: { name: '骨头', count: 2 }
    },
    stray: {
      name: '流髑', height: 1.9, width: 0.6, health: 20, speed: 2.0, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 3, burnsInDay: true,
      ranged: { range: 16, damage: 3, cd: 2.4 }, tags: ['polar_bear', 'skeleton'],
      drops: { name: '骨头', count: 2 }
    },
    vex: {
      name: '恼鬼', height: 0.6, width: 0.45, health: 14, speed: 3.0, hostile: true,
      behavior: 'hostile', kind: 'bird', flying: true, hover: 2.6, damage: 4, tags: [],
      drops: { name: '线', count: 1 }
    },
    vindicator: {
      name: '卫道士', height: 1.9, width: 0.6, health: 24, speed: 2.0, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 6, tags: [],
      drops: { name: '绿宝石', count: 1 }
    },
    warden: {
      name: '监守者', height: 2.9, width: 1.0, health: 200, speed: 1.4, hostile: false,
      behavior: 'neutral', kind: 'creature', damage: 10, disturbed: true, tags: ['sculk'],
      drops: { name: '煤炭', count: 3 }
    },
    zombie_horse: {
      name: '僵尸马', height: 1.5, width: 0.6, health: 15, speed: 2.3, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 3, tags: ['husk', 'horse'],
      drops: { name: '腐肉', count: 2 }
    },
    zombie_villager: {
      name: '僵尸村民', height: 1.85, width: 0.6, health: 20, speed: 1.3, hostile: true,
      behavior: 'hostile', kind: 'creature', damage: 2, burnsInDay: true, tags: ['hostile'],
      drops: { name: '腐肉', count: 1 }
    }
  });

  /** 僵尸是原有生物，补上「白天燃烧」标记，与新增僵尸类保持一致 */
  DEFS.zombie.burnsInDay = true;

  /** 同时存在的生物上限（硬上限，避免实体堆积拖慢帧率） */
  const MAX_MOBS = 40;
  /** 野生（被动 / 中立）生物上限，低于此值才会补充生成 */
  const MAX_WILD = 18;

  /**
   * 群系 mobs 标签 → 已实现模型的生物类型。
   * 未收录的标签（守卫者、豹猫、炽足兽等）暂不生成，不会退化已有行为。
   */
  const TAG_TYPES = {
    // 第三批被动生物按权重稀疏散布（spawnWeight 见 DEFS），不让嗅探兽/流浪商人泛滥
    passive: ['pig', 'cow', 'sheep', 'chicken', 'bat', 'cat', 'allay', 'sniffer', 'wandering_trader'],
    // 群系里已有的 'sheep' 标签此前未映射，补齐后绵羊能出现在对应群系
    sheep: ['sheep'],
    rabbit: ['rabbit'], fox: ['fox'], wolf: ['wolf'],
    // 沙漠 / 热带草原的驮兽：驴与骡与马共享 horse 标签
    horse: ['horse', 'donkey', 'mule'],
    llama: ['llama'], panda: ['panda'], parrot: ['parrot'], turtle: ['turtle'],
    // 沼泽 / 水域：蝌蚪随青蛙群系生成
    frog: ['frog', 'axolotl', 'tadpole'], goat: ['goat'],
    // 雪原：流髑只在带 polar_bear（寒冷）标签的群系作为敌对生成
    polar_bear: ['polar_bear', 'snow_golem', 'stray'], bee: ['bee'],
    dolphin: ['dolphin', 'cod', 'salmon'],
    squid: ['squid', 'glow_squid', 'cod', 'salmon', 'pufferfish', 'tropical_fish'],
    guardian: ['guardian'], axolotl: ['axolotl'], glow_squid: ['glow_squid'],
    ocelot: ['ocelot'], mooshroom: ['mooshroom'], strider: ['strider'],
    hoglin: ['hoglin', 'zoglin'], endermite: ['endermite'], slime: ['slime'],
    skeleton: ['skeleton', 'wither_skeleton'],
    // 沙漠的骆驼与尸壳共用 husk 标签（被动过滤时会挑到骆驼）
    husk: ['husk', 'camel'],
    hostile: ['zombie', 'skeleton', 'creeper', 'spider', 'witch', 'drowned', 'phantom'],
    piglin: ['piglin', 'zombified_piglin'], blaze: ['blaze'], magma_cube: ['magma'], ghast: ['ghast'],
    enderman: ['enderman'], shulker: ['shulker'], wither_skeleton: ['skeleton']
  };

  /**
   * 把群系标签展开成去重后的生物类型列表
   * @param {string[]} tags 群系 mobs 标签
   * @param {boolean|null} hostile true 只要敌对，false 只要非敌对，null 全部
   * @returns {string[]} 生物类型
   */
  function typesForTags(tags, hostile) {
    const out = [];
    const seen = Object.create(null);
    (tags || []).forEach(function (tag) {
      (TAG_TYPES[tag] || []).forEach(function (type) {
        if (seen[type]) return;
        const def = DEFS[type];
        if (!def) return;
        if (hostile === true && !def.hostile) return;
        if (hostile === false && def.hostile) return;
        seen[type] = true;
        out.push(type);
      });
    });
    return out;
  }

  /**
   * 按 DEFS.spawnWeight 加权随机挑一种生物；未标注权重的按 1 计。
   * 用于让嗅探兽、流浪商人这类稀有物种自然出现但不过量。
   * @param {string[]} types 候选类型
   * @returns {string|null} 选中类型
   */
  function weightedPick(types) {
    if (!types || !types.length) return null;
    let total = 0;
    for (let i = 0; i < types.length; i++) {
      const def = DEFS[types[i]];
      total += (def && def.spawnWeight) || 1;
    }
    let roll = Math.random() * total;
    for (let i = 0; i < types.length; i++) {
      const def = DEFS[types[i]];
      roll -= (def && def.spawnWeight) || 1;
      if (roll <= 0) return types[i];
    }
    return types[types.length - 1];
  }

  /** 随机落点复用的临时向量，避免每帧分配 */
  const _tmpNormal = new THREE.Vector3(0, 1, 0);
  const _tmpEast = new THREE.Vector3(1, 0, 0);
  const _tmpNorth = new THREE.Vector3(0, 0, 1);
  const UP_Z = new THREE.Vector3(0, 0, 1);
  /** 朝向计算复用的四元数，避免每帧为每只生物新建对象 */
  const _qAlign = new THREE.Quaternion();
  const _qHeading = new THREE.Quaternion();
  const _qDig = new THREE.Quaternion();
  /** 刨地动画使用的局部 X 轴 */
  const X_AXIS = new THREE.Vector3(1, 0, 0);

  /** 远程弹道共用的细长几何体，避免每次发射新建几何 */
  const SHOT_GEOM = new THREE.BoxGeometry(0.06, 0.06, 0.3);
  /** 各远程生物弹道颜色 */
  const SHOT_COLORS = {
    pillager: 0x4a3520,
    stray: 0xdfefff,
    elder_guardian: 0x6ef0d8,
    illusioner: 0xb06ae8
  };

  /** 新增生物的外形参数（颜色与比例），由通用构建器消费 */
  const CREATURE_SPECS = {
    rabbit: { body: 0xb9a48c, head: 0xcbb79f, leg: 0x8d7a63, bw: 0.34, bh: 0.3, bd: 0.5, hw: 0.24, hh: 0.24, hd: 0.24, legH: 0.16, ears: 'long', tail: true },
    fox: { body: 0xd96a2b, head: 0xe5823f, leg: 0x8f4420, bw: 0.4, bh: 0.38, bd: 0.72, hw: 0.3, hh: 0.28, hd: 0.3, legH: 0.3, ears: 'round', tail: true, tailColor: 0xe8e2d4 },
    wolf: { body: 0x9aa0a6, head: 0xb2b8be, leg: 0x7d838a, bw: 0.46, bh: 0.44, bd: 0.8, hw: 0.34, hh: 0.32, hd: 0.34, legH: 0.36, ears: 'round', tail: true },
    horse: { body: 0x8b5a2b, head: 0x9a6733, leg: 0x6d4521, bw: 0.6, bh: 0.6, bd: 1.2, hw: 0.36, hh: 0.36, hd: 0.46, legH: 0.7, neck: true, tail: true, mane: 0x3b2a18 },
    llama: { body: 0xd8c7a8, head: 0xe3d4b8, leg: 0xb9a789, bw: 0.55, bh: 0.55, bd: 1.0, hw: 0.3, hh: 0.3, hd: 0.4, legH: 0.7, neck: true, neckH: 0.75 },
    panda: { body: 0xf2f2f2, head: 0xf7f7f7, leg: 0x2b2b2b, bw: 0.8, bh: 0.7, bd: 1.0, hw: 0.55, hh: 0.5, hd: 0.5, legH: 0.4, ears: 'round', earColor: 0x2b2b2b, patch: 0x2b2b2b },
    parrot: { body: 0xd64b3c, head: 0xe05a45, leg: 0x8a6b3a, bw: 0.36, bh: 0.34, bd: 0.52, hw: 0.24, hh: 0.24, hd: 0.24, legH: 0.16 },
    turtle: { body: 0x6f8f4f, head: 0x7fa05a, leg: 0x5d7a42, bw: 0.7, bh: 0.26, bd: 0.9, hw: 0.3, hh: 0.26, hd: 0.3, legH: 0.18, shell: 0x4f6b36 },
    frog: { body: 0x5f9c4a, head: 0x6fb056, leg: 0x4c7d3b, bw: 0.4, bh: 0.28, bd: 0.44, hw: 0.34, hh: 0.24, hd: 0.3, legH: 0.14, bigEyes: true },
    goat: { body: 0xd6d2c4, head: 0xe2ded2, leg: 0xa9a596, bw: 0.5, bh: 0.48, bd: 0.86, hw: 0.32, hh: 0.3, hd: 0.36, legH: 0.42, horns: true, beard: true },
    polar_bear: { body: 0xf0efe9, head: 0xf6f5ef, leg: 0xdcdbd2, bw: 0.9, bh: 0.8, bd: 1.3, hw: 0.5, hh: 0.46, hd: 0.5, legH: 0.55, ears: 'round' },
    bee: { body: 0xe8c53a, head: 0x2b2b2b, leg: 0x2b2b2b, bw: 0.3, bh: 0.28, bd: 0.42, hw: 0.22, hh: 0.2, hd: 0.22, legH: 0.1, wings: true },
    dolphin: { body: 0x6f97ad, head: 0x8fb2c4, leg: 0x5b7f93, bw: 0.42, bh: 0.4, bd: 1.1, hw: 0.3, hh: 0.28, hd: 0.3, legH: 0.1, fin: true },
    squid: { body: 0x4a5570, head: 0x586485, leg: 0x3d4760, bw: 0.55, bh: 0.55, bd: 0.55, hw: 0.4, hh: 0.36, hd: 0.4, legH: 0.34, tentacles: true },
    skeleton: { body: 0xd8d8d0, head: 0xe6e6de, leg: 0xc4c4bc, bw: 0.5, bh: 0.7, bd: 0.3, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.78, humanoid: true },
    husk: { body: 0xb9a06a, head: 0xc7ae76, leg: 0x9c8556, bw: 0.54, bh: 0.72, bd: 0.32, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.78, humanoid: true },
    witch: { body: 0x4b3a63, head: 0xc9a07a, leg: 0x3a2c4d, bw: 0.54, bh: 0.72, bd: 0.32, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.78, humanoid: true, hat: true },
    creeper: { body: 0x6cb84a, head: 0x7cc95a, leg: 0x5aa33c, bw: 0.55, bh: 0.9, bd: 0.4, hw: 0.45, hh: 0.45, hd: 0.45, legH: 0.36, humanoid: true, noArms: true },
    spider: { body: 0x2f2a2e, head: 0x3a3438, leg: 0x221d21, bw: 0.7, bh: 0.4, bd: 0.9, hw: 0.36, hh: 0.3, hd: 0.34, legH: 0.5, spider: true },
    slime: { body: 0x7fc45c, head: 0x7fc45c, leg: 0x6ab04a, bw: 0.8, bh: 0.8, bd: 0.8, hw: 0.6, hh: 0.6, hd: 0.6, legH: 0, slime: true },

    // 第二批外形：颜色、比例与部件开关
    axolotl: { body: 0xf2a7c3, head: 0xf7bcd2, leg: 0xe08fb0, bw: 0.3, bh: 0.22, bd: 0.5, hw: 0.26, hh: 0.22, hd: 0.26, legH: 0.1, tail: true, fin: true },
    glow_squid: { body: 0x5fe0c8, head: 0x8af4e2, leg: 0x3fc0aa, bw: 0.5, bh: 0.5, bd: 0.5, hw: 0.36, hh: 0.3, hd: 0.36, legH: 0.3, tentacles: true },
    guardian: { body: 0x5a8a7a, head: 0x6fa08e, leg: 0x4a7a6a, bw: 0.7, bh: 0.55, bd: 0.82, hw: 0.48, hh: 0.38, hd: 0.4, legH: 0.2, fin: true, spikes: true },
    cod: { body: 0x8fb0c0, head: 0xa8c4d0, leg: 0x7a9aa8, bw: 0.28, bh: 0.24, bd: 0.6, hw: 0.22, hh: 0.2, hd: 0.22, legH: 0.06, fin: true },
    salmon: { body: 0xd07060, head: 0xe08a7a, leg: 0xb05a4a, bw: 0.3, bh: 0.26, bd: 0.66, hw: 0.24, hh: 0.22, hd: 0.24, legH: 0.06, fin: true },
    pufferfish: { body: 0xe8c243, head: 0xf0d060, leg: 0xd0a830, bw: 0.44, bh: 0.44, bd: 0.44, hw: 0.3, hh: 0.26, hd: 0.3, legH: 0.04, fin: true, spikes: true },
    drowned: { body: 0x4f8a86, head: 0x5fa39c, leg: 0x3f7470, bw: 0.54, bh: 0.72, bd: 0.32, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.78, humanoid: true },
    phantom: { body: 0x2c3a4a, head: 0x3a4a5e, leg: 0x22303e, bw: 0.5, bh: 0.35, bd: 0.8, hw: 0.3, hh: 0.26, hd: 0.3, legH: 0.1, bigWings: true },
    bat: { body: 0x3a3038, head: 0x463a44, leg: 0x2a2228, bw: 0.3, bh: 0.24, bd: 0.4, hw: 0.22, hh: 0.2, hd: 0.22, legH: 0.06, bigWings: true },
    allay: { body: 0x5fa8d8, head: 0x7fc0e8, leg: 0x4a90c0, bw: 0.3, bh: 0.28, bd: 0.34, hw: 0.2, hh: 0.18, hd: 0.2, legH: 0.1, bigWings: true },
    cat: { body: 0xd8b878, head: 0xe4c88e, leg: 0xb89a5e, bw: 0.36, bh: 0.3, bd: 0.6, hw: 0.28, hh: 0.26, hd: 0.26, legH: 0.24, ears: 'round', tail: true },
    ocelot: { body: 0xe8c050, head: 0xf0d070, leg: 0xc8a03a, bw: 0.38, bh: 0.32, bd: 0.64, hw: 0.28, hh: 0.26, hd: 0.26, legH: 0.24, ears: 'round', tail: true },
    mooshroom: { body: 0xa85a4a, head: 0xb86a5a, leg: 0x8a4a3a, bw: 0.86, bh: 0.66, bd: 1.24, hw: 0.54, hh: 0.5, hd: 0.46, legH: 0.23, mushroom: true },
    strider: { body: 0xc04a3a, head: 0xd05a4a, leg: 0x8a2a22, bw: 0.7, bh: 0.5, bd: 0.9, hw: 0.34, hh: 0.3, hd: 0.34, legH: 0.8, tail: true },
    hoglin: { body: 0x8a5a4a, head: 0x9a6a56, leg: 0x6a4034, bw: 0.8, bh: 0.7, bd: 1.1, hw: 0.55, hh: 0.45, hd: 0.45, legH: 0.45, tusks: true, mane: 0x5a3a2a },
    zoglin: { body: 0x7a9a6a, head: 0x8aaa76, leg: 0x5f7f52, bw: 0.8, bh: 0.7, bd: 1.1, hw: 0.55, hh: 0.45, hd: 0.45, legH: 0.45, tusks: true, mane: 0x4f6f42 },
    zombified_piglin: { body: 0x4a7a5a, head: 0x5f9a6a, leg: 0x3f6a4a, bw: 0.56, bh: 0.74, bd: 0.34, hw: 0.44, hh: 0.42, hd: 0.44, legH: 0.8, humanoid: true, snout: true },
    wither_skeleton: { body: 0x2a2a2a, head: 0x3a3a3a, leg: 0x222222, bw: 0.5, bh: 0.74, bd: 0.3, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.82, humanoid: true, ribs: 0x4a4a4a },
    endermite: { body: 0x8a5a9a, head: 0x9a6aaa, leg: 0x6a4a7a, bw: 0.5, bh: 0.26, bd: 0.6, hw: 0.3, hh: 0.22, hd: 0.26, legH: 0.1, spider: true },
    snow_golem: { body: 0xeef4f8, head: 0x8aa0ac, leg: 0xdce6ec, bw: 0.55, bh: 0.62, bd: 0.45, hw: 0.4, hh: 0.4, hd: 0.4, legH: 0.5, humanoid: true, pumpkin: true },

    // 第三批外形
    camel: { body: 0xd8b06a, head: 0xe2bd7a, leg: 0xb8934f, bw: 0.85, bh: 0.65, bd: 1.5, hw: 0.38, hh: 0.34, hd: 0.42, legH: 0.95, neck: true, neckH: 0.6, hump: true, tail: true, ears: 'round' },
    donkey: { body: 0x9a9188, head: 0xa8a096, leg: 0x7a726a, bw: 0.62, bh: 0.55, bd: 1.05, hw: 0.32, hh: 0.3, hd: 0.34, legH: 0.7, neck: true, neckH: 0.5, ears: 'long', tail: true },
    mule: { body: 0x7a6250, head: 0x8a705c, leg: 0x5f4a3c, bw: 0.62, bh: 0.55, bd: 1.05, hw: 0.32, hh: 0.3, hd: 0.34, legH: 0.72, neck: true, neckH: 0.5, ears: 'long', tail: true },
    iron_golem: { body: 0xd8d8d0, head: 0xe2e2da, leg: 0xb0b0a8, bw: 0.9, bh: 1.2, bd: 0.7, hw: 0.55, hh: 0.55, hd: 0.55, legH: 1.05, humanoid: true, nose: true },
    sniffer: { body: 0xb8b07a, head: 0xc8c08a, leg: 0x8a8458, bw: 1.1, bh: 0.85, bd: 1.8, hw: 0.5, hh: 0.42, hd: 0.5, legH: 0.5, longSnout: true, ears: 'round' },
    tadpole: { body: 0x4a5a6a, head: 0x5a6a7a, leg: 0x3a4a5a, bw: 0.18, bh: 0.18, bd: 0.3, hw: 0.2, hh: 0.18, hd: 0.2, legH: 0.02, tail: true },
    trader_llama: { body: 0x8a6a4a, head: 0x9a7a5a, leg: 0x6a4a32, bw: 0.55, bh: 0.55, bd: 1.0, hw: 0.3, hh: 0.3, hd: 0.4, legH: 0.7, neck: true, neckH: 0.75, decor: 0x3a6ac0 },
    tropical_fish: { body: 0xf08a2a, head: 0xf8a84a, leg: 0xd06a1a, bw: 0.26, bh: 0.22, bd: 0.5, hw: 0.2, hh: 0.18, hd: 0.2, legH: 0.04, fin: true, stripe: 0x2a6ac0 },
    wandering_trader: { body: 0x3a6ac0, head: 0xc9a07a, leg: 0x2a4a8a, bw: 0.56, bh: 0.74, bd: 0.34, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.8, humanoid: true, nose: true },
    cave_spider: { body: 0x2a3a4a, head: 0x344a5e, leg: 0x1f2c38, bw: 0.7, bh: 0.3, bd: 0.75, hw: 0.34, hh: 0.26, hd: 0.3, legH: 0.12, spider: true },
    elder_guardian: { body: 0x8aa89a, head: 0x9ab8a8, leg: 0x6a8a7a, bw: 1.5, bh: 1.1, bd: 1.6, hw: 0.8, hh: 0.6, hd: 0.65, legH: 0.3, spikes: true, fin: true },
    evoker: { body: 0x6a6a7a, head: 0xc9a07a, leg: 0x3a3a4a, bw: 0.54, bh: 0.74, bd: 0.32, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.8, humanoid: true, hat: true, hatColor: 0x4a4a5e, nose: true },
    giant: { body: 0x5a7a4a, head: 0x6a8a56, leg: 0x3f5a34, bw: 1.3, bh: 1.8, bd: 0.8, hw: 0.9, hh: 0.9, hd: 0.9, legH: 2.1, humanoid: true },
    illusioner: { body: 0x3a4a8a, head: 0xc9a07a, leg: 0x2a3a6a, bw: 0.54, bh: 0.74, bd: 0.32, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.8, humanoid: true, hat: true, hatColor: 0x22305e, nose: true },
    piglin_brute: { body: 0x8a6a2a, head: 0xdca08a, leg: 0x6a4a1a, bw: 0.62, bh: 0.78, bd: 0.38, hw: 0.48, hh: 0.46, hd: 0.48, legH: 0.82, humanoid: true, snout: true },
    pillager: { body: 0x5a5f52, head: 0xc9a07a, leg: 0x3f443a, bw: 0.56, bh: 0.74, bd: 0.34, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.8, humanoid: true, crossbow: true },
    ravager: { body: 0x4a4f52, head: 0x5a5f62, leg: 0x353a3c, bw: 1.05, bh: 0.85, bd: 1.6, hw: 0.7, hh: 0.55, hd: 0.6, legH: 0.45, tusks: true, mane: 0x2f3436 },
    silverfish: { body: 0x9aa0a6, head: 0xaab0b6, leg: 0x7a8086, bw: 0.32, bh: 0.18, bd: 0.5, hw: 0.22, hh: 0.16, hd: 0.2, legH: 0.05, spider: true },
    skeleton_horse: { body: 0xe8e6da, head: 0xf2f0e6, leg: 0xd8d6ca, bw: 0.55, bh: 0.5, bd: 1.2, hw: 0.3, hh: 0.3, hd: 0.38, legH: 0.8, neck: true, neckH: 0.45, tail: true, eyeColor: 0x2a2a2a },
    stray: { body: 0xcfd8dc, head: 0xdde6ea, leg: 0xb8c2c6, bw: 0.5, bh: 0.74, bd: 0.3, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.82, humanoid: true, ribs: 0x8a969a },
    vex: { body: 0x9ad0e8, head: 0xb0e0f4, leg: 0x7ab0c8, bw: 0.28, bh: 0.26, bd: 0.32, hw: 0.2, hh: 0.18, hd: 0.2, legH: 0.08, bigWings: true, wing: 0xc8eef8, noBeak: true, noTail: true, eyeColor: 0x2a6a9a },
    vindicator: { body: 0x3f444a, head: 0xc9a07a, leg: 0x2f343a, bw: 0.56, bh: 0.74, bd: 0.34, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.8, humanoid: true, axe: true },
    warden: { body: 0x2f4a4a, head: 0x3a5a58, leg: 0x243a3a, bw: 1.0, bh: 1.3, bd: 0.8, hw: 0.62, hh: 0.6, hd: 0.6, legH: 1.35, humanoid: true, glowChest: true },
    zombie_horse: { body: 0x6a8a5a, head: 0x7a9a6a, leg: 0x55704a, bw: 0.55, bh: 0.5, bd: 1.2, hw: 0.3, hh: 0.3, hd: 0.38, legH: 0.8, neck: true, neckH: 0.45, tail: true, eyeColor: 0x1a2a1a },
    zombie_villager: { body: 0x5a7a4a, head: 0x6e9a5a, leg: 0x3f5a34, bw: 0.54, bh: 0.72, bd: 0.3, hw: 0.42, hh: 0.42, hd: 0.42, legH: 0.78, humanoid: true, nose: true }
  };

  /**
   * 创建受光材质
   * @param {number} color 十六进制颜色
   * @returns {THREE.MeshLambertMaterial} 材质
   */
  /** 材质缓存：同色复用，减少材质与着色器切换 */
  const _matCache = new Map();
  function lambert(color) {
    let mat = _matCache.get(color);
    if (!mat) {
      mat = new THREE.MeshLambertMaterial({ color: color });
      _matCache.set(color, mat);
    }
    return mat;
  }

  /** 方块几何缓存：相同尺寸复用，降低大量生物同时存在时的内存与创建开销 */
  const _geoCache = new Map();
  function boxGeom(w, h, d) {
    const key = w + ',' + h + ',' + d;
    let geo = _geoCache.get(key);
    if (!geo) {
      geo = new THREE.BoxGeometry(w, h, d);
      _geoCache.set(key, geo);
    }
    return geo;
  }

  /**
   * 创建一个方块部件
   * @param {number} w 宽
   * @param {number} h 高
   * @param {number} d 深
   * @param {number} color 颜色
   * @param {number} x 局部 x
   * @param {number} y 局部 y
   * @param {number} z 局部 z
   * @returns {THREE.Mesh} 方块网格
   */
  function part(w, h, d, color, x, y, z) {
    const mesh = new THREE.Mesh(boxGeom(w, h, d), lambert(color));
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    return mesh;
  }

  /**
   * 创建眼睛（贴在面部 -Z 方向）
   * @param {number} y 眼睛高度
   * @param {number} z 面部 z
   * @param {number} spread 两眼间距的一半
   * @param {number} [color] 眼睛颜色
   * @returns {THREE.Group} 眼睛组
   */
  function eyes(y, z, spread, color) {
    const group = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: color || 0x11161a });
    [-spread, spread].forEach(function (x) {
      const eye = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.03), mat);
      eye.position.set(x, y, z);
      group.add(eye);
    });
    return group;
  }

  /**
   * 构建四足动物模型（猪/牛/羊/鸡）
   * @param {string} type 生物类型
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildQuad(type) {
    const group = new THREE.Group();
    const legs = [];

    if (type === 'pig') {
      group.add(part(0.78, 0.58, 1.1, 0xf0a7b4, 0, 0.62, 0));
      group.add(part(0.52, 0.48, 0.44, 0xf0a7b4, 0, 0.72, -0.72));
      group.add(part(0.32, 0.2, 0.12, 0xe08c9c, 0, 0.64, -0.97));
      group.add(eyes(0.78, -0.94, 0.13));
      group.add(part(0.1, 0.1, 0.16, 0xe08c9c, 0, 0.74, 0.58));
      [[-0.26, -0.36], [0.26, -0.36], [-0.26, 0.36], [0.26, 0.36]].forEach(function (p) {
        const leg = part(0.16, 0.42, 0.16, 0xe08c9c, p[0], 0.21, p[1]);
        group.add(leg);
        legs.push(leg);
      });
    } else if (type === 'cow') {
      group.add(part(0.86, 0.66, 1.24, 0xf2efe6, 0, 0.78, 0));
      group.add(part(0.9, 0.34, 0.4, 0x2c2f33, 0, 0.82, 0.12));
      group.add(part(0.9, 0.3, 0.3, 0x2c2f33, 0, 0.66, -0.36));
      group.add(part(0.54, 0.5, 0.46, 0xf2efe6, 0, 0.92, -0.82));
      group.add(part(0.34, 0.22, 0.1, 0xd9b9a2, 0, 0.84, -1.06));
      group.add(eyes(0.98, -1.04, 0.14));
      [[-0.28, -0.42], [0.28, -0.42], [-0.28, 0.42], [0.28, 0.42]].forEach(function (p) {
        const leg = part(0.17, 0.46, 0.17, 0xe6e2d6, p[0], 0.23, p[1]);
        group.add(leg);
        legs.push(leg);
      });
    } else if (type === 'sheep') {
      group.add(part(0.94, 0.78, 1.08, 0xf4f1e8, 0, 0.8, 0));
      group.add(part(0.5, 0.46, 0.46, 0xd9c9ae, 0, 0.88, -0.68));
      group.add(eyes(0.94, -0.9, 0.12));
      [[-0.28, -0.34], [0.28, -0.34], [-0.28, 0.34], [0.28, 0.34]].forEach(function (p) {
        const leg = part(0.17, 0.44, 0.17, 0xd9c9ae, p[0], 0.22, p[1]);
        group.add(leg);
        legs.push(leg);
      });
    } else {
      group.add(part(0.4, 0.38, 0.5, 0xf7f4ea, 0, 0.44, 0));
      group.add(part(0.26, 0.3, 0.26, 0xf7f4ea, 0, 0.7, -0.24));
      group.add(part(0.12, 0.08, 0.14, 0xf2b23c, 0, 0.66, -0.42));
      group.add(part(0.1, 0.12, 0.1, 0xd64b3c, 0, 0.88, -0.3));
      group.add(eyes(0.76, -0.38, 0.08));
      [[-0.11, 0], [0.11, 0]].forEach(function (p) {
        const leg = part(0.07, 0.26, 0.07, 0xe8a53a, p[0], 0.13, p[1]);
        group.add(leg);
        legs.push(leg);
      });
    }
    return { group: group, legs: legs, arms: [] };
  }

  /**
   * 构建人形生物模型（僵尸/村民）
   * @param {string} type 生物类型
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildHumanoid(type) {
    const group = new THREE.Group();
    const legs = [];
    const arms = [];
    const isZombie = type === 'zombie';
    const skin = isZombie ? 0x6e9a5a : 0xc9a07a;
    const cloth = isZombie ? 0x3f5c72 : 0x7a5233;
    const legColor = isZombie ? 0x2f4457 : 0x5b3d27;

    [[-0.14, 0], [0.14, 0]].forEach(function (p) {
      const leg = part(0.2, 0.78, 0.22, legColor, p[0], 0.39, p[1]);
      group.add(leg);
      legs.push(leg);
    });
    group.add(part(0.54, 0.72, 0.32, cloth, 0, 1.1, 0));
    [[-0.37, 0], [0.37, 0]].forEach(function (p) {
      const arm = part(0.15, 0.66, 0.17, isZombie ? skin : cloth, p[0], 1.12, 0);
      group.add(arm);
      arms.push(arm);
    });
    group.add(part(0.42, 0.42, 0.42, skin, 0, 1.66, 0));
    group.add(eyes(1.7, -0.23, 0.1));
    if (isZombie) {
      arms.forEach(function (arm) { arm.rotation.x = -1.25; });
    } else {
      group.add(part(0.13, 0.16, 0.14, 0xb98a63, 0, 1.62, -0.26));
      group.add(part(0.4, 0.3, 0.06, 0x5a3a22, 0, 0.92, -0.19));
    }
    return { group: group, legs: legs, arms: arms };
  }

  /**
   * 构建下界 / 末地生物模型
   * @param {string} type 生物类型
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildSpecial(type) {
    const group = new THREE.Group();
    const legs = [];
    const arms = [];

    if (type === 'piglin') {
      [[-0.14, 0], [0.14, 0]].forEach(function (p) {
        const leg = part(0.2, 0.8, 0.22, 0x4b3a2a, p[0], 0.4, 0);
        group.add(leg);
        legs.push(leg);
      });
      group.add(part(0.56, 0.74, 0.34, 0xc9a227, 0, 1.12, 0));
      [[-0.38, 0], [0.38, 0]].forEach(function (p) {
        const arm = part(0.16, 0.68, 0.18, 0xdc9a86, p[0], 1.14, 0);
        group.add(arm);
        arms.push(arm);
      });
      group.add(part(0.46, 0.44, 0.46, 0xdc9a86, 0, 1.72, 0));
      group.add(part(0.22, 0.16, 0.16, 0xb87363, 0, 1.62, -0.28));
      group.add(part(0.14, 0.14, 0.1, 0xdc9a86, -0.28, 1.9, 0));
      group.add(part(0.14, 0.14, 0.1, 0xdc9a86, 0.28, 1.9, 0));
      group.add(eyes(1.78, -0.24, 0.11));
      group.add(part(0.1, 0.1, 0.26, 0x2a2620, 0.34, 0.95, 0.16)); // 金剑
    } else if (type === 'blaze') {
      group.add(part(0.62, 0.62, 0.62, 0xf2c94c, 0, 1.0, 0));
      group.add(eyes(1.06, -0.32, 0.13, 0x2b1a06));
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * Math.PI * 2;
        const rod = part(0.1, 0.62, 0.1, 0xffb03a,
          Math.cos(angle) * 0.44, 1.0, Math.sin(angle) * 0.44);
        group.add(rod);
      }
      group.add(part(0.14, 0.5, 0.14, 0xffb03a, 0, 0.55, 0));
      group.add(part(0.14, 0.42, 0.14, 0xffb03a, 0, 1.5, 0));
    } else if (type === 'ghast') {
      group.add(part(1.7, 1.5, 1.7, 0xf0eee7, 0, 1.5, 0));
      group.add(eyes(1.62, -0.87, 0.32));
      group.add(part(0.28, 0.1, 0.12, 0x9a968c, 0, 1.28, -0.88));
      [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]].forEach(function (p) {
        const leg = part(0.16, 0.95, 0.16, 0xd8d4c9, p[0], 0.45, p[1]);
        group.add(leg);
        legs.push(leg);
      });
    } else if (type === 'magma') {
      group.add(part(0.86, 0.6, 0.86, 0x3a2320, 0, 0.52, 0));
      group.add(part(0.5, 0.1, 0.5, 0xff8b2e, 0, 0.84, 0));
      group.add(part(0.18, 0.12, 0.18, 0xff8b2e, -0.24, 0.82, 0.24));
      group.add(part(0.18, 0.12, 0.18, 0xff8b2e, 0.26, 0.82, -0.22));
      group.add(eyes(0.58, -0.44, 0.14, 0xffd05a));
      [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].forEach(function (p) {
        const leg = part(0.16, 0.22, 0.16, 0x2a1a17, p[0], 0.11, p[1]);
        group.add(leg);
        legs.push(leg);
      });
    } else if (type === 'enderman') {
      [[-0.13, 0], [0.13, 0]].forEach(function (p) {
        const leg = part(0.14, 1.25, 0.16, 0x181020, p[0], 0.63, 0);
        group.add(leg);
        legs.push(leg);
      });
      group.add(part(0.44, 0.92, 0.28, 0x1d1428, 0, 1.72, 0));
      [[-0.3, 0], [0.3, 0]].forEach(function (p) {
        const arm = part(0.12, 1.15, 0.14, 0x1d1428, p[0], 1.72, 0);
        group.add(arm);
        arms.push(arm);
      });
      group.add(part(0.44, 0.44, 0.44, 0x140e1c, 0, 2.45, 0));
      group.add(eyes(2.48, -0.24, 0.11, 0xd38cff));
      // 末影粒子感：头顶两个小角
      group.add(part(0.06, 0.18, 0.06, 0x2a1f3a, -0.12, 2.72, 0));
      group.add(part(0.06, 0.18, 0.06, 0x2a1f3a, 0.12, 2.72, 0));
    } else {
      // 潜影贝：紫色外壳 + 盖子
      group.add(part(1.0, 0.7, 1.0, 0x8b5e91, 0, 0.35, 0));
      group.add(part(0.82, 0.32, 0.82, 0xa878ae, 0, 0.82, 0));
      group.add(eyes(0.86, -0.42, 0.16, 0x2a1a2e));
      group.add(part(0.16, 0.16, 0.16, 0x6f4774, -0.34, 0.5, -0.34));
      group.add(part(0.16, 0.16, 0.16, 0x6f4774, 0.34, 0.5, 0.34));
    }

    return { group: group, legs: legs, arms: arms };
  }

  /**
   * 通用四足生物（兔子/狐狸/狼/马/羊驼/熊猫/海龟/青蛙/山羊/北极熊）
   * @param {string} type 类型
   * @param {object} s 外形参数
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildQuadCreature(type, s) {
    const group = new THREE.Group();
    const legs = [];
    const legH = s.legH || 0.2;
    const bodyY = legH + s.bh * 0.5;
    group.add(part(s.bw, s.bh, s.bd, s.body, 0, bodyY, 0));
    if (s.shell) group.add(part(s.bw * 1.1, s.bh * 0.8, s.bd * 1.05, s.shell, 0, bodyY + s.bh * 0.4, 0));
    if (s.humanoid) {
      // 占位：真正的直立形态走 buildHumanoidCreature
    }
    // 颈与头
    let headY;
    const headZ = -(s.bd * 0.5 + s.hd * 0.5 + 0.02);
    if (s.neck) {
      const neckH = s.neckH || 0.55;
      group.add(part(s.hw * 0.8, neckH, s.hw * 0.8, s.body, 0, bodyY + s.bh * 0.5 + neckH * 0.5, headZ + s.hd * 0.6));
      headY = bodyY + s.bh * 0.5 + neckH + s.hh * 0.5;
    } else {
      headY = bodyY + s.bh * 0.3;
    }
    group.add(part(s.hw, s.hh, s.hd, s.head, 0, headY, headZ));
    group.add(eyes(headY + s.hh * 0.18, headZ - s.hd * 0.5 - 0.01, s.hw * 0.26));
    // 耳朵
    if (s.ears === 'long') {
      [-1, 1].forEach(function (k) {
        group.add(part(0.06, 0.26, 0.08, s.earColor || s.head, k * s.hw * 0.24, headY + s.hh * 0.5 + 0.12, headZ));
      });
    } else if (s.ears === 'round') {
      [-1, 1].forEach(function (k) {
        group.add(part(0.1, 0.12, 0.06, s.earColor || s.head, k * s.hw * 0.32, headY + s.hh * 0.42, headZ));
      });
    }
    // 角（山羊）
    if (s.horns) {
      [-1, 1].forEach(function (k) {
        group.add(part(0.06, 0.26, 0.06, 0xb8b2a2, k * s.hw * 0.26, headY + s.hh * 0.5 + 0.12, headZ + s.hd * 0.2));
      });
    }
    if (s.beard) group.add(part(0.08, 0.16, 0.06, 0xe8e2d4, 0, headY - s.hh * 0.55, headZ - s.hd * 0.2));
    // 尾巴
    if (s.tail) {
      group.add(part(0.12, 0.12, 0.34, s.tailColor || s.body, 0, bodyY + s.bh * 0.2, s.bd * 0.5 + 0.16));
    }
    // 熊猫眼斑
    if (s.patch) {
      [-1, 1].forEach(function (k) {
        group.add(part(s.hw * 0.26, s.hh * 0.22, 0.04, s.patch, k * s.hw * 0.24, headY + s.hh * 0.16, headZ - s.hd * 0.5 - 0.01));
      });
    }
    // 獠牙（猪兽 / 僵尸猪兽）
    if (s.tusks) {
      [-1, 1].forEach(function (k) {
        group.add(part(0.07, 0.18, 0.07, 0xe8e2d0,
          k * s.hw * 0.3, headY - s.hh * 0.2, headZ - s.hd * 0.5 - 0.04));
      });
    }
    // 背上的蘑菇（蘑菇牛）
    if (s.mushroom) {
      group.add(part(0.1, 0.16, 0.1, 0xe8e2d4, 0, bodyY + s.bh * 0.52, s.bd * 0.16));
      group.add(part(0.36, 0.1, 0.36, 0xd64b3c, 0, bodyY + s.bh * 0.62, s.bd * 0.16));
      group.add(part(0.44, 0.08, 0.44, 0xc23b2e, 0, bodyY + s.bh * 0.7, s.bd * 0.16));
    }
    // 背部鬃毛（猪兽 / 僵尸猪兽）
    if (s.mane) {
      group.add(part(s.bw * 0.46, 0.12, s.bd * 0.86, s.mane, 0, bodyY + s.bh * 0.56, 0));
    }
    // 驼峰（骆驼）
    if (s.hump) {
      [-1, 1].forEach(function (k) {
        group.add(part(s.bw * 0.62, 0.3, s.bd * 0.3, s.body, 0, bodyY + s.bh * 0.62, k * s.bd * 0.2));
      });
    }
    // 长鼻（嗅探兽）
    if (s.longSnout) {
      group.add(part(s.hw * 0.5, s.hh * 0.5, 0.42, s.head, 0, headY - s.hh * 0.18, headZ - s.hd * 0.5 - 0.18));
      [-1, 1].forEach(function (k) {
        group.add(part(0.06, 0.06, 0.06, 0x2a241c, k * 0.08, headY - s.hh * 0.3, headZ - s.hd * 0.5 - 0.38));
      });
    }
    // 背上的交易毯（行商羊驼）
    if (s.decor) {
      group.add(part(s.bw * 1.04, 0.08, s.bd * 0.55, s.decor, 0, bodyY + s.bh * 0.52, 0));
    }
    // 鳍（海豚）
    if (s.fin) {
      group.add(part(0.06, 0.22, 0.3, s.leg, 0, bodyY + s.bh * 0.6, 0));
      group.add(part(0.34, 0.05, 0.22, s.leg, 0, bodyY, s.bd * 0.5 + 0.16));
    }
    // 翅膀与黑黄条纹（蜜蜂）
    const extra = [];
    if (s.wings) {
      [-1, 1].forEach(function (k) {
        const wing = part(0.05, 0.2, 0.32, 0xeaf6ff, k * (s.bw * 0.62), bodyY + s.bh * 0.3, 0);
        group.add(wing);
        extra.push(wing);
      });
      group.add(part(s.bw * 1.04, 0.07, s.bd * 1.04, 0x2b2b2b, 0, bodyY + s.bh * 0.16, 0));
      group.add(part(s.bw * 1.04, 0.07, s.bd * 1.04, 0x2b2b2b, 0, bodyY - s.bh * 0.16, 0));
    }
    // 四条腿
    const legW = Math.max(0.1, s.bw * 0.22);
    [[-0.3, -0.34], [0.3, -0.34], [-0.3, 0.34], [0.3, 0.34]].forEach(function (p) {
      const leg = part(legW, legH, legW, s.leg, p[0] * s.bw, legH * 0.5, p[1] * s.bd);
      group.add(leg);
      legs.push(leg);
    });
    return { group: group, legs: legs, arms: extra };
  }

  /**
   * 通用直立生物（骷髅/尸壳/女巫/爬行者）
   * @param {string} type 类型
   * @param {object} s 外形参数
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildHumanoidCreature(type, s) {
    const group = new THREE.Group();
    const legs = [];
    const arms = [];
    const legH = s.legH;
    [-1, 1].forEach(function (k) {
      const leg = part(legH * 0.24, legH, legH * 0.26, s.leg, k * legH * 0.18, legH * 0.5, 0);
      group.add(leg);
      legs.push(leg);
    });
    const bodyY = legH + s.bh * 0.5;
    group.add(part(s.bw, s.bh, s.bd, s.body, 0, bodyY, 0));
    if (!s.noArms) {
      [-1, 1].forEach(function (k) {
        const arm = part(s.bh * 0.2, s.bh * 0.72, s.bh * 0.22, s.body, k * (s.bw * 0.5 + s.bh * 0.1),
          bodyY + s.bh * 0.2, 0);
        group.add(arm);
        arms.push(arm);
      });
    }
    const headY = legH + s.bh + s.hh * 0.5;
    group.add(part(s.hw, s.hh, s.hd, s.head, 0, headY, 0));
    group.add(eyes(headY + s.hh * 0.1, -s.hd * 0.5 - 0.01, s.hw * 0.26,
      type === 'skeleton' ? 0x111111 : 0x1a1a1a));
    // 骷髅的肋骨纹理
    if (type === 'skeleton') {
      for (let i = 0; i < 3; i++) {
        group.add(part(s.bw * 0.9, 0.05, s.bd * 1.06, 0xb8b8b0, 0, bodyY - 0.16 + i * 0.18, 0));
      }
    }
    // 女巫帽 / 唤魔者兜帽
    if (s.hat) {
      const hatA = s.hatColor || 0x2c2238;
      const hatB = s.hatColor ? s.hatColor : 0x332843;
      group.add(part(s.hw * 1.25, 0.08, s.hw * 1.25, hatA, 0, headY + s.hh * 0.5, 0));
      group.add(part(s.hw * 0.72, 0.34, s.hw * 0.72, hatB, 0, headY + s.hh * 0.5 + 0.2, 0));
    }
    // 爬行者面部
    if (s.noArms) {
      group.add(part(0.12, 0.12, 0.03, 0x1c2b16, -0.12, headY + 0.06, -s.hd * 0.5 - 0.01));
      group.add(part(0.12, 0.12, 0.03, 0x1c2b16, 0.12, headY + 0.06, -s.hd * 0.5 - 0.01));
      group.add(part(0.1, 0.2, 0.03, 0x1c2b16, 0, headY - 0.1, -s.hd * 0.5 - 0.01));
    }
    // 猪鼻（僵尸猪灵）
    if (s.snout) {
      group.add(part(0.2, 0.12, 0.08, 0x9a6a5a, 0, headY, -s.hd * 0.5 - 0.04));
      [-1, 1].forEach(function (k) {
        group.add(part(0.05, 0.06, 0.1, 0xc9a07a, k * 0.28, headY + s.hh * 0.36, 0));
      });
    }
    // 肋骨（凋灵骷髅）
    if (s.ribs) {
      for (let i = 0; i < 3; i++) {
        group.add(part(s.bw * 0.9, 0.05, s.bd * 1.06, s.ribs, 0, bodyY - 0.16 + i * 0.18, 0));
      }
    }
    // 南瓜头（雪傀儡）
    if (s.pumpkin) {
      group.add(part(s.hw * 1.08, s.hh * 1.08, s.hd * 1.08, 0xd9822e, 0, headY, 0));
      group.add(part(0.1, 0.1, 0.03, 0x2a1a08, -0.11, headY + 0.07, -s.hd * 0.55));
      group.add(part(0.1, 0.1, 0.03, 0x2a1a08, 0.11, headY + 0.07, -s.hd * 0.55));
      group.add(part(0.16, 0.05, 0.03, 0x2a1a08, 0, headY - 0.08, -s.hd * 0.55));
    }
    // 村民式鼻子（流浪商人 / 唤魔者 / 僵尸村民）
    if (s.nose) {
      group.add(part(0.1, 0.18, 0.1, 0xb98a63, 0, headY - 0.02, -s.hd * 0.5 - 0.05));
    }
    // 弩（掠夺者）
    if (s.crossbow) {
      group.add(part(0.06, 0.5, 0.06, 0x4a3520, 0.42, bodyY + 0.05, -0.18));
      group.add(part(0.06, 0.34, 0.06, 0x4a3520, 0.42, bodyY + 0.2, -0.05));
      group.add(part(0.05, 0.05, 0.3, 0x2a2018, 0.42, bodyY + 0.1, -0.16));
    }
    // 斧（卫道士）
    if (s.axe) {
      group.add(part(0.06, 0.55, 0.06, 0x6a4a2a, 0.4, bodyY + 0.02, -0.12));
      group.add(part(0.28, 0.3, 0.08, 0x9aa0a6, 0.4, bodyY + 0.26, -0.12));
    }
    // 胸口发光核心（监守者）
    if (s.glowChest) {
      group.add(part(s.bw * 0.4, s.bh * 0.18, 0.04, 0x66f0d8, 0, bodyY + 0.05, -s.bd * 0.5 - 0.02));
    }
    return { group: group, legs: legs, arms: arms };
  }

  /**
   * 鸟类（鹦鹉）：身体 + 头 + 喙 + 双翅
   * @param {string} type 类型
   * @param {object} s 外形参数
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildBirdCreature(type, s) {
    const group = new THREE.Group();
    const legs = [];
    const arms = [];
    const wingColor = s.wing || 0x4f8fd6;
    const wingH = s.bigWings ? 0.3 : 0.22;
    const wingD = s.bigWings ? 0.78 : 0.4;
    group.add(part(s.bw, s.bh, s.bd, s.body, 0, 0.42, 0));
    group.add(part(s.hw, s.hh, s.hd, s.head, 0, 0.66, -0.22));
    if (!s.noBeak) group.add(part(0.1, 0.08, 0.12, s.beak || 0xe8a53a, 0, 0.62, -0.38));
    group.add(eyes(0.7, -0.36, 0.08, s.eyeColor || 0x11161a));
    [-1, 1].forEach(function (k) {
      const wing = part(0.06, wingH, wingD, wingColor, k * (s.bw * 0.5 + 0.03), 0.46, 0.05);
      group.add(wing);
      arms.push(wing);
    });
    [-1, 1].forEach(function (k) {
      const leg = part(0.05, 0.16, 0.05, 0x8a6b3a, k * 0.07, 0.08, 0.02);
      group.add(leg);
      legs.push(leg);
    });
    if (!s.noTail) group.add(part(0.06, 0.3, 0.06, s.tailColor || 0xd64b3c, 0, 0.3, 0.28));
    return { group: group, legs: legs, arms: arms };
  }

  /**
   * 鱼类（海豚）：流线身体 + 背鳍 + 尾鳍
   * @param {string} type 类型
   * @param {object} s 外形参数
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildFishCreature(type, s) {
    const group = new THREE.Group();
    const arms = [];
    group.add(part(s.bw, s.bh, s.bd, s.body, 0, 0.5, 0));
    group.add(part(s.hw, s.hh, s.hd, s.head, 0, 0.52, -s.bd * 0.5 - 0.1));
    group.add(part(0.06, 0.26, 0.3, s.leg, 0, 0.5 + s.bh * 0.5 + 0.1, -0.1));
    group.add(part(0.5, 0.06, 0.26, s.leg, 0, 0.5, s.bd * 0.5 + 0.14));
    // 热带鱼条纹
    if (s.stripe) {
      group.add(part(s.bw * 1.04, s.bh * 0.24, s.bd * 0.22, s.stripe, 0, 0.5 + s.bh * 0.16, 0));
    }
    [-1, 1].forEach(function (k) {
      const fin = part(0.28, 0.05, 0.2, s.leg, k * (s.bw * 0.6), 0.44, -0.1);
      group.add(fin);
      arms.push(fin);
    });
    // 河豚 / 守卫者的尖刺
    if (s.spikes) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        group.add(part(0.06, 0.18, 0.06, 0x2a3a34,
          Math.cos(a) * s.bw * 0.58, 0.5 + Math.sin(a) * s.bh * 0.58, 0));
      }
    }
    group.add(eyes(0.56, -s.bd * 0.5 - 0.24, 0.09));
    return { group: group, legs: [], arms: arms };
  }

  /**
   * 鱿鱼：头部 + 触手
   * @param {string} type 类型
   * @param {object} s 外形参数
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildSquidCreature(type, s) {
    const group = new THREE.Group();
    const legs = [];
    group.add(part(s.bw, s.bh, s.bd, s.body, 0, 0.78, 0));
    group.add(part(s.hw * 0.9, 0.16, s.hd * 0.9, s.head, 0, 1.08, 0));
    group.add(eyes(0.82, -s.bd * 0.5 - 0.01, s.bw * 0.28));
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const tent = part(0.09, s.legH || 0.34, 0.09, s.leg,
        Math.cos(a) * s.bw * 0.28, 0.42, Math.sin(a) * s.bd * 0.28);
      group.add(tent);
      legs.push(tent);
    }
    return { group: group, legs: legs, arms: [] };
  }

  /**
   * 蜘蛛：身体 + 头 + 8 条外张的腿
   * @param {string} type 类型
   * @param {object} s 外形参数
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildSpiderCreature(type, s) {
    const group = new THREE.Group();
    const legs = [];
    group.add(part(s.bw, s.bh, s.bd, s.body, 0, 0.42, 0.06));
    group.add(part(s.hw, s.hh, s.hd, s.head, 0, 0.4, -s.bd * 0.5 - 0.06));
    group.add(eyes(0.46, -s.bd * 0.5 - 0.24, 0.12, 0xd64b3c));
    for (let i = 0; i < 4; i++) {
      [-1, 1].forEach(function (k) {
        const leg = part(0.42, 0.09, 0.09, s.leg, k * (s.bw * 0.55), 0.28, -0.3 + i * 0.2);
        leg.rotation.z = k * 0.55;
        group.add(leg);
        legs.push(leg);
      });
    }
    return { group: group, legs: legs, arms: [] };
  }

  /**
   * 史莱姆：方块身体 + 眼睛（用缩放做弹跳）
   * @param {string} type 类型
   * @param {object} s 外形参数
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildSlimeCreature(type, s) {
    const group = new THREE.Group();
    group.add(part(s.bw, s.bh, s.bd, s.body, 0, s.bh * 0.5, 0));
    group.add(part(0.14, 0.14, 0.04, 0x201f1c, -0.16, s.bh * 0.62, -s.bd * 0.5 - 0.01));
    group.add(part(0.14, 0.14, 0.04, 0x201f1c, 0.16, s.bh * 0.62, -s.bd * 0.5 - 0.01));
    group.add(part(0.16, 0.06, 0.04, 0x201f1c, 0, s.bh * 0.4, -s.bd * 0.5 - 0.01));
    return { group: group, legs: [], arms: [] };
  }

  /**
   * 通用生物模型分派
   * @param {string} type 类型
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildCreature(type) {
    const s = CREATURE_SPECS[type];
    const kind = DEFS[type].kind;
    if (!s) return buildQuad(type);
    if (kind === 'bird') return buildBirdCreature(type, s);
    if (kind === 'fish') return buildFishCreature(type, s);
    if (kind === 'squid' || s.tentacles) return buildSquidCreature(type, s);
    if (kind === 'spider' || s.spider) return buildSpiderCreature(type, s);
    if (kind === 'slime' || s.slime) return buildSlimeCreature(type, s);
    if (s.humanoid) return buildHumanoidCreature(type, s);
    return buildQuadCreature(type, s);
  }

  /**
   * 唤魔者尖牙：一排从地面钻出的白色尖牙，存在时间很短
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildFangs() {
    const group = new THREE.Group();
    [-0.45, 0, 0.45].forEach(function (x) {
      group.add(part(0.16, 0.5, 0.12, 0xe8e2d4, x, 0.25, 0));
      group.add(part(0.08, 0.22, 0.08, 0xd8d2c4, x, 0.55, 0));
    });
    return { group: group, legs: [], arms: [] };
  }

  /**
   * 构建指定类型的生物模型
   * @param {string} type 生物类型
   * @returns {{group:THREE.Group,legs:THREE.Mesh[],arms:THREE.Mesh[]}} 模型
   */
  function buildModel(type) {
    const kind = DEFS[type].kind;
    if (kind === 'fangs') return buildFangs();
    if (kind === 'creature' || kind === 'bird' || kind === 'fish' ||
      kind === 'squid' || kind === 'spider' || kind === 'slime' || kind === 'bee' ||
      kind === 'skeleton' || kind === 'husk' || kind === 'witch' || kind === 'creeper') {
      return buildCreature(type);
    }
    if (kind === 'humanoid') return buildHumanoid(type);
    if (kind === 'quad') return buildQuad(type);
    return buildSpecial(type);
  }

  /**
   * 射线与轴对齐包围盒求交（slab 方法）
   * @returns {number|null} 命中距离
   */
  function rayBox(origin, dir, minX, maxX, minY, maxY, minZ, maxZ) {
    let tmin = 0;
    let tmax = Infinity;
    const o = [origin.x, origin.y, origin.z];
    const d = [dir.x, dir.y, dir.z];
    const lo = [minX, minY, minZ];
    const hi = [maxX, maxY, maxZ];

    for (let i = 0; i < 3; i++) {
      if (Math.abs(d[i]) < 1e-8) {
        if (o[i] < lo[i] || o[i] > hi[i]) return null;
        continue;
      }
      let t1 = (lo[i] - o[i]) / d[i];
      let t2 = (hi[i] - o[i]) / d[i];
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
    return tmin;
  }

  class MobManager {
    /**
     * @param {THREE.Scene} scene 场景
     * @param {Voxel.World} world 世界
     * @param {object} cfg 世界配置
     * @param {object} blocks 方块注册表
     * @param {Voxel.Player} player 玩家
     */
    constructor(scene, world, cfg, blocks, player) {
      this.scene = scene;
      this.world = world;
      this.cfg = cfg;
      this.blocks = blocks;
      this.player = player;

      /** 当前维度键 */
      this.dimension = 'overworld';
      /** 星球球心 */
      this.center = new THREE.Vector3(cfg.worldWidth * 0.5, cfg.worldHeight * 0.5, cfg.worldDepth * 0.5);

      /** @type {Array<object>} 存活生物 */
      this.mobs = [];
      /** 夜间 / 异界刷怪计时器 */
      this.spawnTimer = 3;
      /** 野生生物补充计时器 */
      this.ambientTimer = 8;
      /** 当前维度地形信息与群系网格（用于按群系刷怪） */
      this.info = null;
      this.field = null;
      /** 玩家受伤回调 */
      this.onPlayerDamage = null;
      /** 生物死亡回调 */
      this.onMobKilled = null;
      /** 寻地时复用的局部上方向 */
      this._groundUp = new THREE.Vector3(0, 1, 0);
      /** 未刷新的结构驻守生物（玩家靠近才生成，避免全图实体常驻） */
      this.pendingStructureSpawns = [];
      /** 各维度各自保留未刷新的结构生物，切换维度时不会串场 */
      this.pendingByDim = Object.create(null);
      this.structureTimer = 1;
      /** 群体 / 同伴子体的递归保护 */
      this._spawnChild = false;
      /** 远程攻击的飞行轨迹（弩箭 / 激光 / 法术） */
      this.shots = [];
    }

    /**
     * 绑定当前维度的地形信息，取得群系网格
     * @param {object} info Terrain.generate 的返回值
     */
    setTerrain(info) {
      this.info = info || null;
      this.field = info && info.field && typeof info.field.codeAt === 'function' ? info.field : null;
    }

    /**
     * 切换当前维度，并恢复该维度尚未刷新的结构驻守生物。
     * @param {string} dim 维度键
     */
    setDimension(dim) {
      this.dimension = dim;
      this.pendingStructureSpawns = this.pendingByDim[dim] || [];
    }

    /**
     * 取指定位置的群系编码
     * @param {number} x 世界 x
     * @param {number} y 世界 y
     * @param {number} z 世界 z
     * @returns {number} 群系编码，没有群系网格（旧存档）时返回 -1
     */
    biomeCodeAt(x, y, z) {
      if (!this.field) return -1;
      if (this.info && (this.info.generationVersion || 1) < 2) return -1;
      return this.field.codeAt(x, y, z);
    }

    /**
     * 取指定位置的群系生物标签
     * @param {number} x 世界 x
     * @param {number} y 世界 y
     * @param {number} z 世界 z
     * @returns {string[]|null} 标签数组；旧存档返回 null，表示退回旧刷怪规则
     */
    biomeTagsAt(x, y, z) {
      const code = this.biomeCodeAt(x, y, z);
      if (code < 0 || !Biomes || typeof Biomes.mobTags !== 'function') return null;
      return Biomes.mobTags(this.dimension, code);
    }

    /**
     * 在玩家所在球面切平面上取一个随机水平落点
     * @param {THREE.Vector3} playerPos 玩家位置
     * @param {number} minR 最小水平距离
     * @param {number} maxR 最大水平距离
     * @returns {{x:number,y:number,z:number}|null} 世界坐标（越界返回 null）
     */
    randomSpot(playerPos, minR, maxR) {
      const c = this.center;
      _tmpNormal.set(playerPos.x - c.x, playerPos.y - c.y, playerPos.z - c.z);
      if (_tmpNormal.lengthSq() < 1) _tmpNormal.set(0, 1, 0);
      _tmpNormal.normalize();
      const ref = Math.abs(_tmpNormal.y) > 0.9 ? UP_Z : UP;
      _tmpEast.crossVectors(_tmpNormal, ref).normalize();
      _tmpNorth.crossVectors(_tmpEast, _tmpNormal).normalize();
      const angle = Math.random() * Math.PI * 2;
      const radius = minR + Math.random() * (maxR - minR);
      const cos = Math.cos(angle) * radius;
      const sin = Math.sin(angle) * radius;
      const x = playerPos.x + _tmpEast.x * cos + _tmpNorth.x * sin;
      const y = playerPos.y + _tmpEast.y * cos + _tmpNorth.y * sin;
      const z = playerPos.z + _tmpEast.z * cos + _tmpNorth.z * sin;
      if (x < 3 || z < 3 || x >= this.cfg.worldWidth - 3 || z >= this.cfg.worldDepth - 3) return null;
      return { x: x, y: y, z: z };
    }

    /**
     * 检查候选地面能否容纳该生物：水生生物必须站在水里
     * @param {object} ground groundAt 返回的地面点
     * @param {object} def 生物定义
     * @returns {number|null} 实际脚底高度，不能生成时返回 null
     */
    checkSpawnSpot(ground, def) {
      if (!def.aquatic) return ground.y;
      const bx = Math.floor(ground.x + ground.nx * 0.6);
      const by = Math.floor(ground.y + ground.ny * 0.6);
      const bz = Math.floor(ground.z + ground.nz * 0.6);
      if (this.world.getBlock(bx, by, bz) !== this.blocks.ID.WATER) return null;
      return ground.y + ground.ny * 0.9;
    }

    /**
     * 生成一只生物
     * @param {string} type 生物类型
     * @param {number} x 世界 x
     * @param {number} z 世界 z
     * @param {number} [y] 脚底高度，省略时自动落地
     * @param {boolean} [plain] true 表示读档恢复，不额外生成群体 / 同伴
     * @returns {object|null} 生物对象
     */
    spawn(type, x, z, y, plain) {
      const def = DEFS[type];
      if (!def) return null;
      if (this.mobs.length >= MAX_MOBS) return null;

      const model = buildModel(type);
      const ground = typeof y === 'number'
        ? { x: x, y: y, z: z }
        : (this.groundAt(x, this.player.pos.y + 4, z) || { x: x, y: this.player.pos.y, z: z });

      const mob = {
        type: type,
        def: def,
        group: model.group,
        legs: model.legs,
        arms: model.arms,
        x: ground.x,
        y: ground.y,
        z: ground.z,
        targetY: ground.y,
        homeX: ground.x,
        homeZ: ground.z,
        health: def.health,
        maxHealth: def.health,
        dirX: 0,
        dirZ: 1,
        moving: false,
        wanderTimer: Math.random() * 2,
        walkPhase: Math.random() * 6,
        attackCd: 0,
        fleeTimer: 0,
        /** 中立生物被激怒后的剩余反击时间 */
        angryTimer: 0,
        /** 死亡收缩动画剩余时间（> 0 表示正在消散，不再参与 AI 与拾取） */
        deadTimer: 0,
        hitPulse: 0,
        /** AI 分帧累计时间与地面探测节流计时 */
        aiAcc: 0,
        groundTimer: Math.random() * 0.4,
        /** 特殊行为冷却（召唤、冲锋、闪现、刨地、护主扫描等） */
        specialCd: 1 + Math.random() * 2,
        /** 冲锋 / 闪现 / 刨地的持续状态时间 */
        chargeTime: 0,
        digTime: 0,
        blinkFlash: 0,
        /** 尖牙等临时生物的存活时间 */
        lifetime: def.fangs ? 1.35 : 0,
        up: new THREE.Vector3(0, 1, 0),
        hoverPhase: Math.random() * Math.PI * 2
      };

      model.group.position.set(mob.x, mob.y, mob.z);
      model.group.rotation.y = Math.random() * Math.PI * 2;
      this.scene.add(model.group);
      this.mobs.push(mob);

      // 群体刷新（蠹虫 / 洞穴蜘蛛）与同伴（流浪商人的行商羊驼）：
      // 用 _spawnChild 阻止子体继续扩群，避免指数级生成
      if (!plain && !this._spawnChild) {
        this._spawnChild = true;
        if (def.groupSpawn > 1) {
          for (let g = 1; g < def.groupSpawn; g++) {
            if (this.mobs.length >= MAX_MOBS) break;
            const ang = Math.random() * Math.PI * 2;
            const off = 1.2 + Math.random() * 1.6;
            this.spawn(type, x + Math.cos(ang) * off, z + Math.sin(ang) * off, ground.y);
          }
        }
        if (def.companion) {
          for (let g = 0; g < 2; g++) {
            if (this.mobs.length >= MAX_MOBS) break;
            const ang = Math.random() * Math.PI * 2;
            const off = 1.4 + g * 1.3;
            this.spawn(def.companion, x + Math.cos(ang) * off, z + Math.sin(ang) * off, ground.y);
          }
        }
        this._spawnChild = false;
      }
      return mob;
    }

    /**
     * 按地形信息放置初始生物：先放固定出生点，再按出生点周边群系补齐野生生物
     * @param {object} info Terrain.generate 的返回值
     */
    spawnInitial(info) {
      if (!info) return;
      this.clearShots();
      this.setTerrain(info);
      const list = info.mobSpawns || info.animalSpawns || [];
      const legacyAnimals = ['pig', 'cow', 'sheep', 'chicken'];
      list.forEach((s) => {
        // 新版群系世界：出生点的猪牛羊鸡只在带 passive 标签的群系保留，避免出现在冰原 / 恶地
        if (this.field && legacyAnimals.indexOf(s.type) >= 0) {
          const tags = this.biomeTagsAt(s.x, s.y + 1, s.z);
          if (tags && tags.indexOf('passive') < 0) return;
        }
        this.spawn(s.type, s.x, s.z, s.y);
      });
      // 结构驻守生物改为「靠近再生成」：只记录坐标，避免开局就把全图实体刷满
      this.pendingStructureSpawns = [];
      (info.structures || []).forEach((s) => {
        (s.spawns || []).forEach((sp) => {
          if (!DEFS[sp.type]) return;
          this.pendingStructureSpawns.push({ type: sp.type, x: sp.x, y: sp.y, z: sp.z });
        });
      });
      this.structureTimer = 1;
      // 当前维度记录这份待刷新列表，离开后再回来不会丢失，也不会串到别的维度
      this.pendingByDim[this.dimension] = this.pendingStructureSpawns;

      if (!this.field) return;

      // 新版群系世界：围绕出生点在各群系里补充第一批野生生物（不会生成敌对生物）
      const origin = info.spawn || this.player.pos;
      let budget = 12;
      for (let i = 0; i < 40 && budget > 0; i++) {
        const angle = Math.random() * Math.PI * 2;
        const radius = 20 + Math.random() * 30;
        const sx = origin.x + Math.cos(angle) * radius;
        const sz = origin.z + Math.sin(angle) * radius;
        const ground = this.groundAt(sx, this.player.pos.y + 8, sz);
        if (!ground) continue;
        const tags = this.biomeTagsAt(ground.x, ground.y + 1, ground.z);
        // 只在该群系确实有对应标签时补充，不回退到通用被动生物
        let types = tags ? typesForTags(tags, false) : typesForTags(['passive'], false);
        if (!types.length) continue;
        for (let k = 0; k < types.length; k++) {
          const type = weightedPick(types);
          const def = DEFS[type];
          const footY = this.checkSpawnSpot(ground, def);
          if (footY === null) { types.splice(types.indexOf(type), 1); continue; }
          this.spawn(type, ground.x, ground.z, footY + (def.flying ? (def.hover || 2) : 0));
          budget--;
          break;
        }
      }
    }

    /**
     * 统计野生（非敌对）生物数量
     * @returns {number} 数量
     */
    countWild() {
      let n = 0;
      for (let i = 0; i < this.mobs.length; i++) {
        const m = this.mobs[i];
        if (!m.def.hostile && m.deadTimer <= 0) n++;
      }
      return n;
    }

    /**
     * 在玩家附近按群系补充野生生物；同一群系只出该群系标签里的物种
     * @param {THREE.Vector3} playerPos 玩家位置
     * @returns {boolean} 是否成功生成
     */
    trySpawnAmbient(playerPos) {
      const spot = this.randomSpot(playerPos, 18, 30);
      if (!spot) return false;
      const ground = this.groundAt(spot.x, spot.y + 3, spot.z);
      if (!ground) return false;
      const tags = this.biomeTagsAt(ground.x, ground.y + 1, ground.z);
      let types;
      if (tags) {
        types = typesForTags(tags, false);
        // 该群系没有已实现的野生生物（如蘑菇岛的哞菇）时不硬塞其它物种
        if (!types.length) return false;
      } else {
        // 旧存档没有群系网格：退回主世界常见被动生物
        types = typesForTags(['passive'], false);
      }
      for (let k = 0; k < 3 && types.length; k++) {
        const type = weightedPick(types);
        const def = DEFS[type];
        const footY = this.checkSpawnSpot(ground, def);
        if (footY === null) {
          types.splice(types.indexOf(type), 1);
          continue;
        }
        this.spawn(type, ground.x, ground.z, footY + (def.flying ? (def.hover || 2) : 0));
        return true;
      }
      return false;
    }

    /**
     * 沿局部重力方向寻找脚底附近的地面；只向上探测一级台阶，避免把屋顶吸作地面
     * @param {number} x 参考 x
     * @param {number} y 参考 y（脚底附近）
     * @param {number} z 参考 z
     * @returns {{x:number,y:number,z:number,nx:number,ny:number,nz:number}|null} 地面点
     */
    groundAt(x, y, z) {
      const up = this.player.getUpAt(x, y, z, this._groundUp);
      const ox = x + up.x * 1.15;
      const oy = y + up.y * 1.15;
      const oz = z + up.z * 1.15;
      // 目标已经位于墙体等实体内部时拒绝这次寻地，避免生物逐帧被顶到屋顶
      if (this.world.isSolidAt(Math.floor(ox), Math.floor(oy), Math.floor(oz))) return null;
      const step = 0.15;
      let airT = 0;

      for (let t = step; t <= 48; t += step) {
        const px = ox - up.x * t;
        const py = oy - up.y * t;
        const pz = oz - up.z * t;
        if (this.world.isSolidAt(Math.floor(px), Math.floor(py), Math.floor(pz))) {
          // 二分细化空气与实体的交界，脚底只保留极小间隙，不再悬浮半格
          let solidT = t;
          for (let j = 0; j < 6; j++) {
            const mid = (airT + solidT) * 0.5;
            const mx = ox - up.x * mid;
            const my = oy - up.y * mid;
            const mz = oz - up.z * mid;
            if (this.world.isSolidAt(Math.floor(mx), Math.floor(my), Math.floor(mz))) solidT = mid;
            else airT = mid;
          }
          const footT = Math.max(0, airT - 0.015);
          return {
            x: ox - up.x * footT,
            y: oy - up.y * footT,
            z: oz - up.z * footT,
            nx: up.x, ny: up.y, nz: up.z
          };
        }
        airT = t;
      }
      return null;
    }

    /**
     * 在玩家附近尝试刷怪：敌对生物按所选位置的群系标签挑选
     * @param {THREE.Vector3} playerPos 玩家位置
     * @param {boolean} isNight 是否夜晚
     */
    trySpawnHostile(playerPos, isNight) {
      let hostiles = 0;
      for (let i = 0; i < this.mobs.length; i++) {
        // 尖牙属于召唤物，不占用自然刷怪名额
        if (this.mobs[i].def.hostile && this.mobs[i].def.kind !== 'fangs') hostiles++;
      }
      if (hostiles >= (this.dimension === 'overworld' ? 7 : 9)) return;
      // 主世界敌对生物只在夜间生成（与原有规则一致）
      if (this.dimension === 'overworld' && !isNight) return;

      const spot = this.randomSpot(playerPos, 16, 26);
      if (!spot) return;
      const ground = this.groundAt(spot.x, spot.y + 2, spot.z);
      if (!ground) return;

      const tags = this.biomeTagsAt(ground.x, ground.y + 1, ground.z);
      let types = tags ? typesForTags(tags, true) : null;
      if (!types) {
        // 旧存档没有群系网格：保持原来的按维度刷怪
        types = this.dimension === 'overworld'
          ? ['zombie']
          : (this.dimension === 'nether'
            ? ['piglin', 'blaze', 'magma', 'ghast']
            : ['enderman', 'enderman', 'shulker']);
      }
      // 该群系没有敌对标签（如蘑菇岛、海滩）就不刷，避免全图乱刷
      if (!types.length) return;

      const type = weightedPick(types);
      const def = DEFS[type];
      // 水下敌对生物（守卫者）生成在海洋底部的水里，其余敌对生物仍排除水面
      if (def.aquatic) {
        const footY = this.checkSpawnSpot(ground, def);
        if (footY === null) return;
        this.spawn(type, ground.x, ground.z, footY);
        return;
      }
      if (this.world.getBlock(Math.floor(ground.x), Math.floor(ground.y) - 1, Math.floor(ground.z)) === this.blocks.ID.WATER) return;
      this.spawn(type, ground.x, ground.z, ground.y + (def.flying ? (def.hover || 4) : 0));
    }

    /**
     * 结构驻守生物：玩家靠近某个结构刷新点时才生成，数量仍受 MAX_MOBS 硬上限约束。
     * @param {THREE.Vector3} playerPos 玩家位置
     */
    trySpawnStructureMobs(playerPos) {
      const list = this.pendingStructureSpawns;
      if (!list || !list.length || this.mobs.length >= MAX_MOBS) return;
      const near = 34;
      let spawned = 0;
      for (let i = list.length - 1; i >= 0 && spawned < 2; i--) {
        const s = list[i];
        const dx = s.x - playerPos.x;
        const dy = s.y - playerPos.y;
        const dz = s.z - playerPos.z;
        if (dx * dx + dy * dy + dz * dz > near * near) continue;
        if (!DEFS[s.type] || this.mobs.length >= MAX_MOBS) break;
        this.spawn(s.type, s.x, s.z, s.y);
        list.splice(i, 1);
        spawned++;
      }
    }

    /**
     * 发射一条直线弹道（弩箭 / 守卫者激光 / 幻术师法术），到达后结算伤害。
     * @param {object} m 施法生物
     * @param {THREE.Vector3} target 目标点
     * @param {number} color 弹道颜色
     * @param {number} damage 命中伤害
     */
    fireShot(m, target, color, damage) {
      if (this.shots.length >= 24) return;
      const sx = m.x;
      const sy = m.y + m.def.height * 0.62;
      const sz = m.z;
      const dx = target.x - sx;
      const dy = target.y - sy;
      const dz = target.z - sz;
      const len = Math.hypot(dx, dy, dz) || 0.001;
      const speed = Math.max(10, len / 0.32);
      const mat = new THREE.MeshBasicMaterial({ color: color });
      const mesh = new THREE.Mesh(SHOT_GEOM, mat);
      mesh.position.set(sx, sy, sz);
      this.scene.add(mesh);
      this.shots.push({
        mesh: mesh,
        source: m,
        vx: dx / len * speed,
        vy: dy / len * speed,
        vz: dz / len * speed,
        life: Math.min(1.2, len / speed + 0.15),
        damage: damage
      });
    }

    /**
     * 推进弹道并结算到达伤害。
     * @param {number} dt 帧间隔
     * @param {boolean} canHurt 当前是否允许伤害玩家
     */
    updateShots(dt, canHurt) {
      for (let i = this.shots.length - 1; i >= 0; i--) {
        const s = this.shots[i];
        s.life -= dt;
        s.mesh.position.x += s.vx * dt;
        s.mesh.position.y += s.vy * dt;
        s.mesh.position.z += s.vz * dt;
        if (s.life <= 0) {
          this.scene.remove(s.mesh);
          s.mesh.material.dispose();
          this.shots.splice(i, 1);
          if (canHurt && typeof this.onPlayerDamage === 'function') {
            // 把施法者一并传入，伤害提示能显示正确的生物名
            this.onPlayerDamage(s.damage, s.source || null);
          }
        }
      }
    }

    /**
     * 尝试一次远程攻击（有冷却与射程限制）。
     * @param {object} m 生物
     * @param {number} dist 与玩家距离
     * @param {boolean} canHurt 是否允许造成伤害
     * @returns {boolean} 是否成功发射
     */
    tryRanged(m, dist, canHurt) {
      const r = m.def.ranged;
      if (!r || !canHurt || dist > r.range || m.attackCd > 0) return false;
      m.attackCd = r.cd;
      const color = SHOT_COLORS[m.type] || 0xd8d0c0;
      this.fireShot(m, {
        x: this.player.pos.x,
        y: this.player.pos.y + 1.1,
        z: this.player.pos.z
      }, color, r.damage);
      return true;
    }

    /**
     * 每帧更新所有生物
     * @param {number} dt 帧间隔（秒）
     * @param {object} opts { isNight, gameMode, playerAlive }
     */
    update(dt, opts) {
      const isNight = !!opts.isNight;
      const gameMode = opts.gameMode || 'survival';
      const playerPos = this.player.pos;
      const canHurt = gameMode === 'survival' && opts.playerAlive !== false;
      const c = this.center;

      // 按维度决定刷怪节奏：主世界只在夜晚，下界 / 末地全天
      const shouldSpawn = this.dimension !== 'overworld' || isNight;
      if (shouldSpawn && canHurt) {
        this.spawnTimer -= dt;
        if (this.spawnTimer <= 0) {
          this.spawnTimer = this.dimension === 'overworld' ? 4 + Math.random() * 3 : 9 + Math.random() * 5;
          this.trySpawnHostile(playerPos, isNight);
        }
      }

      // 野生生物补充：低频、有上限，玩家走远后旧生物会被回收，不会越积越多
      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0) {
        this.ambientTimer = 6 + Math.random() * 6;
        if (gameMode !== 'spectator' && this.mobs.length < MAX_MOBS - 4 && this.countWild() < MAX_WILD) {
          this.trySpawnAmbient(playerPos);
        }
      }

      // 结构驻守生物：玩家靠近结构刷新点时才生成
      this.structureTimer -= dt;
      if (this.structureTimer <= 0) {
        this.structureTimer = 1;
        this.trySpawnStructureMobs(playerPos);
      }

      // 远程弹道独立推进，避免受生物 AI 分帧影响
      this.updateShots(dt, canHurt);

      for (let i = this.mobs.length - 1; i >= 0; i--) {
        const m = this.mobs[i];

        // 死亡收缩动画：0.3 秒内缩小到消失，期间不参与 AI、拾取与伤害
        if (m.deadTimer > 0) {
          m.deadTimer -= dt;
          if (m.deadTimer <= 0) {
            this.removeAt(i);
            continue;
          }
          m.group.scale.setScalar(Math.max(0.01, m.deadTimer / 0.3));
          continue;
        }

        if (m.hitPulse > 0) {
          m.hitPulse = Math.max(0, m.hitPulse - dt * 4);
          m.group.scale.setScalar(1 + m.hitPulse * 0.16);
        }

        const dx = playerPos.x - m.x;
        const dy = playerPos.y - m.y;
        const dz = playerPos.z - m.z;
        const dist = Math.hypot(dx, dy, dz) || 0.001;

        // 唤魔者尖牙：静止短命，靠近玩家时只结算一次伤害
        if (m.def.kind === 'fangs') {
          this.player.getUpAt(m.x, m.y, m.z, m.up);
          m.group.quaternion.copy(_qAlign.setFromUnitVectors(UP, m.up));
          m.lifetime -= dt;
          if (m.lifetime <= 0) {
            this.removeAt(i);
            continue;
          }
          if (canHurt && dist < 1.7 && !m.fangHit) {
            m.fangHit = true;
            if (typeof this.onPlayerDamage === 'function') this.onPlayerDamage(m.def.damage || 4, m);
          }
          continue;
        }

        // 只有会「白天燃烧」的敌对生物在白天消散，距离过远直接回收
        if ((m.def.burnsInDay && this.dimension === 'overworld' && !isNight &&
          (dist > 14 || Math.random() < dt * 0.25)) || dist > 90) {
          this.removeAt(i);
          continue;
        }

        if (m.attackCd > 0) m.attackCd -= dt;
        if (m.fleeTimer > 0) m.fleeTimer -= dt;
        if (m.angryTimer > 0) m.angryTimer -= dt;

        // 分帧 AI：近处每帧更新，中距离约 8Hz，远处约 3.5Hz；
        // 渲染位置保持不变，肉眼几乎无感，却能显著降低密集场景的寻地开销。
        const interval = dist > 44 ? 0.28 : (dist > 24 ? 0.12 : 0);
        m.aiAcc += dt;
        if (m.aiAcc < interval) continue;
        const stepDt = Math.min(0.35, m.aiAcc);
        m.aiAcc = 0;

        // 与玩家共用局部上方向：平台上竖直，离开平台后平滑过渡到径向
        this.player.getUpAt(m.x, m.y, m.z, m.up);
        const nx = m.up.x;
        const ny = m.up.y;
        const nz = m.up.z;

        const aggressive = m.def.hostile || (m.def.behavior === 'neutral' && m.angryTimer > 0);
        m.specialCd -= stepDt;

        // 幻术师：周期性闪现到玩家附近再远程施法
        if (m.def.blink && m.specialCd <= 0 && dist < 26 && gameMode !== 'spectator') {
          const spot = this.randomSpot(playerPos, 5, 9);
          const g2 = spot ? this.groundAt(spot.x, spot.y + 2, spot.z) : null;
          if (g2) {
            m.x = g2.x;
            m.y = g2.y;
            m.z = g2.z;
            m.homeX = m.x;
            m.homeZ = m.z;
            m.blinkFlash = 0.25;
          }
          m.specialCd = 5 + Math.random() * 2;
        }

        // 唤魔者：在玩家脚下召唤尖牙，并召唤恼鬼
        if (m.def.summoner && m.specialCd <= 0 && dist < 18 && gameMode !== 'spectator') {
          if (this.mobs.length < MAX_MOBS && this.countType('evoker_fangs') < 4) {
            this.spawn('evoker_fangs',
              playerPos.x + (Math.random() - 0.5) * 2.4,
              playerPos.z + (Math.random() - 0.5) * 2.4,
              playerPos.y);
          }
          if (this.mobs.length < MAX_MOBS && this.countType('vex') < 3) {
            this.spawn('vex',
              m.x + (Math.random() - 0.5) * 2.4,
              m.z + (Math.random() - 0.5) * 2.4,
              m.y + 2.2);
          }
          m.specialCd = 6 + Math.random() * 2;
        }

        // 嗅探兽：定期停下刨地
        if (m.def.digs) {
          if (m.digTime > 0) {
            m.digTime -= stepDt;
          } else if (m.specialCd <= 0) {
            m.digTime = 2;
            m.specialCd = 7 + Math.random() * 4;
          }
        }

        // 铁傀儡：定期扫描并攻击附近的敌对生物，保护被动生物与村民
        if (m.def.protects && m.specialCd <= 0) {
          m.specialCd = 1.2;
          let best = null;
          let bestD = 64;
          for (let j = 0; j < this.mobs.length; j++) {
            const o = this.mobs[j];
            if (o === m || o.deadTimer > 0 || !o.def.hostile || o.def.kind === 'fangs') continue;
            const ox = o.x - m.x;
            const oy = o.y - m.y;
            const oz = o.z - m.z;
            const d2 = ox * ox + oy * oy + oz * oz;
            if (d2 < bestD) { bestD = d2; best = o; }
          }
          if (best) this.hit(best, 6);
        }

        // 监守者：平时中立，玩家靠得太近、跑动或受击才会狂暴
        if (m.def.disturbed && m.angryTimer <= 0) {
          const v2 = this.player.vel ? this.player.vel.lengthSq() : 0;
          if (dist < 6 || (dist < 12 && v2 > 16)) m.angryTimer = 6;
        }

        // 劫掠兽：周期性锁定方向冲锋
        if (m.def.charger && m.specialCd <= 0 && dist > 4 && dist < 16 && gameMode !== 'spectator') {
          m.chargeTime = 1.1;
          m.dirX = dx / dist;
          m.dirZ = dz / dist;
          m.specialCd = 4.5 + Math.random() * 1.5;
        }
        if (m.chargeTime > 0) m.chargeTime -= stepDt;

        let mx = 0;
        let mz = 0;
        let speed = m.def.speed;
        let moving = false;

        if (aggressive && dist < 20 && gameMode !== 'spectator' && m.def.kind !== 'shulker' && m.digTime <= 0) {
          if (m.chargeTime > 0) {
            // 冲锋阶段：锁定方向高速前进，接触时造成高额伤害
            mx = m.dirX;
            mz = m.dirZ;
            speed = Math.min(5.2, m.def.speed * 2.2);
            moving = true;
            if (dist < 3 && m.attackCd <= 0 && canHurt) {
              m.attackCd = 1.5;
              if (typeof this.onPlayerDamage === 'function') this.onPlayerDamage((m.def.damage || 4) + 2, m);
            }
          } else {
            mx = dx / dist;
            mz = dz / dist;
            speed = Math.min(3.4, m.def.speed + (m.def.disturbed ? 1.2 : 0.8));
            moving = true;
            if (m.def.ranged && dist > 3) {
              // 远程单位：开火后保持距离，靠近时后撤
              this.tryRanged(m, dist, canHurt);
              if (dist < 6) { mx = -dx / dist; mz = -dz / dist; }
            }
            if (dist < 2.4 && m.attackCd <= 0 && canHurt && !(m.def.ranged && dist > 3)) {
              m.attackCd = 1.3;
              if (typeof this.onPlayerDamage === 'function') this.onPlayerDamage(m.def.damage || 2, m);
            }
          }
        } else if (!m.def.hostile && m.fleeTimer > 0) {
          mx = -dx / dist;
          mz = -dz / dist;
          speed = 3.2;
          moving = true;
        } else if (m.def.follows) {
          // 行商羊驼：始终跟随最近的流浪商人（保持 3 格距离）
          let leader = null;
          let ld = 400;
          for (let j = 0; j < this.mobs.length; j++) {
            const o = this.mobs[j];
            if (o.type !== m.def.follows || o.deadTimer > 0) continue;
            const lx = o.x - m.x;
            const ly = o.y - m.y;
            const lz = o.z - m.z;
            const d2 = lx * lx + ly * ly + lz * lz;
            if (d2 < ld) { ld = d2; leader = o; }
          }
          if (leader && ld > 9) {
            const ll = Math.sqrt(ld) || 1;
            mx = (leader.x - m.x) / ll;
            mz = (leader.z - m.z) / ll;
            speed = Math.max(speed, 1.8);
            moving = true;
          } else if (m.digTime <= 0) {
            m.wanderTimer -= stepDt;
            if (m.wanderTimer <= 0) {
              const angle = Math.random() * Math.PI * 2;
              m.dirX = Math.cos(angle);
              m.dirZ = Math.sin(angle);
              m.wanderTimer = 2 + Math.random() * 3;
              m.moving = Math.random() > 0.35;
            }
            if (m.moving) { mx = m.dirX; mz = m.dirZ; moving = true; }
          }
        } else if (m.def.speed > 0 && m.digTime <= 0) {
          m.wanderTimer -= stepDt;
          if (m.wanderTimer <= 0) {
            const angle = Math.random() * Math.PI * 2;
            m.dirX = Math.cos(angle);
            m.dirZ = Math.sin(angle);
            m.wanderTimer = 1.6 + Math.random() * 2.8;
            m.moving = Math.random() > 0.3;
          }
          if (m.moving) {
            mx = m.dirX;
            mz = m.dirZ;
            moving = true;
          }
          const hx = m.x - m.homeX;
          const hz = m.z - m.homeZ;
          if (hx * hx + hz * hz > 144) {
            const l = Math.hypot(hx, hz) || 1;
            mx = -hx / l;
            mz = -hz / l;
            moving = true;
          }
        }

        // 把水平意图投影到球面切平面
        let dirX = mx;
        let dirY = 0;
        let dirZ = mz;
        const dot = dirX * nx + dirY * ny + dirZ * nz;
        dirX -= nx * dot;
        dirY -= ny * dot;
        dirZ -= nz * dot;
        const dl = Math.hypot(dirX, dirY, dirZ);
        if (dl > 1e-4) { dirX /= dl; dirY /= dl; dirZ /= dl; }

        const flying = !!m.def.flying || !!m.def.aquatic;

        if (flying) {
          // 飞行 / 水生生物：水平按速度前进，高度平滑贴合「地面 + 悬浮高度」
          const hover = (m.def.hover || 4) + Math.sin(m.hoverPhase) * 0.4;
          m.hoverPhase += stepDt * 1.3;
          if (m.def.drift) {
            // 原有的烈焰人 / 恶魂保持原来的缓慢漂浮手感（不改变既有行为）
            let tx = m.x;
            let ty = m.y;
            let tz = m.z;
            if (moving) {
              tx += dirX * speed * stepDt;
              ty += dirY * speed * stepDt;
              tz += dirZ * speed * stepDt;
            }
            const g2 = this.groundAt(tx, ty + hover, tz);
            if (g2) {
              tx = g2.x;
              ty = g2.y + hover;
              tz = g2.z;
            }
            const k = Math.min(1, stepDt * 3);
            m.x += (tx - m.x) * k;
            m.y += (ty - m.y) * k;
            m.z += (tz - m.z) * k;
          } else if (moving && dl > 1e-4) {
            const step = speed * stepDt;
            const tx = m.x + dirX * step;
            const ty = m.y + dirY * step;
            const tz = m.z + dirZ * step;
            const g2 = this.groundAt(tx, ty, tz);
            if (g2) {
              m.x = g2.x;
              m.z = g2.z;
              m.y += (g2.y + hover - m.y) * Math.min(1, stepDt * 6);
            } else {
              m.x = tx;
              m.y = ty;
              m.z = tz;
            }
            m.walkPhase += stepDt * speed * 2.2;
          } else {
            m.groundTimer -= stepDt;
            if (m.groundTimer <= 0) {
              m.groundTimer = 0.3 + Math.random() * 0.2;
              const g2 = this.groundAt(m.x, m.y, m.z);
              if (g2) m.y += (g2.y + hover - m.y) * Math.min(1, stepDt * 6);
            }
          }
          m.targetY = m.y;
        } else if (moving && dl > 1e-4) {
          const step = speed * stepDt;
          const tx = m.x + dirX * step;
          const ty = m.y + dirY * step;
          const tz = m.z + dirZ * step;
          const ground = this.groundAt(tx, ty, tz);
          if (ground && Math.abs(ground.y - m.y) <= 1.6) {
            m.x = ground.x;
            m.y = ground.y;
            m.z = ground.z;
            m.targetY = ground.y;
            m.walkPhase += stepDt * speed * 3.4;
          } else {
            m.wanderTimer = 0;
            m.moving = false;
          }
        } else {
          // 静止时降低寻地频率，避免大量生物每帧做长距离射线检测
          m.groundTimer -= stepDt;
          if (m.groundTimer <= 0) {
            m.groundTimer = 0.35 + Math.random() * 0.25;
            const ground = this.groundAt(m.x, m.y, m.z);
            if (ground) {
              m.targetY = ground.y;
              m.y += (ground.y - m.y) * Math.min(1, stepDt * 10);
            }
          }
        }

        m.group.position.set(m.x, m.y, m.z);
        // 史莱姆：用非均匀缩放做弹跳感
        if (m.def.kind === 'slime') {
          const bob = Math.sin(m.walkPhase * 1.6) * 0.09;
          const hit = 1 + m.hitPulse * 0.16;
          m.group.scale.set((1 - bob) * hit, (1 + bob) * hit, (1 - bob) * hit);
        } else if (m.blinkFlash > 0) {
          m.blinkFlash = Math.max(0, m.blinkFlash - dt * 2);
          m.group.scale.setScalar(1 + m.blinkFlash * 0.6);
        }

        // 朝向：先把模型的 Y 轴对齐到径向，再绕径向旋转到移动方向
        _qAlign.setFromUnitVectors(UP, m.up);
        if (moving && dl > 1e-4) {
          const heading = Math.atan2(-dirX, -dirZ);
          _qHeading.setFromAxisAngle(m.up, heading);
          m.group.quaternion.copy(_qHeading).multiply(_qAlign);
        } else {
          m.group.quaternion.copy(_qAlign);
        }
        // 嗅探兽刨地：绕局部 X 轴低头
        if (m.digTime > 0) {
          const k = Math.sin(Math.min(1, (2 - m.digTime) / 2) * Math.PI) * 0.5;
          _qDig.setFromAxisAngle(X_AXIS, -k);
          m.group.quaternion.multiply(_qDig);
        }

        const swing = moving ? Math.sin(m.walkPhase) * 0.55 : 0;
        for (let l = 0; l < m.legs.length; l++) {
          m.legs[l].rotation.x = swing * (l % 2 === 0 ? 1 : -1);
        }
        for (let a = 0; a < m.arms.length; a++) {
          const base = m.def.hostile && m.def.kind === 'humanoid' ? -1.25 : 0;
          m.arms[a].rotation.x = base + swing * -0.8 * (a % 2 === 0 ? 1 : -1);
        }
      }
    }

    /**
     * 射线拾取最近的生物
     * @param {THREE.Vector3} origin 起点
     * @param {THREE.Vector3} dir 单位方向
     * @param {number} maxDistance 最大距离
     * @returns {{mob:object,distance:number}|null} 命中结果
     */
    pick(origin, dir, maxDistance) {
      let best = null;
      for (let i = 0; i < this.mobs.length; i++) {
        const m = this.mobs[i];
        if (m.deadTimer > 0) continue;
        const half = m.def.width * 0.5 + 0.08;
        const t = rayBox(
          origin, dir,
          m.x - half, m.x + half,
          m.y + 0.05, m.y + m.def.height + 0.08,
          m.z - half, m.z + half
        );
        if (t === null || t < 0 || t > maxDistance) continue;
        if (!best || t < best.distance) best = { mob: m, distance: t };
      }
      return best;
    }

    /**
     * 对生物造成伤害
     * @param {object} mob 生物
     * @param {number} damage 伤害值
     * @returns {boolean} 是否击杀
     */
    hit(mob, damage) {
      if (!mob || mob.deadTimer > 0) return false;
      mob.health -= damage;
      mob.hitPulse = 1;
      // 中立生物被激怒才反击；被动生物受击逃跑
      if (mob.def.disturbed) mob.angryTimer = 20;
      else if (mob.def.behavior === 'neutral') mob.angryTimer = 10;
      else if (!mob.def.hostile) mob.fleeTimer = 4;
      if (mob.health <= 0) {
        const def = mob.def;
        mob.health = 0;
        // 先播放 0.3 秒收缩动画，动画结束再释放模型
        mob.deadTimer = 0.3;
        mob.moving = false;
        if (typeof this.onMobKilled === 'function') this.onMobKilled(def, mob);
        return true;
      }
      return false;
    }

    /**
     * 清理所有尚未抵达的远程弹道（切换维度 / 读取存档时调用）
     */
    clearShots() {
      for (let i = 0; i < this.shots.length; i++) {
        this.scene.remove(this.shots[i].mesh);
        this.shots[i].mesh.material.dispose();
      }
      this.shots.length = 0;
    }

    /**
     * 移除指定生物并释放资源
     * @param {object} mob 生物对象
     */
    removeMob(mob) {
      const index = this.mobs.indexOf(mob);
      if (index >= 0) this.removeAt(index);
    }

    /**
     * 按下标移除生物
     * @param {number} index 下标
     */
    removeAt(index) {
      const mob = this.mobs[index];
      if (!mob) return;
      this.scene.remove(mob.group);
      mob.group.traverse(function (obj) {
        if (obj.isMesh) {
          obj.geometry.dispose();
          if (obj.material && obj.material.dispose) obj.material.dispose();
        }
      });
      this.mobs.splice(index, 1);
    }

    /**
     * 统计指定类型的存活数量
     * @param {string} type 生物类型
     * @returns {number} 数量
     */
    countType(type) {
      let n = 0;
      for (let i = 0; i < this.mobs.length; i++) {
        if (this.mobs[i].type === type) n++;
      }
      return n;
    }
  }

  Voxel.MobManager = MobManager;
  Voxel.MOB_DEFS = DEFS;
  /** 群系标签 → 生物类型映射，供调试与内容核对 */
  Voxel.MOB_TAG_MAP = TAG_TYPES;
})(window.Voxel = window.Voxel || {});
