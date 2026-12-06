/**
 * 塔防大战 · 寻路模块
 * 提供 BFS 最短路径、建造合法性校验（防止把路完全封死）与路径版本号。
 */

/** 路径版本号：每次塔增删自增，敌人据此判断是否需要重新寻路 */
TD.pathVersion = 0;

/**
 * 通知寻路数据已变化
 */
TD.touchPath = function () {
  TD.pathVersion++;
};

/**
 * 判断格子是否为可通行格
 * @param {Object} parsed 地图解析结果
 * @param {string} k 格键
 * @returns {boolean} 是否可通行
 */
TD.isWalkable = function (parsed, k) {
  if (parsed.blocked.has(k)) return false;
  var c = TD.parseKey(k);
  if (c.gx < 0 || c.gy < 0 || c.gx >= TD.GRID.cols || c.gy >= TD.GRID.rows) return false;
  return true;
};

/**
 * 使用 BFS 求最短路径（4 邻域）
 * @param {Object} parsed 地图解析结果
 * @param {Set<string>} occ 额外占用格（炮塔所在格）
 * @param {{gx:number,gy:number}} start 起点
 * @param {{gx:number,gy:number}} goal 终点
 * @returns {Array<{gx:number,gy:number}>|null} 连续格子序列（含首尾），不可达返回 null
 */
TD.bfsPath = function (parsed, occ, start, goal) {
  var startK = TD.key(start.gx, start.gy);
  var goalK = TD.key(goal.gx, goal.gy);
  if (startK === goalK) return [start];

  var dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var queue = [startK];
  var head = 0;
  var seen = new Set([startK]);
  var parent = new Map();

  while (head < queue.length) {
    var curK = queue[head++];
    if (curK === goalK) break;
    var cur = TD.parseKey(curK);
    for (var i = 0; i < dirs.length; i++) {
      var nx = cur.gx + dirs[i][0];
      var ny = cur.gy + dirs[i][1];
      if (nx < 0 || ny < 0 || nx >= TD.GRID.cols || ny >= TD.GRID.rows) continue;
      var nk = TD.key(nx, ny);
      if (seen.has(nk) || parsed.blocked.has(nk) || occ.has(nk)) continue;
      seen.add(nk);
      parent.set(nk, curK);
      queue.push(nk);
    }
  }

  if (!parent.has(goalK) && goalK !== startK) return null;

  var cells = [];
  var k = goalK;
  while (k !== undefined) {
    cells.push(TD.parseKey(k));
    k = parent.get(k);
  }
  cells.reverse();
  return cells;
};

/**
 * 校验在指定格建造炮塔后，出生点是否仍然可以抵达基地
 * @param {Object} parsed 地图解析结果
 * @param {Set<string>} occ 已占用格
 * @param {{gx:number,gy:number}} cell 计划建造的格子
 * @param {{gx:number,gy:number}} spawn 出生点
 * @param {{gx:number,gy:number}} goal 基地
 * @returns {boolean} 是否允许建造
 */
TD.canPlace = function (parsed, occ, cell, spawn, goal) {
  var k = TD.key(cell.gx, cell.gy);
  if (parsed.blocked.has(k)) return false;
  var occ2 = new Set(occ);
  occ2.add(k);
  return !!TD.bfsPath(parsed, occ2, spawn, goal);
};
