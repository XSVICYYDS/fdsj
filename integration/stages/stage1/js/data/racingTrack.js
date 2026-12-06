/**
 * racingTrack.js —— 赛车赛道数据
 * track 为中心点序列（多边形路径），车辆沿此路径行驶。
 */
window.SK = window.SK || {};

SK.RACING = {
  worldW: 2000,
  worldH: 1400,
  carW: 26,
  carH: 42,
  maxSpeed: 520,
  accel: 380,
  brake: 700,
  friction: 0.92,
  turnSpeed: 3.2,        // 弧度/秒
  driftFactor: 0.85,
  laps: 3
};

/** 赛道中心点序列（环形，首尾相连） */
SK.RACING_TRACK = [
  { x: 1000, y: 200 },
  { x: 1500, y: 300 },
  { x: 1750, y: 600 },
  { x: 1650, y: 950 },
  { x: 1300, y: 1150 },
  { x: 800, y: 1200 },
  { x: 400, y: 1050 },
  { x: 250, y: 700 },
  { x: 400, y: 380 },
  { x: 700, y: 220 }
];

SK.RACING_TRACK_WIDTH = 110;  // 赛道宽度

/** 赛车赛道总数 */
SK.RACING_TRACK_COUNT = 500;

/**
 * 按编号取赛道：1 号为预设经典赛道，2..500 程序化生成
 * @param {number} [level] 关卡编号
 * @returns {Array<{x:number,y:number}>} 中心点序列（环形闭环）
 */
SK.getRacingTrack = function (level) {
  level = Math.max(1, level || 1);
  if (level === 1) return SK.RACING_TRACK;
  return SK.genRacingTrack(level);
};

/**
 * 程序化生成环形赛道：以椭圆为基础加入半径扰动与弯折，保证闭合且不越界
 * @param {number} level
 */
SK.genRacingTrack = function (level) {
  const rng = SK.Util.seeded(level * 131 + 777);
  const R = SK.RACING;
  const cx = R.worldW / 2;
  const cy = R.worldH / 2;
  const rx = R.worldW * rng.range(0.30, 0.42);
  const ry = R.worldH * rng.range(0.30, 0.40);
  const n = 10 + Math.floor(rng.range(0, 6));     // 10..15 个控制点
  const points = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const wobble = rng.range(-0.18, 0.18);         // 半径扰动，制造弯折
    const r = 1 + wobble;
    const ang = t + rng.range(-0.06, 0.06);
    const x = SK.Util.clamp(cx + Math.cos(ang) * rx * r, 120, R.worldW - 120);
    const y = SK.Util.clamp(cy + Math.sin(ang) * ry * r, 120, R.worldH - 120);
    points.push({ x: Math.round(x), y: Math.round(y) });
  }
  return points;
};
