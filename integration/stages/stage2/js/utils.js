/**
 * 塔防大战 · 通用工具模块
 * 建立全局命名空间 TD，并提供数学、随机、绘图等通用辅助函数。
 */
window.TD = window.TD || {};

/**
 * 将数值限制在 [min, max] 区间内
 * @param {number} v 输入值
 * @param {number} min 下界
 * @param {number} max 上界
 * @returns {number} 限制后的值
 */
TD.clamp = function (v, min, max) {
  return v < min ? min : v > max ? max : v;
};

/**
 * 计算两个 {x, y} 点之间的欧氏距离
 * @param {{x:number,y:number}} a 点 A
 * @param {{x:number,y:number}} b 点 B
 * @returns {number} 距离
 */
TD.dist = function (a, b) {
  var dx = a.x - b.x;
  var dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
};

/**
 * 计算两个点之间距离的平方（性能敏感场景使用）
 * @param {{x:number,y:number}} a 点 A
 * @param {{x:number,y:number}} b 点 B
 * @returns {number} 距离平方
 */
TD.dist2 = function (a, b) {
  var dx = a.x - b.x;
  var dy = a.y - b.y;
  return dx * dx + dy * dy;
};

/**
 * 线性插值
 * @param {number} a 起点
 * @param {number} b 终点
 * @param {number} t 插值因子 0~1
 * @returns {number} 插值结果
 */
TD.lerp = function (a, b, t) {
  return a + (b - a) * t;
};

/**
 * 生成 [min, max) 区间的随机浮点数
 * @param {number} min 最小值
 * @param {number} max 最大值
 * @returns {number} 随机数
 */
TD.rnd = function (min, max) {
  return min + Math.random() * (max - min);
};

/**
 * 生成 [min, max] 区间的随机整数
 * @param {number} min 最小值
 * @param {number} max 最大值
 * @returns {number} 随机整数
 */
TD.rndInt = function (min, max) {
  return Math.floor(min + Math.random() * (max - min + 1));
};

/**
 * 从数组中随机取一个元素
 * @param {Array} arr 源数组
 * @returns {*} 随机元素
 */
TD.pick = function (arr) {
  return arr[Math.floor(Math.random() * arr.length)];
};

/**
 * 返回打乱顺序的数组副本（Fisher-Yates）
 * @param {Array} arr 源数组
 * @returns {Array} 新数组
 */
TD.shuffle = function (arr) {
  var a = arr.slice();
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i];
    a[i] = a[j];
    a[j] = t;
  }
  return a;
};

/**
 * 计算从 A 指向 B 的弧度角
 * @param {{x:number,y:number}} a 起点
 * @param {{x:number,y:number}} b 终点
 * @returns {number} 弧度
 */
TD.angleTo = function (a, b) {
  return Math.atan2(b.y - a.y, b.x - a.x);
};

/**
 * 角度插值（处理 ±π 环绕，避免炮管旋转绕远路）
 * @param {number} a 当前角度
 * @param {number} b 目标角度
 * @param {number} t 插值因子
 * @returns {number} 新的角度
 */
TD.angleLerp = function (a, b, t) {
  var d = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  return a + d * Math.min(1, Math.max(0, t));
};

/**
 * 将格坐标转为缓存键
 * @param {number} gx 列
 * @param {number} gy 行
 * @returns {string} 形如 "3,5" 的键
 */
TD.key = function (gx, gy) {
  return gx + ',' + gy;
};

/**
 * 将缓存键解析为格坐标
 * @param {string} k 形如 "3,5" 的键
 * @returns {{gx:number,gy:number}} 格坐标
 */
TD.parseKey = function (k) {
  var parts = k.split(',');
  return { gx: parseInt(parts[0], 10), gy: parseInt(parts[1], 10) };
};

/**
 * 把 #rrggbb 颜色转换为带透明度的 rgba 字符串
 * @param {string} hex 十六进制颜色
 * @param {number} a 透明度 0~1
 * @returns {string} rgba 颜色
 */
TD.rgba = function (hex, a) {
  var h = hex.replace('#', '');
  if (h.length === 3) {
    h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  }
  var n = parseInt(h, 16);
  var r = (n >> 16) & 255;
  var g = (n >> 8) & 255;
  var b = n & 255;
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
};

