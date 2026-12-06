/**
 * bedwarsMap.js —— 起床战争地图构建、方块定义、商店商品
 * 地图为 100×50 格（每格 32px），世界尺寸 3200×1600
 */
(function () {
  const SK = window.SK;
  const T = 32;

  /* 方块类型编号 */
  const TILE = {
    AIR: 0, GROUND: 1, WOOL: 2, STONE: 3, IRON: 4, GOLD: 5,
    DIAMOND: 6, BED: 7, SHOP: 8, SOIL: 9, EMERALD: 10
  };
  SK.TILE = TILE;

  /* 方块定义：solid 是否阻挡，destructible 是否可破坏，hardness 徒手耗时（秒） */
  SK.BW_BLOCK = {
    0: { name: '空气', solid: false, destructible: false },
    1: { name: '地面', solid: true, destructible: false, color: '#3b4657', topColor: '#556376' },
    2: { name: '羊毛', solid: true, destructible: true, hardness: 0.9, color: '#e6dfcd' },
    3: { name: '石头', solid: true, destructible: true, hardness: 1.2, color: '#6b7583', drop: { stone: 1 } },
    4: { name: '铁矿', solid: true, destructible: true, hardness: 1.6, color: '#8d8f93', drop: { iron: 2 } },
    5: { name: '金矿', solid: true, destructible: true, hardness: 2.0, color: '#9a8437', drop: { gold: 2 } },
    6: { name: '钻石矿', solid: true, destructible: true, hardness: 2.6, color: '#3f8fa0', drop: { diamond: 1 } },
    7: { name: '床', solid: false, destructible: true, hardness: 4.0, color: '#d8d2c4', bed: true },
    8: { name: '商店', solid: false, destructible: false, color: '#c9a54a', shop: true },
    9: { name: '农田', solid: false, destructible: false, color: '#5a4630', soil: true },
    10: { name: '绿宝石矿', solid: true, destructible: true, hardness: 2.6, color: '#2f9e63', drop: { emerald: 1 } }
  };

  /* 商店商品 */
  SK.BW_ITEMS = [
    { id: 'wool', name: '羊毛方块 ×16', cost: { iron: 4 }, desc: '搭桥 / 防守核心' },
    { id: 'pick_wood', name: '木镐', cost: { iron: 4 }, desc: '挖掘速度 ×1.8' },
    { id: 'pick_iron', name: '铁镐', cost: { iron: 10 }, desc: '挖掘速度 ×3' },
    { id: 'sword_stone', name: '石剑', cost: { iron: 8 }, desc: '近战伤害 8' },
    { id: 'sword_diamond', name: '钻石剑', cost: { gold: 5 }, desc: '近战伤害 15' },
    { id: 'bow', name: '弓箭 ×8', cost: { gold: 8 }, desc: '远程射击' },
    { id: 'armor_iron', name: '铁护甲', cost: { iron: 12 }, desc: '受到伤害 -20%' },
    { id: 'armor_diamond', name: '钻石护甲', cost: { gold: 6 }, desc: '受到伤害 -35%' },
    { id: 'bread', name: '面包 ×2', cost: { iron: 2 }, desc: '食用回复 40 生命' },
    { id: 'tnt', name: 'TNT ×2', cost: { gold: 8 }, desc: '炸开 3×3 方块' },
    { id: 'pearl', name: '末影珍珠 ×2', cost: { emerald: 4 }, desc: '向前抛射并传送' },
    { id: 'sell_wheat', name: '出售小麦 (3→1 金)', cost: {}, desc: '农田收益出口' }
  ];

  /* 队伍配置 */
  const TEAM_DEF = [
    { id: 'red', name: '红队', color: SK.COLORS.p1, spawnTx: 18, bedTx: [16, 17], shopTx: 5, soilTx: [7, 8, 9, 10], ironTx: 12, goldTx: 14 },
    { id: 'blue', name: '蓝队', color: SK.COLORS.p2, spawnTx: 82, bedTx: [83, 84], shopTx: 95, soilTx: [91, 92, 93, 94], ironTx: 88, goldTx: 86 }
  ];

  const COLS = 100;
  const ROWS = 50;
  const GROUND_ROW = 36;      // 地面顶行

  /** 世界坐标：格子中心 x */
  const cx = (tx) => tx * T + T / 2;
  /** 世界坐标：地面顶面 y */
  const surfaceY = (ty) => ty * T;

  /**
   * 构建地图
   * @param {number} [level] 关卡编号（>=1），用于程序化变化中央矿脉、桥宽与资源节奏
   * @returns {object} 地图对象（格子、队伍、生成器、农田、航点）
   */
  SK.buildBedwarsMap = function (level) {
    level = level || 1;
    const rng = SK.Util.seeded(level * 99991 + 13);
    const diff = Math.min(1, (level - 1) / 499);

    const grid = [];
    for (let y = 0; y < ROWS; y++) {
      const row = [];
      for (let x = 0; x < COLS; x++) row.push(TILE.AIR);
      grid.push(row);
    }

    /** 区域填充 */
    function fill(tx, ty, tw, th, type) {
      for (let y = ty; y < ty + th; y++) {
        for (let x = tx; x < tx + tw; x++) {
          if (x >= 0 && x < COLS && y >= 0 && y < ROWS) grid[y][x] = type;
        }
      }
    }
    /** 单格设置 */
    function set(tx, ty, type) {
      if (tx >= 0 && tx < COLS && ty >= 0 && ty < ROWS) grid[ty][tx] = type;
    }

    // ---- 岛屿与桥（地面顶行 GROUND_ROW，厚 14 行）----
    // 高关卡桥更窄，增加通过难度
    const bridgeW = Math.max(9, Math.floor(15 - diff * 6));
    fill(4, GROUND_ROW, 17, 14, TILE.GROUND);    // 红队岛 4..20
    fill(24, GROUND_ROW, bridgeW, 2, TILE.GROUND);
    fill(42, GROUND_ROW, 17, 14, TILE.GROUND);   // 中央岛 42..58
    fill(62, GROUND_ROW, bridgeW, 2, TILE.GROUND);
    fill(80, GROUND_ROW, 17, 14, TILE.GROUND);   // 蓝队岛 80..96

    // ---- 中央岛矿物（程序化分布：随关卡矿脉更丰富但分布更散）----
    const oreTiles = [TILE.STONE, TILE.IRON, TILE.STONE, TILE.GOLD, TILE.STONE, TILE.DIAMOND, TILE.STONE, TILE.EMERALD, TILE.STONE, TILE.DIAMOND, TILE.GOLD, TILE.STONE, TILE.IRON, TILE.STONE];
    for (let tx = 43; tx <= 57; tx++) {
      const ore = oreTiles[(tx - 43) % oreTiles.length];
      // 高关卡有概率挖空几格，迫使玩家搭桥跨越
      if (diff > 0.25 && rng.chance(diff * 0.18) && tx !== 48 && tx !== 53) {
        set(tx, GROUND_ROW, TILE.AIR);
      } else {
        set(tx, GROUND_ROW, ore);
      }
    }

    // ---- 队伍设施（位于地面上一行，非固体，可穿行）----
    const teams = TEAM_DEF.map((d) => {
      const team = {
        id: d.id,
        name: d.name,
        color: d.color,
        spawn: { x: cx(d.spawnTx), y: surfaceY(GROUND_ROW) - SK.CONF.HIT_H - 2 },
        bed: { tiles: d.bedTx.map((tx) => ({ tx: tx, ty: GROUND_ROW - 1 })), alive: true },
        shop: { tx: d.shopTx, ty: GROUND_ROW - 1 },
        soil: d.soilTx.map((tx) => ({ tx: tx, ty: GROUND_ROW - 1, stage: 0, timer: 0, owner: d.id })),
        gens: [
          { type: 'iron', x: cx(d.ironTx), y: surfaceY(GROUND_ROW), interval: 1.5, amount: 1 },
          { type: 'gold', x: cx(d.goldTx), y: surfaceY(GROUND_ROW), interval: 6, amount: 1 }
        ],
        eliminated: false
      };
      team.bed.tiles.forEach((b) => set(b.tx, b.ty, TILE.BED));
      set(team.shop.tx, team.shop.ty, TILE.SHOP);
      team.soil.forEach((s) => set(s.tx, s.ty, TILE.SOIL));
      return team;
    });

    // ---- 中央资源生成器（悬于地表）----
    const centerGens = [
      { type: 'diamond', x: cx(48), y: surfaceY(GROUND_ROW) - 6, interval: 20, amount: 1 },
      { type: 'emerald', x: cx(53), y: surfaceY(GROUND_ROW) - 6, interval: 30, amount: 1 }
    ];

    // ---- 中央可挖矿点（供 AI 参考）----
    const oreSpots = [
      { tx: 45, ty: GROUND_ROW }, { tx: 46, ty: GROUND_ROW },
      { tx: 48, ty: GROUND_ROW }, { tx: 49, ty: GROUND_ROW },
      { tx: 51, ty: GROUND_ROW }, { tx: 53, ty: GROUND_ROW },
      { tx: 55, ty: GROUND_ROW }
    ].map((o) => ({ x: o.tx * T, y: o.ty * T, tx: o.tx, ty: o.ty }));

    // ---- 队伍设施位置（世界坐标）----
    const facilities = teams.map((t) => ({
      id: t.id,
      shopX: cx(t.shop.tx),
      shopY: surfaceY(GROUND_ROW) - 12,
      bedX: cx(t.bed.tiles[0].tx) + T / 2,
      bedY: surfaceY(GROUND_ROW) - 10,
      spawnX: t.spawn.x,
      spawnY: t.spawn.y
    }));

    return {
      cols: COLS, rows: ROWS, tile: T, groundRow: GROUND_ROW,
      width: COLS * T, height: ROWS * T,
      groundY: surfaceY(GROUND_ROW),
      grid: grid,
      teams: teams,
      gens: teams.reduce((arr, t) => arr.concat(t.gens), []).concat(centerGens),
      oreSpots: oreSpots,
      facilities: facilities,
      // AI 推进航点（世界 x 坐标，沿地面行走）
      route: {
        red: [cx(18), cx(7), cx(22), cx(30), cx(38), cx(46), cx(54), cx(62), cx(70), cx(80), cx(84)],
        blue: [cx(82), cx(95), cx(78), cx(70), cx(62), cx(54), cx(46), cx(38), cx(30), cx(20), cx(16)]
      },
      // 商店（按队伍）购买点
      shopPoints: teams.map((t) => ({ team: t.id, tx: t.shop.tx, ty: t.shop.ty }))
    };
  };

  /** 生成器物品颜色 */
  SK.BW_ITEM_COLOR = {
    iron: '#d8dde3', gold: '#f4c542', diamond: '#5ad0e6', emerald: '#35c26a',
    wheat: '#e8c341', stone: '#9aa3ad'
  };
})();
