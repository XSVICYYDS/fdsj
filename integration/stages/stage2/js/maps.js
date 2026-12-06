/**
 * 塔防大战 · 地图与坐标模块
 * 包含三张地图数据、网格解析（可建造格 / 障碍 / 路线）与坐标换算。
 *
 * 地图字符含义：
 *   '.' 空地（可建造、可行走）
 *   '#' 障碍（不可建造、不可行走）
 *   'S' 出生点
 *   'B' 基地
 * 路线由 paths 中的折线路径点展开得到，路径格自动设为不可建造。
 */

/* ================= 坐标换算 ================= */

/**
 * 将格坐标换算为格子中心的像素坐标
 * @param {number} gx 列
 * @param {number} gy 行
 * @returns {{x:number,y:number}} 像素坐标
 */
TD.cellToPixel = function (gx, gy) {
  var c = TD.GRID.cell;
  return { x: (gx + 0.5) * c, y: (gy + 0.5) * c };
};

/**
 * 将像素坐标换算为格坐标
 * @param {number} x 像素 X
 * @param {number} y 像素 Y
 * @returns {{gx:number,gy:number}} 格坐标
 */
TD.pixelToCell = function (x, y) {
  var c = TD.GRID.cell;
  return { gx: Math.floor(x / c), gy: Math.floor(y / c) };
};

/* ================= 地图数据 ================= */

