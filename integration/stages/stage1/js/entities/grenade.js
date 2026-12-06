/**
 * grenade.js —— 手雷实体（抛物线投掷 + 倒计时爆炸）
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

SK.Entities.Grenade = class {
  /**
   * @param {object} o {x, y, vx, vy, owner}
   */
  constructor(o) {
    this.x = o.x;
    this.y = o.y;
    this.vx = o.vx;
    this.vy = o.vy;
    this.owner = o.owner || 0;
    this.fuse = 1.6;       // 引信秒数
    this.radius = 8;
    this.explosionR = 90;
    this.exploded = false;
  }

  /** 每帧更新（重力 + 引信） */
  update(dt, solids, groundY) {
    if (this.exploded) return;
    this.vy += SK.CONF.GRAVITY * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    // 简单地面反弹
    if (groundY != null && this.y + this.radius > groundY) {
      this.y = groundY - this.radius;
      this.vy = -this.vy * 0.4;
      this.vx *= 0.7;
    }
    this.fuse -= dt;
    if (this.fuse <= 0) {
      this.exploded = true;
    }
  }

  /** 绘制手雷（引信闪烁） */
  draw(ctx) {
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.fillStyle = '#4a6b3a';
    ctx.beginPath();
    ctx.arc(0, 0, this.radius, 0, Math.PI * 2);
    ctx.fill();
    // 引信火花
    if (Math.floor(this.fuse * 10) % 2 === 0) {
      ctx.fillStyle = '#ffae42';
      ctx.beginPath();
      ctx.arc(0, -this.radius - 3, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
};
