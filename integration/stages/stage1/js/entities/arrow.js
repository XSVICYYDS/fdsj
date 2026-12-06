/**
 * arrow.js —— 箭矢实体（抛物线飞行）
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

SK.Entities.Arrow = class {
  /**
   * @param {object} o {x, y, vx, vy, damage, owner}
   */
  constructor(o) {
    this.x = o.x;
    this.y = o.y;
    this.vx = o.vx;
    this.vy = o.vy;
    this.damage = o.damage || 25;
    this.owner = o.owner || 0;
    this.life = 3;
    this.stuck = false;
  }

  /** 每帧更新（重力 + 生命） */
  update(dt, gravity) {
    if (this.stuck) return;
    this.vy += (gravity != null ? gravity : SK.CONF.GRAVITY * 0.6) * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  /** 绘制箭（朝向运动方向） */
  draw(ctx) {
    const angle = Math.atan2(this.vy, this.vx);
    ctx.save();
    ctx.translate(this.x, this.y);
    ctx.rotate(angle);
    // 箭杆（颜色随箭矢类型）
    ctx.strokeStyle = this.color || '#c8a060';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(8, 0);
    ctx.stroke();
    // 箭头
    ctx.fillStyle = '#e0e0e0';
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(6, -3);
    ctx.lineTo(6, 3);
    ctx.closePath();
    ctx.fill();
    // 箭羽
    ctx.fillStyle = '#e14b4b';
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(-14, -3);
    ctx.lineTo(-8, 0);
    ctx.lineTo(-14, 3);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
};
