/**
 * shooterMaps.js —— 枪战模式 3 张竞技场地图
 */
(function () {
  const SK = window.SK;

  /** 地面 */
  const G = (x, w, y) => ({ x: x, y: y || 620, w: w, h: 120, type: 'solid', kind: 'ground' });

  /** 平台 / 掩体箱（solid） */
  const P = (x, y, w, h) => ({ x: x, y: y, w: w, h: h || 18, type: 'solid' });
  const BOX = (x, y, w, h) => ({ x: x, y: y, w: w || 46, h: h || 46, type: 'solid' });

  SK.SHOOTER_MAPS = [
    {
      id: 'warehouse',
      name: '仓库区',
      width: 1800,
      height: 760,
      theme: { sky1: '#1d2637', sky2: '#080c12', solid: '#39465a', top: '#556881' },
      ground: [G(0, 1800, 620)],
      platforms: [
        P(250, 480, 210, 18), P(620, 420, 190, 18),
        P(980, 420, 190, 18), P(1340, 480, 210, 18),
        P(790, 330, 200, 18)
      ],
      boxes: [BOX(200, 574), BOX(640, 574), BOX(1130, 574), BOX(1560, 574)],
      crates: [
        { x: 380, y: 445, weapon: 'smg' },
        { x: 1440, y: 445, weapon: 'smg' },
        { x: 890, y: 295, weapon: 'shotgun' },
        { x: 1060, y: 295, weapon: 'sniper' }
      ],
      spawns: [{ x: 90, y: 560 }, { x: 1660, y: 560 }]
    },

    {
      id: 'ruins',
      name: '废墟塔',
      width: 1900,
      height: 760,
      theme: { sky1: '#241f33', sky2: '#0a0810', solid: '#3f3a52', top: '#5d5776' },
      ground: [G(0, 1900, 640)],
      platforms: [
        P(180, 500, 180, 18), P(520, 400, 180, 18),
        P(760, 300, 220, 18), P(1120, 400, 180, 18),
        P(1420, 500, 180, 18), P(980, 540, 180, 18)
      ],
      boxes: [BOX(300, 594), BOX(760, 594), BOX(1400, 594)],
      crates: [
        { x: 610, y: 365, weapon: 'shotgun' },
        { x: 870, y: 265, weapon: 'sniper' },
        { x: 1290, y: 365, weapon: 'smg' },
        { x: 1020, y: 505, weapon: 'smg' }
      ],
      spawns: [{ x: 80, y: 580 }, { x: 1760, y: 580 }]
    },

    {
      id: 'dunes',
      name: '沙丘哨站',
      width: 2000,
      height: 760,
      theme: { sky1: '#2b2418', sky2: '#0d0a07', solid: '#6b5537', top: '#8d7148' },
      ground: [G(0, 2000, 630)],
      platforms: [
        P(120, 560, 260, 18), P(470, 490, 240, 18),
        P(830, 440, 220, 18), P(1180, 490, 240, 18),
        P(1540, 560, 260, 18), P(930, 320, 200, 18)
      ],
      boxes: [BOX(370, 566, 52, 56), BOX(1180, 566, 52, 56), BOX(1600, 568, 52, 56)],
      crates: [
        { x: 200, y: 525, weapon: 'smg' },
        { x: 1580, y: 525, weapon: 'smg' },
        { x: 1010, y: 285, weapon: 'sniper' },
        { x: 900, y: 405, weapon: 'shotgun' }
      ],
      spawns: [{ x: 80, y: 570 }, { x: 1860, y: 570 }]
    }
  ];

  /** 按 id 取地图：字符串 id 查手工地图，数字 id 程序化生成（共 500+ 张） */
  SK.getShooterMap = function (id) {
    if (typeof id === 'number') return SK.genShooterMap(id);
    for (let i = 0; i < SK.SHOOTER_MAPS.length; i++) {
      if (SK.SHOOTER_MAPS[i].id === id) return SK.SHOOTER_MAPS[i];
    }
    return SK.SHOOTER_MAPS[0];
  };

  /** 枪战地图总数 */
  SK.SHOOTER_MAP_COUNT = 500;

  /**
   * 程序化生成枪战竞技场地图
   * 随 id 提升：场地变宽、掩体变多、武器箱位置更刁钻
   * @param {number} id 地图编号（>= 1）
   */
  SK.genShooterMap = function (id) {
    const rng = SK.Util.seeded(id * 40503 + 7);
    const diff = Math.min(1, (id - 1) / 499);
    const width = 1700 + Math.floor(rng.range(0, 1400) * (0.3 + diff));
    const height = 760;
    const groundY = 620 + rng.int(-20, 20);

    // 主题色：从固定色板中按种子选取
    const themes = [
      { sky1: '#1d2637', sky2: '#080c12', solid: '#39465a', top: '#556881' },
      { sky1: '#241f33', sky2: '#0a0810', solid: '#3f3a52', top: '#5d5776' },
      { sky1: '#2a2018', sky2: '#0d0906', solid: '#5a4a38', top: '#7d6748' },
      { sky1: '#17291f', sky2: '#06100a', solid: '#2f5a44', top: '#4c8564' },
      { sky1: '#2b1a1a', sky2: '#100606', solid: '#5a3a3a', top: '#855454' },
      { sky1: '#1a1f2e', sky2: '#070910', solid: '#34405a', top: '#52668c' }
    ];
    const theme = themes[id % themes.length];

    const G = (x, w, y) => ({ x, y: y || groundY, w, h: 140, type: 'solid', kind: 'ground' });
    const P = (x, y, w, h) => ({ x, y, w, h: h || 18, type: 'solid' });
    const BOX = (x, y, w, h) => ({ x, y, w: w || 46, h: h || 46, type: 'solid' });

    const ground = [G(0, width, groundY)];
    const platforms = [];
    const boxes = [];
    const crates = [];

    // 平台：高低错落的 3~6 块
    const platN = 3 + Math.floor(rng.range(0, 4) * (0.4 + diff));
    for (let i = 0; i < platN; i++) {
      const pw = rng.int(120, 260);
      const px = rng.int(120, width - pw - 120);
      const py = groundY - rng.int(90, 300);
      platforms.push(P(px, py, pw, 18));
    }
    // 有时加一块中央高台
    if (rng.chance(0.5 + diff * 0.3)) {
      platforms.push(P(width / 2 - 120, groundY - rng.int(220, 340), 240, 18));
    }

    // 掩体箱：地面散布
    const boxN = 3 + Math.floor(rng.range(0, 4) * (0.4 + diff));
    for (let i = 0; i < boxN; i++) {
      const bx = rng.int(140, width - 200);
      boxes.push(BOX(bx, groundY - 46));
    }

    // 武器箱：放在平台上（只使用已定义的武器 key）
    const weapons = ['smg', 'shotgun', 'sniper', 'rocket'];
    for (const pl of platforms) {
      if (rng.chance(0.7)) {
        crates.push({ x: pl.x + rng.int(10, Math.max(11, pl.w - 50)), y: pl.y - 46, weapon: rng.pick(weapons) });
      }
    }
    // 地面也放 1~2 个武器箱
    if (rng.chance(0.8)) {
      crates.push({ x: rng.int(160, width / 2 - 80), y: groundY - 46, weapon: rng.pick(weapons) });
      crates.push({ x: rng.int(width / 2 + 80, width - 160), y: groundY - 46, weapon: rng.pick(weapons) });
    }

    const spawns = [
      { x: 90, y: groundY - 60 },
      { x: width - 150, y: groundY - 60 }
    ];

    return {
      id: 'gen_' + id,
      name: '竞技场 #' + id,
      width: width,
      height: height,
      groundY: groundY,
      theme: theme,
      ground: ground,
      platforms: platforms,
      boxes: boxes,
      crates: crates,
      spawns: spawns
    };
  };
})();
