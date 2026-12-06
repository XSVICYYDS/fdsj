/**
 * ball.js —— 足球实体
 * 具有位置、速度、旋转，受摩擦与反弹影响。
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

SK.Entities.Ball = class {
  /**
   * @param {object} o {x, y}
   */
  constructor(o) {
    this.x = o.x;
    this.y = o.y;
    this.r = SK.SOCCER.ballR;
    this.vx = 0;
    this.vy = 0;
    this.spin = 0;
  }

  /** 重置到指定位置 */
  reset(x, y) {
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.spin = 0;
  }

  /**
   * 每帧更新物理：四周封闭（球门开口例外），避免球飞出球场后再也抢不到
   * @param {number} dt
   * @param {object} field {w, h, goalY, goalH} 球场边界与球门开口
   */
  update(dt, field) {
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.spin += this.vx * dt * 0.05;

    const bounce = SK.SOCCER.ballBounce;

    // 摩擦
    this.vx *= Math.pow(SK.SOCCER.ballFriction, dt * 60);
    this.vy *= Math.pow(SK.SOCCER.ballFriction, dt * 60);

    // 边界反弹（顶部/底部）
    if (this.y - this.r < 0) {
      this.y = this.r;
      this.vy = Math.abs(this.vy) * bounce;
    }
    if (this.y + this.r > field.h) {
      this.y = field.h - this.r;
      this.vy = -Math.abs(this.vy) * bounce;
    }

    // 左右边界：仅球门开口高度内放行（用于进球），其余高度反弹回场内
    const goalY = field.goalY != null ? field.goalY : (field.h - SK.SOCCER.goalH) / 2;
    const goalH = field.goalH != null ? field.goalH : SK.SOCCER.goalH;
    const inGoalMouth = this.y > goalY + this.r && this.y < goalY + goalH - this.r;
    if (!inGoalMouth) {
      if (this.x - this.r < 0) {
        this.x = this.r;
        this.vx = Math.abs(this.vx) * bounce;
      } else if (this.x + this.r > field.w) {
        this.x = field.w - this.r;
        this.vx = -Math.abs(this.vx) * bounce;
      }
    }
  }

  /** 绘制足球（带旋转纹理） */
  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(this.spin);
    // 球体
    ctx.fillStyle = '#f5f5f5';
    ctx.beginPath();
    ctx.arc(0, 0, this.r, 0, Math.PI * 2);
    ctx.fill();
    // 五边形花纹
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath();
    ctx.arc(0, 0, this.r * 0.4, 0, Math.PI * 2);
    ctx.fill();
    // 线条
    ctx.strokeStyle = '#1a1a1a';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * this.r * 0.4, Math.sin(a) * this.r * 0.4);
      ctx.lineTo(Math.cos(a) * this.r, Math.sin(a) * this.r);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(0,0,0,0.4)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, this.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
};
