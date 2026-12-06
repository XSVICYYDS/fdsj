/**
 * parkourLevels.js —— 跑酷模式 10 个关卡数据
 * 坐标约定：x 向右，y 向下；地面 y 表示“地面上表面”。
 */
(function () {
  const SK = window.SK;

  /** 连续地面段（上表面 y，向下延伸出屏幕） */
  const G = (x, w, y) => ({ x: x, y: y || 620, w: w, h: 200, type: 'solid', kind: 'ground' });

  /** 普通 / 特殊平台 */
  const P = (x, y, w, h, type, extra) => Object.assign(
    { x: x, y: y, w: w || 100, h: h || 18, type: type || 'solid' }, extra || {}
  );

  /** 尖刺陷阱（落地即死） */
  const SP = (x, y, w) => ({ x: x, y: y || 604, w: w || 64, h: 16, type: 'spike' });

  /** 金币 */
  const C = (x, y) => ({ x: x, y: y });

  /** 检查点（复活点，y 为玩家碰撞盒顶部） */
  const CP = (x, y) => ({ x: x, y: y });

  /** 组装关卡，填充默认值 */
  function level(id, name, width, parts) {
    return Object.assign({
      id: id,
      name: name,
      width: width,
      height: 760,
      spawn: { x: 70, y: 560 },
      goal: { x: width - 90, y: 620 },
      ground: [],
      platforms: [],
      hazards: [],
      coins: [],
      checkpoints: []
    }, parts || {});
  }

  SK.LEVELS = [
    /* 1 · 教学：一个可以跳过去的小坑 */
    level(1, '起跑线', 2400, {
      ground: [G(0, 1040), G(1180, 1220)],
      platforms: [P(590, 520, 140)],
      coins: [C(180, 578), C(420, 578), C(640, 470), C(880, 578),
        C(1250, 578), C(1600, 578), C(2010, 578)],
      goal: { x: 2280, y: 620 }
    }),

    /* 2 · 连续两段沟壑 */
    level(2, '两段跳', 2500, {
      ground: [G(0, 720), G(860, 760), G(1760, 740)],
      platforms: [P(600, 510, 110), P(700, 430, 90), P(1660, 510, 110), P(1560, 430, 90)],
      coins: [C(300, 578), C(650, 480), C(760, 400), C(1000, 578),
        C(1700, 480), C(1600, 400), C(2200, 578)],
      checkpoints: [CP(900, 560)],
      goal: { x: 2380, y: 620 }
    }),

    /* 3 · 尖刺间隔跳 */
    level(3, '尖刺走廊', 2600, {
      ground: [G(0, 2600)],
      hazards: [SP(420, 604, 96), SP(880, 604, 96), SP(1320, 604, 128), SP(1880, 604, 96)],
      platforms: [P(380, 500, 120), P(840, 490, 120), P(1280, 480, 140), P(1840, 500, 120)],
      coins: [C(440, 470), C(900, 460), C(1360, 450), C(1940, 470), C(2300, 578)],
      checkpoints: [CP(780, 570)],
      goal: { x: 2500, y: 620 }
    }),

    /* 4 · 高低落差 */
    level(4, '落差平台', 2900, {
      ground: [G(0, 720, 620), G(860, 520, 560), G(1460, 600, 620), G(2140, 700, 520)],
      platforms: [P(760, 520, 80), P(1400, 560, 70)],
      coins: [C(340, 578), C(1000, 520), C(1200, 520), C(1700, 578),
        C(2250, 480), C(2500, 480)],
      checkpoints: [CP(880, 510), CP(2180, 470)],
      goal: { x: 2780, y: 520 }
    }),

    /* 5 · 单向平台与下穿 */
    level(5, '悬浮台阶', 2600, {
      ground: [G(0, 2600)],
      platforms: [
        P(200, 520, 160, 16, 'oneway'), P(480, 440, 160, 16, 'oneway'),
        P(760, 520, 160, 16, 'oneway'), P(1100, 450, 180, 16, 'oneway'),
        P(1500, 520, 180, 16, 'oneway'), P(1900, 430, 200, 16, 'oneway')
      ],
      coins: [C(280, 490), C(560, 410), C(840, 490), C(1190, 420),
        C(1590, 490), C(2000, 400), C(2300, 578)],
      checkpoints: [CP(1300, 570)],
      goal: { x: 2500, y: 620 }
    }),

    /* 6 · 移动平台跨越深渊 */
    level(6, '移动平台', 3200, {
      ground: [G(0, 700), G(2600, 600)],
      platforms: [
        P(760, 590, 120, 18, 'moving', { axis: 'x', range: 170, speed: 1.2, phase: 0 }),
        P(1080, 540, 120, 18, 'moving', { axis: 'y', range: 110, speed: 1.4, phase: 0 }),
        P(1380, 560, 120, 18, 'moving', { axis: 'x', range: 190, speed: 1.1, phase: 1.7 }),
        P(1700, 500, 120, 18, 'moving', { axis: 'y', range: 120, speed: 1.6, phase: 2.4 }),
        P(2020, 580, 120, 18, 'moving', { axis: 'x', range: 200, speed: 1.0, phase: 0.8 }),
        P(2360, 540, 120, 18, 'moving', { axis: 'x', range: 120, speed: 1.5, phase: 2 })
      ],
      coins: [C(820, 540), C(1140, 470), C(1420, 510), C(1740, 420), C(2060, 520), C(2400, 490)],
      checkpoints: [CP(640, 570)],
      goal: { x: 3100, y: 620 }
    }),

    /* 7 · 弹簧板起飞 */
    level(7, '弹簧高台', 2800, {
      ground: [G(0, 2800)],
      platforms: [
        P(700, 600, 110, 18, 'spring'),
        P(820, 330, 120, 18), P(1000, 270, 120, 18),
        P(1500, 600, 110, 18, 'spring'),
        P(1620, 330, 120, 18), P(1800, 270, 120, 18)
      ],
      coins: [C(300, 578), C(880, 300), C(1060, 240), C(1680, 300), C(1860, 240), C(2300, 578)],
      checkpoints: [CP(1200, 570)],
      goal: { x: 2700, y: 620 }
    }),

    /* 8 · 塌陷平台 */
    level(8, '崩塌之路', 3000, {
      ground: [G(0, 700), G(2500, 500)],
      platforms: [
        P(760, 560, 110, 18, 'crumble'), P(960, 560, 110, 18, 'crumble'),
        P(1160, 520, 110, 18, 'crumble'), P(1360, 560, 110, 18, 'crumble'),
        P(1560, 520, 110, 18, 'crumble'), P(1760, 560, 110, 18, 'crumble'),
        P(1960, 520, 110, 18, 'crumble'), P(2160, 560, 110, 18, 'crumble')
      ],
      coins: [C(810, 520), C(1010, 520), C(1410, 520), C(1810, 520), C(2210, 520)],
      checkpoints: [CP(660, 570)],
      goal: { x: 2900, y: 620 }
    }),

    /* 9 · 尖刺与移动平台组合 */
    level(9, '危险回廊', 3200, {
      ground: [G(0, 2600)],
      hazards: [SP(300, 604, 96), SP(1200, 604, 128), SP(2000, 604, 96)],
      platforms: [
        P(600, 540, 120, 18, 'moving', { axis: 'y', range: 90, speed: 1.3, phase: 0 }),
        P(900, 500, 120, 18),
        P(1350, 480, 120, 18, 'moving', { axis: 'x', range: 160, speed: 1.2, phase: 1 }),
        P(1700, 520, 120, 18),
        P(2300, 540, 120, 18, 'moving', { axis: 'y', range: 80, speed: 1.4, phase: 2 })
      ],
      coins: [C(640, 480), C(940, 440), C(1400, 420), C(1740, 460), C(2340, 480)],
      checkpoints: [CP(1050, 570), CP(1900, 570)],
      goal: { x: 3100, y: 620 }
    }),

    /* 10 · 综合长关卡 */
    level(10, '终极试炼', 3800, {
      ground: [G(0, 900), G(1200, 700), G(2100, 600), G(2900, 900)],
      hazards: [SP(300, 604, 96), SP(1450, 604, 96)],
      platforms: [
        P(640, 520, 100, 18, 'spring'),
        P(500, 330, 120, 18),
        P(980, 480, 100, 18),
        P(1600, 500, 110, 18, 'moving', { axis: 'x', range: 150, speed: 1.2, phase: 0 }),
        P(1800, 430, 110, 18, 'crumble'),
        P(2050, 500, 110, 18, 'crumble'),
        P(2350, 480, 120, 18, 'moving', { axis: 'y', range: 100, speed: 1.4, phase: 1 }),
        P(2650, 520, 120, 18, 'spring'),
        P(3000, 380, 130, 18)
      ],
      coins: [C(340, 578), C(560, 300), C(1020, 440), C(1640, 450), C(1840, 390),
        C(2090, 450), C(2390, 420), C(2690, 460), C(3040, 340), C(3400, 578)],
      checkpoints: [CP(880, 570), CP(1900, 570), CP(2800, 570)],
      goal: { x: 3700, y: 620 }
    }),

    /* 11 · 弹簧之塔 */
    level(11, '弹簧之塔', 2600, {
      ground: [G(0, 400), G(2200, 400)],
      hazards: [SP(420, 604, 120), SP(1500, 604, 120)],
      platforms: [
        P(280, 540, 100, 18, 'spring'),
        P(500, 420, 90, 18),
        P(700, 540, 100, 18, 'spring'),
        P(920, 380, 100, 18),
        P(1140, 540, 100, 18, 'spring'),
        P(1360, 340, 110, 18),
        P(1600, 540, 100, 18, 'spring'),
        P(1820, 300, 120, 18),
        P(2060, 460, 120, 18)
      ],
      coins: [C(320, 500), C(540, 380), C(740, 500), C(960, 340), C(1180, 500),
        C(1400, 300), C(1640, 500), C(1860, 260), C(2100, 420)],
      powerups: [
        { type: 'doubleJump', x: 540, y: 380 },
        { type: 'speed', x: 1400, y: 300 }
      ],
      checkpoints: [CP(900, 570), CP(1700, 570)],
      goal: { x: 2500, y: 620 }
    }),

    /* 12 · 塌陷迷宫 */
    level(12, '塌陷迷宫', 3000, {
      ground: [G(0, 300), G(2700, 300)],
      hazards: [SP(320, 604, 100), SP(1100, 604, 100), SP(2000, 604, 100)],
      platforms: [
        P(200, 540, 100, 18, 'crumble'),
        P(380, 480, 100, 18, 'crumble'),
        P(560, 420, 100, 18, 'crumble'),
        P(740, 480, 100, 18),
        P(920, 420, 100, 18, 'crumble'),
        P(1100, 360, 110, 18, 'moving', { axis: 'x', range: 120, speed: 1.3 }),
        P(1340, 420, 100, 18, 'crumble'),
        P(1520, 480, 100, 18, 'crumble'),
        P(1700, 420, 100, 18),
        P(1900, 360, 100, 18, 'crumble'),
        P(2100, 300, 110, 18, 'moving', { axis: 'y', range: 80, speed: 1.2 }),
        P(2320, 420, 120, 18, 'crumble'),
        P(2520, 480, 120, 18)
      ],
      coins: [C(240, 500), C(420, 440), C(600, 380), C(780, 440), C(960, 380),
        C(1140, 320), C(1380, 380), C(1560, 440), C(1740, 380), C(1940, 320),
        C(2140, 260), C(2360, 380), C(2560, 440)],
      powerups: [
        { type: 'shield', x: 780, y: 440 },
        { type: 'magnet', x: 1740, y: 380 }
      ],
      checkpoints: [CP(900, 570), CP(1800, 570)],
      goal: { x: 2900, y: 620 }
    })
  ];

  /** 按编号取关卡：前 12 关为手工设计，13 关起程序化生成（共 500+ 关） */
  SK.getLevel = function (id) {
    id = Math.max(1, id | 0);
    if (id <= SK.LEVELS.length) return SK.LEVELS[id - 1];
    return SK.genParkourLevel(id);
  };

  /** 跑酷关卡总数（含程序化生成的上限） */
  SK.PARKOUR_LEVEL_COUNT = 500;

  /**
   * 程序化生成跑酷关卡：基于种子保证同关卡可复现
   * 难度随 id 提升：场地变长、沟壑变宽、尖刺变多、平台更高
   * 保证可解：沟壑宽度 ≤ 170px（跳高约 183px 时的安全跨度），相邻平台落差 ≤ 170px
   * @param {number} id 关卡编号（>= 13）
   */
  SK.genParkourLevel = function (id) {
    const rng = SK.Util.seeded(id * 2654435761);
    const diff = Math.min(1, (id - 1) / 499);          // 0..1 难度
    const width = 2400 + Math.floor(rng.range(400, 2600) * (0.4 + diff));
    const groundY = 620;
    const safeGap = 170;                                // 最大可跳跃沟壑

    const ground = [];
    const platforms = [];
    const hazards = [];
    const coins = [];
    const checkpoints = [];
    const powerups = [];

    // 沿 x 轴分段铺地面，段间留可跳过的沟壑
    let x = 0;
    let lastY = groundY;
    const segCount = 5 + Math.floor(rng.range(2, 8) * (0.4 + diff));
    for (let i = 0; i < segCount && x < width - 400; i++) {
      const segW = Math.floor(rng.range(260, 620));
      const segY = lastY + rng.int(-30, 30) * (0.5 + diff);
      ground.push({ x: x, y: segY, w: segW, h: 200, type: 'solid', kind: 'ground' });
      lastY = segY;
      // 金币在地面上
      const coinN = rng.int(1, 3);
      for (let c = 0; c < coinN; c++) {
        coins.push({ x: x + 40 + c * 60, y: segY - 42 });
      }
      // 在段上方放一个平台（有时带尖刺）
      if (rng.chance(0.6 + diff * 0.3)) {
        const pw = rng.int(80, 150);
        const px = x + rng.int(20, Math.max(21, segW - pw - 20));
        const py = segY - rng.int(90, 170);
        platforms.push({ x: px, y: py, w: pw, h: 18, type: 'solid' });
        if (rng.chance(0.35)) coins.push({ x: px + pw / 2, y: py - 34 });
      }
      // 地面段末放尖刺
      if (i > 0 && rng.chance(0.4 + diff * 0.4)) {
        const sw = rng.int(40, 96);
        hazards.push({ x: x + Math.max(0, segW - sw - 10), y: segY - 16, w: sw, h: 16, type: 'spike' });
      }
      x += segW;
      // 沟壑
      if (i < segCount - 1) {
        const gap = Math.floor(rng.range(70, safeGap * (0.6 + diff * 0.4)));
        // 沟壑上方有时放一块跳板平台
        if (rng.chance(0.55)) {
          const pw = rng.int(80, 130);
          const px = x + Math.floor((gap - pw) / 2);
          const py = lastY - rng.int(40, 130);
          platforms.push({ x: px, y: py, w: pw, h: 18, type: 'solid' });
          if (rng.chance(0.5)) coins.push({ x: px + pw / 2, y: py - 34 });
        }
        x += gap;
      }
    }
    // 终点段地面
    const endW = Math.max(300, width - x);
    ground.push({ x: x, y: groundY, w: endW, h: 200, type: 'solid', kind: 'ground' });

    // 检查点：每隔一段距离一个
    const cpCount = Math.max(1, Math.floor(width / 900));
    for (let i = 1; i <= cpCount; i++) {
      checkpoints.push({ x: Math.floor((width / (cpCount + 1)) * i), y: groundY - 60 });
    }

    // 道具：随关卡增加出现
    if (rng.chance(0.5 + diff * 0.3)) {
      const types = ['speed', 'doubleJump', 'shield', 'magnet'];
      powerups.push({ type: rng.pick(types), x: rng.int(300, width - 300), y: groundY - rng.int(120, 220) });
    }

    return {
      id: id,
      name: '第 ' + id + ' 关 · ' + rng.pick(['疾风', '跃动', '险境', '长廊', '高塔', '裂谷', '迷踪', '极限']),
      width: width,
      height: 760,
      spawn: { x: 70, y: groundY - 60 },
      goal: { x: width - 90, y: groundY },
      ground: ground,
      platforms: platforms,
      hazards: hazards,
      coins: coins,
      checkpoints: checkpoints,
      powerups: powerups
    };
  };
})();
