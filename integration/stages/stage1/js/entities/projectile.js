/**
 * projectile.js —— 子弹 / 箭 / 光效粒子
 */
window.SK = window.SK || {};
SK.Entities = SK.Entities || {};

/**
 * 投射物：保存上一帧位置，供扫掠碰撞检测使用
 */
SK.Entities.Bullet = class {
  /**
   * @param {object} o {x,y,vx,vy,damage,owner,team,color,life,kind,radius}
   */
  constructor(o) {
    this.x = o.x;
    this.y = o.y;
    this.prevX = o.x;
    this.prevY = o.y;
    this.vx = o.vx;
    this.vy = o.vy;
    this.damage = o.damage || 10;
    this.owner = o.owner || null;
    this.team = o.team || null;
    this.color = o.color || '#ffe08a';
    this.life = o.life != null ? o.life : 1;
    this.maxLife = this.life;
    this.kind = o.kind || 'bullet';      // bullet | arrow | pearl
    this.radius = o.radius || 3;
    this.dead = false;
  }

  /** 步进（重力仅对箭与珍珠生效） */
  update(dt) {
    this.prevX = this.x;
    this.prevY = this.y;
    if (this.kind === 'arrow' || this.kind === 'pearl') {
      this.vy += 520 * dt;
    }
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.life -= dt;
    if (this.life <= 0) this.dead = true;
  }

  /** 绘制拖尾 */
  render(ctx) {
    const t = Math.max(0, this.life / this.maxLife);
    if (this.kind === 'pearl') {
      SK.Core.R.diamond(ctx, this.x, this.y, 5, '#9dffce');
      return;
    }
    ctx.save();
    ctx.strokeStyle = this.color;
    ctx.globalAlpha = 0.35 + t * 0.4;
    ctx.lineWidth = this.kind === 'arrow' ? 2.5 : 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.prevX, this.prevY);
    ctx.lineTo(this.x, this.y);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
};

/**
 * 简易粒子系统：命中火花、金币、破坏碎屑
 */
SK.Entities.ParticleSystem = class {
  constructor() {
    this.items = [];
  }

  /** 在指定位置爆发粒子 */
  burst(x, y, color, count, opt) {
    opt = opt || {};
    count = count || 8;
    for (let i = 0; i < count; i++) {
      const a = SK.Util.rand(0, Math.PI * 2);
      const s = SK.Util.rand(40, opt.speed || 220);
      this.items.push({
        x: x,
        y: y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - (opt.up || 0),
        life: SK.Util.rand(0.25, opt.life || 0.6),
        max: 0.6,
        color: color || '#ffd166',
        size: SK.Util.rand(1.5, opt.size || 3.2)
      });
    }
  }

  /** 圆形光环扩散（用于拾取 / 死亡） */
  ring(x, y, color) {
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.items.push({
        x: x, y: y,
        vx: Math.cos(a) * 120, vy: Math.sin(a) * 120,
        life: 0.45, max: 0.45, color: color || '#fff', size: 2
      });
    }
  }

  update(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.items.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.vx *= 0.96;
    }
  }

  render(ctx) {
    ctx.save();
    for (let i = 0; i < this.items.length; i++) {
      const p = this.items[i];
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.restore();
  }

  clear() {
    this.items.length = 0;
  }
};
