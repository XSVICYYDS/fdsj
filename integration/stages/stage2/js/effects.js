/**
 * 塔防大战 · 特效模块
 * 提供粒子、爆炸环、光束、漂浮文字与屏幕震动，全部程序化绘制。
 */

TD.fx = {
  particles: [],
  rings: [],
  beams: [],
  texts: [],
  shakeAmt: 0,

  /**
   * 清空全部特效（新开一局时调用）
   */
  reset: function () {
    TD.fx.particles.length = 0;
    TD.fx.rings.length = 0;
    TD.fx.beams.length = 0;
    TD.fx.texts.length = 0;
    TD.fx.shakeAmt = 0;
  },

  /**
   * 添加爆炸效果：粒子 + 冲击环
   * @param {{x:number,y:number}} pos 中心位置
   * @param {number} radius 半径（像素）
   * @param {string} color 主色
   * @param {number} count 粒子数量
   */
  explode: function (pos, radius, color, count) {
    var n = count || 18;
    for (var i = 0; i < n; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = TD.rnd(40, 180);
      var life = TD.rnd(0.25, 0.6);
      TD.fx.particles.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: life,
        maxLife: life,
        size: TD.rnd(2, 5),
        color: color
      });
    }
    TD.fx.rings.push({
      x: pos.x,
      y: pos.y,
      r: radius * 0.25,
      maxR: radius,
      life: 0.35,
      maxLife: 0.35,
      color: color,
      width: 3
    });
  },

  /**
   * 添加一个扩散冲击环
   * @param {{x:number,y:number}} pos 中心位置
   * @param {number} radius 最大半径（像素）
   * @param {string} color 颜色
   */
  ring: function (pos, radius, color) {
    TD.fx.rings.push({
      x: pos.x,
      y: pos.y,
      r: radius * 0.2,
      maxR: radius,
      life: 0.5,
      maxLife: 0.5,
      color: color,
      width: 2
    });
  },

  /**
   * 添加一条光束（激光 / 闪电）
   * @param {{x:number,y:number}} from 起点
   * @param {{x:number,y:number}} to 终点
   * @param {string} color 颜色
   * @param {number} life 持续时间
   * @param {number} width 线宽
   * @param {boolean} jagged 是否画成锯齿闪电
   */
  beam: function (from, to, color, life, width, jagged) {
    var l = life || 0.16;
    TD.fx.beams.push({
      from: { x: from.x, y: from.y },
      to: { x: to.x, y: to.y },
      color: color,
      life: l,
      maxLife: l,
      width: width || 3,
      jagged: !!jagged
    });
  },

  /**
   * 添加漂浮文字（如 +8 金币）
   * @param {{x:number,y:number}} pos 起始位置
   * @param {string} str 文本
   * @param {string} color 颜色
   */
  text: function (pos, str, color) {
    TD.fx.texts.push({
      x: pos.x,
      y: pos.y,
      str: str,
      color: color || '#ffd166',
      life: 0.9,
      maxLife: 0.9
    });
  },

  /**
   * 触发屏幕震动
   * @param {number} n 震动强度
   */
  shake: function (n) {
    TD.fx.shakeAmt = Math.max(TD.fx.shakeAmt, n);
  },

  /**
   * 更新全部特效
   * @param {number} dt 时间步长（秒）
   */
  update: function (dt) {
    var i;
    for (i = TD.fx.particles.length - 1; i >= 0; i--) {
      var p = TD.fx.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) TD.fx.particles.splice(i, 1);
    }
    for (i = TD.fx.rings.length - 1; i >= 0; i--) {
      var r = TD.fx.rings[i];
      r.life -= dt;
      r.r = TD.lerp(r.maxR, r.r, Math.max(0, r.life / r.maxLife));
      if (r.life <= 0) TD.fx.rings.splice(i, 1);
    }
    for (i = TD.fx.beams.length - 1; i >= 0; i--) {
      var b = TD.fx.beams[i];
      b.life -= dt;
      if (b.life <= 0) TD.fx.beams.splice(i, 1);
    }
    for (i = TD.fx.texts.length - 1; i >= 0; i--) {
      var t = TD.fx.texts[i];
      t.life -= dt;
      t.y -= dt * 28;
      if (t.life <= 0) TD.fx.texts.splice(i, 1);
    }
    TD.fx.shakeAmt = Math.max(0, TD.fx.shakeAmt - dt * 24);
  },

  /**
   * 绘制全部特效
   * @param {CanvasRenderingContext2D} ctx 画布上下文
   */
  draw: function (ctx) {
    var i;
    ctx.save();
    for (i = 0; i < TD.fx.rings.length; i++) {
      var r = TD.fx.rings[i];
      ctx.globalAlpha = Math.max(0, r.life / r.maxLife) * 0.8;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.arc(r.x, r.y, Math.max(1, r.r), 0, Math.PI * 2);
      ctx.stroke();
    }
    for (i = 0; i < TD.fx.particles.length; i++) {
      var p = TD.fx.particles[i];
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    for (i = 0; i < TD.fx.beams.length; i++) {
      var b = TD.fx.beams[i];
      var a = Math.max(0, b.life / b.maxLife);
      ctx.globalAlpha = a;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width;
      ctx.shadowColor = b.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      if (b.jagged) {
        var segs = 4;
        ctx.moveTo(b.from.x, b.from.y);
        for (var s = 1; s < segs; s++) {
          var t = s / segs;
          var jx = TD.lerp(b.from.x, b.to.x, t) + TD.rnd(-8, 8);
          var jy = TD.lerp(b.from.y, b.to.y, t) + TD.rnd(-8, 8);
          ctx.lineTo(jx, jy);
        }
        ctx.lineTo(b.to.x, b.to.y);
      } else {
        ctx.moveTo(b.from.x, b.from.y);
        ctx.lineTo(b.to.x, b.to.y);
      }
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    for (i = 0; i < TD.fx.texts.length; i++) {
      var tx = TD.fx.texts[i];
      ctx.globalAlpha = Math.max(0, tx.life / tx.maxLife);
      ctx.fillStyle = tx.color;
      ctx.font = 'bold 14px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(tx.str, tx.x, tx.y);
    }
    ctx.restore();
  }
};