/**
 * 绘制圆角矩形路径（不填充、不描边，由调用方决定样式）
 * @param {CanvasRenderingContext2D} ctx 画布上下文
 * @param {number} x 左上角 X
 * @param {number} y 左上角 Y
 * @param {number} w 宽度
 * @param {number} h 高度
 * @param {number} r 圆角半径
 */
TD.roundRect = function (ctx, x, y, w, h, r) {
  var rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.arcTo(x + w, y, x + w, y + rr, rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
  ctx.lineTo(x + rr, y + h);
  ctx.arcTo(x, y + h, x, y + h - rr, rr);
  ctx.lineTo(x, y + rr);
  ctx.arcTo(x, y, x + rr, y, rr);
  ctx.closePath();
};

/**
 * 数值展示格式化（整数直接显示，小数保留一位）
 * @param {number} n 数值
 * @returns {string} 显示文本
 */
TD.fmt = function (n) {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
};

/**
 * 自检：校验各数据表字段与地图结构是否完整
 * 供浏览器控制台执行 TD.selftest() 做验收
 * @returns {{ok:boolean, errors:string[]}} 自检结果
 */
TD.selftest = function () {
  var errors = [];
  var required = ['name', 'cost', 'dmg', 'cd', 'range', 'kind', 'color'];

  Object.keys(TD.TOWERS).forEach(function (k) {
    var t = TD.TOWERS[k];
    required.forEach(function (f) {
      if (t[f] === undefined) errors.push('武器 ' + k + ' 缺少字段 ' + f);
    });
  });

  Object.keys(TD.BOMBS).forEach(function (k) {
    var b = TD.BOMBS[k];
    ['name', 'cost', 'cd', 'radius', 'dmg'].forEach(function (f) {
      if (b[f] === undefined) errors.push('炸弹 ' + k + ' 缺少字段 ' + f);
    });
  });

  Object.keys(TD.ENEMIES).forEach(function (k) {
    var e = TD.ENEMIES[k];
    ['name', 'hp', 'speed', 'gold', 'radius', 'color', 'leak', 'vsDamage'].forEach(function (f) {
      if (e[f] === undefined) errors.push('敌人 ' + k + ' 缺少字段 ' + f);
    });
  });

  TD.MAPS.forEach(function (m) {
    if (m.grid.length !== TD.GRID.rows) {
      errors.push('地图 ' + m.id + ' 行数不等于 ' + TD.GRID.rows);
    }
    m.grid.forEach(function (row, i) {
      if (row.length !== TD.GRID.cols) {
        errors.push('地图 ' + m.id + ' 第 ' + i + ' 行宽度为 ' + row.length);
      }
    });
    var parsed = TD.parseMap(m);
    if (parsed.bases.length < 1) errors.push('地图 ' + m.id + ' 缺少基地');
    if (m.mode === 'vs' && parsed.bases.length < 2) errors.push('对战地图 ' + m.id + ' 需要两座基地');
    if (m.mode !== 'vs' && !parsed.spawns.length) errors.push('地图 ' + m.id + ' 缺少出生点');
    parsed.paths.forEach(function (p, i) {
      if (p.length < 2) errors.push('地图 ' + m.id + ' 第 ' + i + ' 条路线过短');
      var start = p[0];
      var goal = p[p.length - 1];
      var startIsSpawn = parsed.spawns.some(function (s) { return s.gx === start.gx && s.gy === start.gy; });
      var startIsBase = parsed.bases.some(function (b) { return b.gx === start.gx && b.gy === start.gy; });
      var goalIsBase = parsed.bases.some(function (b) { return b.gx === goal.gx && b.gy === goal.gy; });
      if (m.mode === 'vs') {
        if (!startIsBase) errors.push('地图 ' + m.id + ' 路线 ' + i + ' 未从基地出发');
      } else if (!startIsSpawn) {
        errors.push('地图 ' + m.id + ' 路线 ' + i + ' 未从出生点出发');
      }
      if (!goalIsBase) errors.push('地图 ' + m.id + ' 路线 ' + i + ' 未抵达基地');
      p.forEach(function (c) {
        if (parsed.blocked.has(TD.key(c.gx, c.gy))) {
          errors.push('地图 ' + m.id + ' 路线 ' + i + ' 穿过了障碍格');
        }
      });
    });
  });

  return { ok: errors.length === 0, errors: errors };
};