TD.MAPS = [
  {
    id: 'canyon',
    name: '双岔峡谷',
    mode: 'wave',
    desc: '左右两处出生点，两条对称路线汇合于中央基地',
    theme: {
      bg: '#0b1420',
      grid: 'rgba(90, 140, 190, 0.10)',
      wall: '#141d2b',
      wallEdge: '#22304a',
      road: '#202f45',
      roadEdge: '#33506f',
      accent: '#5ee7ff'
    },
    grid: [
      '##############################',
      '#......................####..#',
      '#......................####..#',
      '#......................####..#',
      '#S...........................#',
      '#............................#',
      '#............................#',
      '#............................#',
      '#............................#',
      '#...............B............#',
      '#.......................####.#',
      '#.......................####.#',
      '#.......................####.#',
      '#.......................####.#',
      '#S...........................#',
      '#.####.......................#',
      '#.####.......................#',
      '##############################'
    ],
    paths: [
      [{ gx: 1, gy: 4 }, { gx: 6, gy: 4 }, { gx: 6, gy: 8 }, { gx: 12, gy: 8 }, { gx: 12, gy: 9 }, { gx: 16, gy: 9 }],
      [{ gx: 1, gy: 14 }, { gx: 7, gy: 14 }, { gx: 7, gy: 11 }, { gx: 13, gy: 11 }, { gx: 13, gy: 9 }, { gx: 16, gy: 9 }]
    ],
    waves: [
      { groups: [{ type: 'grunt', count: 5, gap: 0.9 }] },
      { groups: [{ type: 'grunt', count: 7, gap: 0.8 }] },
      { groups: [{ type: 'grunt', count: 6, gap: 0.7 }, { type: 'runner', count: 3, gap: 0.6 }] },
      { groups: [{ type: 'runner', count: 8, gap: 0.5 }] },
      { groups: [{ type: 'grunt', count: 10, gap: 0.6 }, { type: 'boss', count: 1, gap: 1.0 }] },
      { groups: [{ type: 'flyer', count: 5, gap: 0.7 }, { type: 'grunt', count: 6, gap: 0.7 }] },
      { groups: [{ type: 'tank', count: 3, gap: 1.0 }, { type: 'runner', count: 8, gap: 0.5 }] },
      { groups: [{ type: 'grunt', count: 12, gap: 0.5 }, { type: 'flyer', count: 6, gap: 0.6 }] },
      { groups: [{ type: 'tank', count: 5, gap: 0.9 }, { type: 'runner', count: 10, gap: 0.45 }] },
      { groups: [{ type: 'boss', count: 1, gap: 1.0 }, { type: 'grunt', count: 12, gap: 0.5 }, { type: 'runner', count: 6, gap: 0.5 }] },
      { groups: [{ type: 'flyer', count: 10, gap: 0.5 }, { type: 'tank', count: 6, gap: 0.8 }] },
      { groups: [{ type: 'runner', count: 14, gap: 0.4 }, { type: 'grunt', count: 14, gap: 0.5 }] },
      { groups: [{ type: 'tank', count: 8, gap: 0.7 }, { type: 'flyer', count: 8, gap: 0.5 }] },
      { groups: [{ type: 'grunt', count: 20, gap: 0.4 }, { type: 'tank', count: 8, gap: 0.7 }, { type: 'boss', count: 1, gap: 1.0 }] },
      { groups: [{ type: 'boss', count: 2, gap: 1.2 }, { type: 'tank', count: 10, gap: 0.6 }, { type: 'runner', count: 12, gap: 0.4 }, { type: 'flyer', count: 10, gap: 0.5 }] }
    ]
  },
  {
    id: 'frontline',
    name: '前线对垒',
    mode: 'vs',
    desc: '左右两座基地，上下两条主攻路线，中段为密集建造区',
    theme: {
      bg: '#140d18',
      grid: 'rgba(200, 120, 200, 0.10)',
      wall: '#1e1522',
      wallEdge: '#3a2742',
      road: '#2b1f33',
      roadEdge: '#54395f',
      accent: '#ff8ac4'
    },
    grid: [
      '##############################',
      '#.....####...................#',
      '#.....####...................#',
      '#............................#',
      '#............................#',
      '#............................#',
      '#........####................#',
      '#........####................#',
      '#........####................#',
      '#.B........................B.#',
      '#.................#####......#',
      '#.................#####......#',
      '#.................#####......#',
      '#............................#',
      '#............................#',
      '#...................#####....#',
      '#...................#####....#',
      '##############################'
    ],
    paths: [
      [{ gx: 2, gy: 9 }, { gx: 2, gy: 4 }, { gx: 26, gy: 4 }, { gx: 26, gy: 9 }, { gx: 27, gy: 9 }],
      [{ gx: 2, gy: 9 }, { gx: 2, gy: 14 }, { gx: 26, gy: 14 }, { gx: 26, gy: 9 }, { gx: 27, gy: 9 }]
    ],
    waves: []
  },
  {
    id: 'labyrinth',
    name: '自由迷宫',
    mode: 'maze',
    desc: '开阔网格，用炮塔改变敌人路线，但禁止完全封死',
    theme: {
      bg: '#0b1410',
      grid: 'rgba(120, 200, 140, 0.10)',
      wall: '#131f18',
      wallEdge: '#254032',
      road: '#1d3026',
      roadEdge: '#2f5340',
      accent: '#6affb0'
    },
    grid: [
      '##############################',
      '#............................#',
      '#............................#',
      '#.................###........#',
      '#.................###........#',
      '#.......###..................#',
      '#.......###..................#',
      '#............................#',
      '#.......................##...#',
      '#S..........................B#',
      '#............................#',
      '#.......###..................#',
      '#.......###..................#',
      '#.................###........#',
      '#.................###........#',
      '#............................#',
      '#............................#',
      '##############################'
    ],
    dynamic: true,
    paths: [],
    waves: [
      { groups: [{ type: 'grunt', count: 5, gap: 1.0 }] },
      { groups: [{ type: 'grunt', count: 8, gap: 0.8 }] },
      { groups: [{ type: 'runner', count: 6, gap: 0.6 }, { type: 'grunt', count: 6, gap: 0.8 }] },
      { groups: [{ type: 'grunt', count: 10, gap: 0.6 }, { type: 'flyer', count: 3, gap: 0.8 }] },
      { groups: [{ type: 'tank', count: 2, gap: 1.2 }, { type: 'runner', count: 8, gap: 0.5 }] },
      { groups: [{ type: 'boss', count: 1, gap: 1.0 }, { type: 'grunt', count: 10, gap: 0.6 }] },
      { groups: [{ type: 'flyer', count: 8, gap: 0.5 }, { type: 'tank', count: 3, gap: 1.0 }] },
      { groups: [{ type: 'runner', count: 14, gap: 0.4 }] },
      { groups: [{ type: 'grunt', count: 16, gap: 0.5 }, { type: 'tank', count: 4, gap: 0.8 }] },
      { groups: [{ type: 'boss', count: 1, gap: 1.0 }, { type: 'runner', count: 12, gap: 0.4 }, { type: 'flyer', count: 8, gap: 0.5 }] },
      { groups: [{ type: 'tank', count: 8, gap: 0.7 }, { type: 'flyer', count: 10, gap: 0.5 }] },
      { groups: [{ type: 'boss', count: 2, gap: 1.2 }, { type: 'grunt', count: 18, gap: 0.4 }, { type: 'tank', count: 8, gap: 0.6 }] }
    ]
  }
];

