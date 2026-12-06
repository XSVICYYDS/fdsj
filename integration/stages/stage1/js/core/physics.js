/**
 * physics.js —— AABB 碰撞、平台/网格移动、线段与矩形求交
 */
window.SK = window.SK || {};
SK.Core = SK.Core || {};

SK.Core.Physics = {
  /**
   * 推动一个刚体移动并处理与矩形集合的碰撞
   * @param {object} b 刚体 {x,y,w,h,vx,vy,onGround,ground}
   * @param {number} dt 步长
   * @param {Array} solids 碰撞矩形数组 {x,y,w,h,oneway?}
   * @param {object} opt {gravity, dropThrough}
   */
  move(b, dt, solids, opt) {
    opt = opt || {};
    const gravity = opt.gravity != null ? opt.gravity : SK.CONF.GRAVITY;
    const dropThrough = !!opt.dropThrough;

    b.vy = Math.min(b.vy + gravity * dt, SK.CONF.MAX_FALL);
    const prevBottom = b.y + b.h;

    // ---- 水平轴 ----
    b.x += b.vx * dt;
    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (s.oneway) continue;
      if (!SK.Util.overlap(b, s)) continue;
      if (b.vx > 0) {
        b.x = s.x - b.w - 0.01;
      } else if (b.vx < 0) {
        b.x = s.x + s.w + 0.01;
      } else {
        // 被移动平台挤压时选择最近方向退出
        const leftPush = (b.x + b.w) - s.x;
        const rightPush = (s.x + s.w) - b.x;
        if (leftPush < rightPush) b.x = s.x - b.w - 0.01;
        else b.x = s.x + s.w + 0.01;
      }
      b.vx = 0;
    }

    // ---- 垂直轴 ----
    b.y += b.vy * dt;
    b.onGround = false;
    b.ground = null;

    for (let i = 0; i < solids.length; i++) {
      const s = solids[i];
      if (!SK.Util.overlap(b, s)) continue;

      if (s.oneway) {
        if (dropThrough) continue;
        if (b.vy < 0) continue;                       // 上升时穿过
        if (prevBottom > s.y + 3) continue;           // 只在从上方落下时接住
        b.y = s.y - b.h - 0.01;
        b.vy = 0;
        b.onGround = true;
        b.ground = s;
        continue;
      }

      if (b.vy > 0) {
        b.y = s.y - b.h - 0.01;
        b.vy = 0;
        b.onGround = true;
        b.ground = s;
      } else if (b.vy < 0) {
        b.y = s.y + s.h + 0.01;
        b.vy = 0;
      }
    }
  },

  /**
   * 线段与矩形是否相交（slab 法），用于高速子弹的扫掠检测
   * @returns {boolean}
   */
  segRect(x1, y1, x2, y2, r) {
    let t0 = 0;
    let t1 = 1;
    const dx = x2 - x1;
    const dy = y2 - y1;

    // X 轴 slab
    if (Math.abs(dx) < 1e-6) {
      if (x1 < r.x || x1 > r.x + r.w) return false;
    } else {
      let ta = (r.x - x1) / dx;
      let tb = (r.x + r.w - x1) / dx;
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }

    // Y 轴 slab
    if (Math.abs(dy) < 1e-6) {
      if (y1 < r.y || y1 > r.y + r.h) return false;
    } else {
      let ta = (r.y - y1) / dy;
      let tb = (r.y + r.h - y1) / dy;
      if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
      t0 = Math.max(t0, ta);
      t1 = Math.min(t1, tb);
      if (t0 > t1) return false;
    }
    return true;
  },

  /** 圆与矩形是否相交 */
  circleRect(cx, cy, cr, r) {
    const nx = SK.Util.clamp(cx, r.x, r.x + r.w);
    const ny = SK.Util.clamp(cy, r.y, r.y + r.h);
    return (cx - nx) * (cx - nx) + (cy - ny) * (cy - ny) <= cr * cr;
  }
};