/**
 * 按 id 获取地图数据
 * @param {string} id 地图 id
 * @returns {Object} 地图对象
 */
TD.getMap = function (id) {
  for (var i = 0; i < TD.MAPS.length; i++) {
    if (TD.MAPS[i].id === id) return TD.MAPS[i];
  }
  return TD.MAPS[0];
};

/* ================= 路径展开与解析 ================= */

/**
 * 将折线路径点展开为连续的格子序列（仅支持水平/垂直折线）
 * @param {Array<{gx:number,gy:number}>} wps 路径点
 * @returns {Array<{gx:number,gy:number}>} 连续格子
 */
TD.expandPath = function (wps) {
  var cells = [];
  if (!wps || !wps.length) return cells;
  cells.push({ gx: wps[0].gx, gy: wps[0].gy });
  for (var i = 1; i < wps.length; i++) {
    var a = wps[i - 1];
    var b = wps[i];
    var gx = a.gx;
    var gy = a.gy;
    var dx = Math.sign(b.gx - a.gx);
    var dy = Math.sign(b.gy - a.gy);
    if (dx !== 0 && dy !== 0) {
      // 非正交折线：直接连接终点，避免死循环
      cells.push({ gx: b.gx, gy: b.gy });
      continue;
    }
    while (gx !== b.gx || gy !== b.gy) {
      gx += dx;
      gy += dy;
      cells.push({ gx: gx, gy: gy });
    }
  }
  return cells;
};

/**
 * 解析地图：生成可建造格、障碍格、路径格、出生点、基地与展开后的路线
 * @param {Object} map 地图数据
 * @returns {Object} 解析结果
 */
TD.parseMap = function (map) {
  var cols = TD.GRID.cols;
  var rows = TD.GRID.rows;
  var buildable = new Set();
  var blocked = new Set();
  var road = new Set();
  var spawns = [];
  var bases = [];

  for (var gy = 0; gy < rows; gy++) {
    var row = map.grid[gy] || '';
    for (var gx = 0; gx < cols; gx++) {
      var ch = row[gx] || '#';
      var k = TD.key(gx, gy);
      if (ch === '#') {
        blocked.add(k);
      } else if (ch === 'S') {
        spawns.push({ gx: gx, gy: gy });
      } else if (ch === 'B') {
        bases.push({ gx: gx, gy: gy });
      } else {
        buildable.add(k);
      }
    }
  }

  var paths = (map.paths || []).map(function (wps) {
    return TD.expandPath(wps);
  });

  paths.forEach(function (p) {
    p.forEach(function (c) {
      var k = TD.key(c.gx, c.gy);
      road.add(k);
      buildable.delete(k);
    });
  });

  return {
    map: map,
    buildable: buildable,
    blocked: blocked,
    road: road,
    spawns: spawns,
    bases: bases,
    paths: paths,
    dynamic: !!map.dynamic
  };
};
